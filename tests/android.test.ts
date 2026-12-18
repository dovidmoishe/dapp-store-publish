import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { compareBuildToolsDesc, findBuildTools, findReleaseApks, pickApk, zipalignArgs } from '../src/android.js';

function tree(files: string[]): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'dsp-test-'));
  for (const file of files) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), '');
  }
  return root;
}

describe('compareBuildToolsDesc', () => {
  it('sorts newest first, stable before preview', () => {
    expect(['34.0.0', '35.0.0-rc1', '35.0.0', '36.1.0', '9.0.0'].sort(compareBuildToolsDesc)).toEqual([
      '36.1.0',
      '35.0.0',
      '35.0.0-rc1',
      '34.0.0',
      '9.0.0',
    ]);
  });
});

describe('findBuildTools', () => {
  it('picks the newest version that has every tool', () => {
    const root = tree([
      'build-tools/36.0.0/aapt2',
      'build-tools/35.0.0/aapt2',
      'build-tools/35.0.0/apksigner',
      'build-tools/35.0.0/zipalign',
    ]);
    expect(findBuildTools({ ANDROID_HOME: root }).version).toBe('35.0.0');
  });

  it('explains a missing SDK', () => {
    expect(() => findBuildTools({})).toThrow(/ANDROID_HOME/);
  });
});

describe('zipalignArgs', () => {
  it('uses 16 KB page alignment where supported', () => {
    expect(zipalignArgs('35.0.0', 'in.apk', 'out.apk')).toEqual(['-P', '16', '-f', '4', 'in.apk', 'out.apk']);
    expect(zipalignArgs('34.0.0', 'in.apk', 'out.apk')).toEqual(['-p', '-f', '4', 'in.apk', 'out.apk']);
  });
});

describe('findReleaseApks and pickApk', () => {
  it('finds Gradle release outputs and skips debug, node_modules, intermediates and earlier action output', () => {
    const root = tree([
      'android/app/build/outputs/apk/release/app-release.apk',
      'android/app/build/outputs/apk/debug/app-debug.apk',
      'node_modules/x/build/outputs/apk/release/x-release.apk',
      'android/app/build/intermediates/apk/release/app-release.apk',
      'android/app/build/outputs/apk/release/app-release-signed.apk',
    ]);
    const found = findReleaseApks(root);
    expect(found.map((f) => path.relative(root, f))).toEqual([
      path.join('android/app/build/outputs/apk/release/app-release.apk'),
    ]);
    expect(pickApk(found, root)).toBe(found[0]);
  });

  it('ignores a parent folder named "release"', () => {
    const root = tree(['app/build/outputs/apk/debug/app-debug.apk']);
    const nested = path.join(root, 'release-app');
    mkdirSync(path.join(nested, 'app/build/outputs/apk/debug'), { recursive: true });
    writeFileSync(path.join(nested, 'app/build/outputs/apk/debug/app-debug.apk'), '');
    expect(findReleaseApks(nested)).toEqual([]);
  });

  it('finds product flavors', () => {
    const root = tree(['app/build/outputs/apk/solana/release/app-solana-release.apk']);
    expect(findReleaseApks(root)).toHaveLength(1);
  });

  it('finds the Flutter release APK once, not its Gradle copy', () => {
    const root = tree([
      'build/app/outputs/flutter-apk/app-release.apk',
      'build/app/outputs/apk/release/app-release.apk',
      'build/app/outputs/flutter-apk/app-debug.apk',
    ]);
    expect(findReleaseApks(root).map((f) => path.relative(root, f))).toEqual([
      path.join('build/app/outputs/flutter-apk/app-release.apk'),
    ]);
  });

  it('prefers a signed APK over an unsigned one', () => {
    const root = tree([
      'app/build/outputs/apk/release/app-release-unsigned.apk',
      'app/build/outputs/apk/release/app-release.apk',
    ]);
    expect(path.basename(pickApk(findReleaseApks(root), root))).toBe('app-release.apk');
  });

  it('asks for apk-path when ambiguous or missing', () => {
    const root = tree([
      'app/build/outputs/apk/arm/release/app-arm-release.apk',
      'app/build/outputs/apk/x86/release/app-x86-release.apk',
    ]);
    expect(() => pickApk(findReleaseApks(root), root)).toThrow(/several release APKs/);
    expect(() => pickApk([], root)).toThrow(/No release APK/);
  });
});

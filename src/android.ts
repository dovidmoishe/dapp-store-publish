import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Compares build-tools directory names such as `35.0.0` or `36.0.0-rc1`, newest first. */
export function compareBuildToolsDesc(a: string, b: string): number {
  const parse = (v: string) => {
    const [main = '', pre] = v.split('-', 2);
    return { nums: main.split('.').map((n) => Number.parseInt(n, 10) || 0), pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < Math.max(pa.nums.length, pb.nums.length); i++) {
    const diff = (pb.nums[i] ?? 0) - (pa.nums[i] ?? 0);
    if (diff !== 0) return diff;
  }
  // A stable release sorts before a preview of the same version.
  if (pa.pre && !pb.pre) return 1;
  if (!pa.pre && pb.pre) return -1;
  return 0;
}

export function sdkRoot(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT].filter((v): v is string => !!v);
  const root = candidates.find((dir) => existsSync(path.join(dir, 'build-tools')));
  if (!root) {
    throw new Error(
      'Android SDK build-tools not found. Set ANDROID_HOME (GitHub-hosted Ubuntu runners set it already), ' +
        'or run android-actions/setup-android first.',
    );
  }
  return root;
}

const TOOLS = ['aapt2', 'apksigner', 'zipalign'] as const;

export interface BuildTools {
  version: string;
  dir: string;
}

export function findBuildTools(env: NodeJS.ProcessEnv = process.env): BuildTools {
  const base = path.join(sdkRoot(env), 'build-tools');
  const versions = readdirSync(base).sort(compareBuildToolsDesc);
  for (const version of versions) {
    const dir = path.join(base, version);
    if (TOOLS.every((name) => existsSync(path.join(dir, name)))) {
      return { version, dir };
    }
  }
  throw new Error(`No build-tools version under ${base} has aapt2, apksigner and zipalign.`);
}

export function tool(buildTools: BuildTools, name: (typeof TOOLS)[number]): string {
  return path.join(buildTools.dir, name);
}

/** zipalign gained `-P <kb>` (page alignment for 16 KB devices) in build-tools 35. */
export function zipalignArgs(buildToolsVersion: string, input: string, output: string): string[] {
  const major = Number.parseInt(buildToolsVersion, 10);
  const pageFlag = major >= 35 ? ['-P', '16'] : ['-p'];
  return [...pageFlag, '-f', '4', input, output];
}

const SKIP_DIRS = new Set(['node_modules', '.git', '.gradle', 'intermediates', 'tmp']);

// Gradle: <module>/build/outputs/apk/[<flavor>/]release/*.apk
const GRADLE_RELEASE_APK = /(?:^|\/)build\/outputs\/apk\/(?:[^/]+\/)*release\/[^/]+\.apk$/;
// Flutter: build/app/outputs/flutter-apk/app-release.apk (or app-<abi>-release.apk)
const FLUTTER_RELEASE_APK = /(?:^|\/)build\/app\/outputs\/flutter-apk\/[^/]*release[^/]*\.apk$/;

/**
 * Finds release APKs written by Gradle (`<module>/build/outputs/apk/.../release/`)
 * or Flutter (`build/app/outputs/flutter-apk/`). Paths are matched relative to
 * `root`, so a parent folder named "release" doesn't make debug builds count.
 */
export function findReleaseApks(root: string, maxDepth = 8): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full, depth + 1);
      } else if (entry.name.endsWith('.apk') && !entry.name.endsWith('-signed.apk')) {
        // `-signed.apk` is this action's own output from an earlier run.
        const relative = path.relative(root, full).split(path.sep).join('/');
        if (GRADLE_RELEASE_APK.test(relative) || FLUTTER_RELEASE_APK.test(relative)) found.push(full);
      }
    }
  };
  walk(root, 0);
  return found.sort();
}

export function pickApk(candidates: string[], root: string): string {
  if (candidates.length === 0) {
    throw new Error(
      `No release APK found under ${root} (looked in **/build/outputs/apk/**/release/ and build/app/outputs/flutter-apk/). ` +
        'Set `apk-path` to the APK your build produces.',
    );
  }
  // Gradle names the APK `*-release-unsigned.apk` when no signing config is set.
  const signed = candidates.filter((c) => !c.includes('-unsigned'));
  const pool = signed.length > 0 ? signed : candidates;
  if (pool.length > 1) {
    throw new Error(
      `Found several release APKs; set \`apk-path\` to pick one:\n${pool.map((c) => `  ${c}`).join('\n')}`,
    );
  }
  return pool[0]!;
}

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  addEasProfile,
  findExpoApps,
  inspectNative,
  inspectNodeApp,
  parseRefs,
  pickActionRef,
  suggestTemplate,
} from '../cli/project.js';
import { easBuildStep, nextSteps, renderWorkflow } from '../cli/workflow.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(join(repoRoot, path), 'utf8');
const workflowBlocks = (text: string) =>
  [...text.matchAll(/```yaml[^\n]*\n(name: Publish to dApp Store\n[\s\S]*?)```/g)].map((m) => m[1]);
const pinPages = [
  'README.md',
  'website/content/docs/workflows.mdx',
  'website/content/docs/eas.mdx',
  'website/content/docs/reference.mdx',
  'website/app/(home)/page.tsx',
];
const pins = (text: string) => [...text.matchAll(/dovidmoishe\/dapp-store-publish@[^\s`]*(?: # \S+)?/g)].map((m) => m[0]);
const [, releasedSha = '', releasedTag = ''] =
  /dovidmoishe\/dapp-store-publish@([0-9a-f]{40}) # (v\d+\.\d+\.\d+)$/m.exec(read('website/content/docs/workflows.mdx')) ?? [];
const released = { sha: releasedSha, label: releasedTag };

describe('docs', () => {
  it('pin every example to the same released commit', () => {
    expect(released.sha).toMatch(/^[0-9a-f]{40}$/);
    for (const page of pinPages) {
      const found = pins(read(page));
      expect(found.length, page).toBeGreaterThan(0);
      expect(new Set(found), page).toEqual(new Set([`dovidmoishe/dapp-store-publish@${released.sha} # ${released.label}`]));
    }
  });
});

describe('init templates', () => {
  const [native, expo, flutter, apk] = workflowBlocks(read('website/content/docs/workflows.mdx'));
  const easDocs = read('website/content/docs/eas.mdx');
  const [eas] = workflowBlocks(easDocs);

  it('match the workflows in the docs', () => {
    expect(renderWorkflow({ template: 'native', actionRef: released })).toBe(native);
    expect(
      renderWorkflow({ template: 'expo', actionRef: released, appDir: 'apps/mobile', lockDir: 'apps/mobile', packageManager: 'npm' }),
    ).toBe(expo);
    expect(renderWorkflow({ template: 'flutter', actionRef: released })).toBe(flutter);
    expect(renderWorkflow({ template: 'apk', actionRef: released })).toBe(apk);
    expect(renderWorkflow({ template: 'eas', actionRef: released, appDir: '.', packageManager: 'npm' })).toBe(eas);
  });

  it('match the README', () => {
    expect(new Set(workflowBlocks(read('README.md')))).toEqual(new Set([native, expo, flutter, apk, eas]));
  });

  it('swap in the docs step for publishing a tested EAS build', () => {
    const step = /```yaml\n(- name: Find the EAS build of this commit\n[\s\S]*?)```/.exec(easDocs)?.[1] ?? '';
    const indented = step.replace(/^(?=.)/gm, '      ');
    expect(indented).not.toBe('');
    expect(renderWorkflow({ template: 'eas-tested', actionRef: released, packageManager: 'npm' })).toBe(
      eas?.replace(`${easBuildStep().join('\n')}\n`, indented),
    );
  });

  it('pin the action with its tag and start as a dry run', () => {
    const out = renderWorkflow({ template: 'apk', actionRef: { sha: 'a'.repeat(40), label: 'v1.2.0' }, dryRun: true });
    expect(out).toContain(`- uses: dovidmoishe/dapp-store-publish@${'a'.repeat(40)} # v1.2.0\n`);
    expect(out).toMatch(/signer-keypair: \$\{\{ secrets.DAPP_STORE_SIGNER_KEYPAIR \}\}\n {10}dry-run: true #/);
  });

  it('set up pnpm in a monorepo whose lockfile is at the root', () => {
    const out = renderWorkflow({
      template: 'eas',
      actionRef: released,
      appDir: 'apps/mobile',
      lockDir: '.',
      packageManager: 'pnpm',
      nodeVersionFile: '.nvmrc',
    });
    expect(out).toContain(
      [
        '    defaults:',
        '      run:',
        '        working-directory: apps/mobile # your Expo app',
        '    steps:',
        '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
        '        with:',
        '          persist-credentials: false',
        '      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1',
        '      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
        '        with:',
        '          node-version-file: .nvmrc',
        '          cache: pnpm',
        '      - run: pnpm install --frozen-lockfile',
        '        working-directory: .',
        '      - name: Build on EAS',
      ].join('\n'),
    );
  });

  it('set up Yarn Berry and Bun without the setup-node cache', () => {
    const berry = renderWorkflow({ template: 'expo', actionRef: released, packageManager: 'yarn-berry' });
    expect(berry).toContain('      - run: corepack enable\n      - run: yarn install --immutable\n');
    expect(berry).not.toContain('cache:');
    expect(berry).toContain('working-directory: android\n');
    expect(berry).toContain('path: android/app/build/outputs/apk/release/app-release.apk');
    const bun = renderWorkflow({ template: 'expo', actionRef: released, packageManager: 'bun' });
    expect(bun).toContain('      - uses: oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0\n      - run: bun install --frozen-lockfile\n');
  });

  it('list the secrets each workflow needs', () => {
    const eas = nextSteps({ template: 'eas', repo: 'acme/app', platform: 'linux', dryRun: true }).join('\n');
    expect(eas).toContain('https://github.com/acme/app/settings/environments');
    expect(eas).toContain('gh secret set EXPO_TOKEN --env eas');
    expect(eas).not.toContain('ANDROID_KEYSTORE');
    expect(eas).toContain('dry run');
    const expoSteps = nextSteps({ template: 'expo', platform: 'darwin' }).join('\n');
    expect(expoSteps).toContain('base64 -i release.jks | gh secret set ANDROID_KEYSTORE_BASE64 --env dapp-store');
    expect(expoSteps).not.toContain('EXPO_TOKEN');
  });
});

describe('project detection', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const fixture = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'dsp-init-'));
    dirs.push(root);
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    return root;
  };
  const expoPkg = JSON.stringify({ dependencies: { expo: '55.0.0' } });

  it('finds an EAS app in a pnpm monorepo', () => {
    const root = fixture({
      'package.json': JSON.stringify({ packageManager: 'pnpm@11.22.0' }),
      'pnpm-lock.yaml': '',
      '.nvmrc': '24\n',
      'apps/mobile/package.json': expoPkg,
      'apps/mobile/eas.json': '{}',
      'apps/web/package.json': JSON.stringify({ dependencies: { next: '16.0.0' } }),
    });
    const apps = findExpoApps(root);
    expect(apps).toEqual(['apps/mobile']);
    expect(suggestTemplate(root, apps)).toBe('eas');
    expect(inspectNodeApp(root, 'apps/mobile')).toEqual({
      lockDir: '.',
      packageManager: 'pnpm',
      nodeVersionFile: '.nvmrc',
      warnings: [],
    });
  });

  it('puts the app you run it from first', () => {
    const root = fixture({ 'apps/a/package.json': expoPkg, 'apps/b/package.json': expoPkg });
    expect(findExpoApps(root, join(root, 'apps/b'))).toEqual(['apps/b', 'apps/a']);
  });

  it('warns when pnpm has no packageManager, and when there is no lockfile', () => {
    const pnpm = fixture({ 'package.json': expoPkg, 'pnpm-lock.yaml': '' });
    expect(inspectNodeApp(pnpm, '.').warnings.join()).toContain('packageManager');
    const none = fixture({ 'package.json': expoPkg });
    expect(inspectNodeApp(none, '.')).toMatchObject({ packageManager: 'npm', lockDir: '.' });
    expect(inspectNodeApp(none, '.').warnings.join()).toContain('No lockfile');
  });

  it('tells Yarn Berry from Yarn 1', () => {
    expect(inspectNodeApp(fixture({ 'package.json': expoPkg, 'yarn.lock': '' }), '.').packageManager).toBe('yarn');
    expect(inspectNodeApp(fixture({ 'package.json': expoPkg, 'yarn.lock': '', '.yarnrc.yml': '' }), '.').packageManager).toBe(
      'yarn-berry',
    );
  });

  it('suggests Expo without eas.json, then Flutter, native and prebuilt', () => {
    const expo = fixture({ 'package.json': expoPkg });
    expect(suggestTemplate(expo, findExpoApps(expo))).toBe('expo');
    expect(suggestTemplate(fixture({ 'pubspec.yaml': 'name: app\nflutter:\n  uses-material-design: true\n' }), [])).toBe('flutter');
    const native = fixture({ gradlew: '', 'app/build.gradle.kts': 'android {}' });
    expect(suggestTemplate(native, [])).toBe('native');
    expect(suggestTemplate(fixture({ 'README.md': '' }), [])).toBe('apk');
  });

  it('names the native APK by whether release builds are signed', () => {
    expect(inspectNative(fixture({ gradlew: '', 'app/build.gradle.kts': 'android {}' }))).toEqual({
      apkName: 'app-release-unsigned.apk',
    });
    const signed = 'android { signingConfigs { create("release") {} }\n buildTypes { release { signingConfig = signingConfigs.getByName("release") } } }';
    expect(inspectNative(fixture({ gradlew: '', 'app/build.gradle.kts': signed }))).toEqual({ apkName: 'app-release.apk' });
    expect(inspectNative(fixture({ 'app/build.gradle': '' }))).toBeUndefined();
  });
});

describe('addEasProfile', () => {
  it('adds an APK profile that extends production, keeping the rest', () => {
    const text = JSON.stringify(
      { cli: { appVersionSource: 'remote' }, build: { production: { autoIncrement: true } }, submit: { production: {} } },
      null,
      4,
    );
    const result = addEasProfile(text);
    expect(result).toMatchObject({ status: 'added', autoVersion: true });
    expect(JSON.parse(result.text ?? '')).toEqual({
      cli: { appVersionSource: 'remote' },
      build: { production: { autoIncrement: true }, 'dapp-store': { extends: 'production', android: { buildType: 'apk' } } },
      submit: { production: {} },
    });
    expect(result.text).toMatch(/^ {4}"cli"/m);
    expect(result.text?.endsWith('}\n')).toBe(true);
  });

  it('leaves an existing profile alone', () => {
    expect(addEasProfile('{"build":{"dapp-store":{"android":{"buildType":"apk"}}}}')).toEqual({ status: 'exists', autoVersion: false });
    expect(addEasProfile('{"build":{"dapp-store":{}}}').status).toBe('not-apk');
    expect(addEasProfile('{"build":{}}')).toMatchObject({ status: 'added', autoVersion: false });
    expect(addEasProfile('{ // comment\n}').status).toBe('unparseable');
  });
});

describe('pickActionRef', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  const c = 'c'.repeat(40);
  const d = 'd'.repeat(40);
  const refs = parseRefs(
    [
      `${a}\trefs/heads/main`,
      `${b}\trefs/tags/v1.9.3`,
      `${c}\trefs/tags/v1.10.0`,
      `${d}\trefs/tags/v1.10.0^{}`,
      `${a}\trefs/tags/v2.0.0`,
      `${a}\trefs/tags/v1.11.0-rc.1`,
    ].join('\n'),
  );

  it('pins the newest v1 release, resolving annotated tags', () => {
    expect(pickActionRef(refs)).toEqual({ sha: d, label: 'v1.10.0' });
  });

  it('pins main before the first release', () => {
    expect(pickActionRef(parseRefs(`${a}\trefs/heads/main\n`))).toEqual({ sha: a, label: 'main', unreleased: true });
    expect(() => pickActionRef(new Map())).toThrow(/--ref/);
  });

  it('takes a tag or a full SHA', () => {
    expect(pickActionRef(refs, 'v1.9.3')).toEqual({ sha: b, label: 'v1.9.3' });
    expect(pickActionRef(refs, c)).toEqual({ sha: c });
    expect(() => pickActionRef(refs, 'abc1234')).toThrow(/full 40-character/);
    expect(() => pickActionRef(refs, 'v9.9.9')).toThrow(/no tag or branch/);
  });
});

describe('dapp-store-publish init', () => {
  const sha = 'e'.repeat(40);
  const bin = join(repoRoot, 'cli/bin.js');
  const run = (cwd: string, ...args: string[]) =>
    spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });

  it('writes the workflow and the EAS profile, and will not overwrite without --force', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsp-init-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: root });
      execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:acme/app.git'], { cwd: root });
      writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { expo: '55.0.0' } }));
      writeFileSync(join(root, 'package-lock.json'), '{}');
      writeFileSync(join(root, 'eas.json'), JSON.stringify({ build: { production: {} } }, null, 2));

      const first = run(root, 'init', '--yes', '--ref', sha);
      expect(first.stderr).toBe('');
      expect(first.status).toBe(0);
      expect(first.stdout).toContain('Added a dapp-store build profile to eas.json.');
      expect(first.stdout).toContain('https://github.com/acme/app/settings/environments');
      const workflow = readFileSync(join(root, '.github/workflows/publish-dapp-store.yml'), 'utf8');
      expect(workflow).toContain(`uses: dovidmoishe/dapp-store-publish@${sha}\n`);
      expect(workflow).toContain('--profile dapp-store');
      expect(workflow).toContain('dry-run: true');
      expect(JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8')).build['dapp-store']).toEqual({
        extends: 'production',
        android: { buildType: 'apk' },
      });

      const again = run(root, 'init', '--yes', '--ref', sha, '--template', 'expo');
      expect(again.status).toBe(1);
      expect(again.stderr).toContain('--force');
      const forced = run(root, 'init', '--yes', '--ref', sha, '--template', 'expo', '--force');
      expect(forced.status).toBe(0);
      expect(readFileSync(join(root, '.github/workflows/publish-dapp-store.yml'), 'utf8')).toContain('npx expo prebuild');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects an unknown template or command', () => {
    expect(run(repoRoot, 'init', '--template', 'ios').status).toBe(1);
    expect(run(repoRoot, 'publish').status).toBe(1);
    const outside = run(repoRoot, 'init', '--yes', '--ref', sha, '--app-dir', '../elsewhere');
    expect(outside.status).toBe(1);
    expect(outside.stderr).toContain('inside the repository');
    expect(run(repoRoot, '--help').stdout).toContain('Usage: npx dapp-store-publish init');
  });
});

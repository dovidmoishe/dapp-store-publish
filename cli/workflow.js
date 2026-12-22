// @ts-check
// Renders the release workflows that `dapp-store-publish init` writes. They are
// the same workflows the docs and the README show; tests/cli.test.ts fails if
// the two drift apart.
import { posix } from 'node:path';

export const ACTION = 'dovidmoishe/dapp-store-publish';
export const WORKFLOW_PATH = '.github/workflows/publish-dapp-store.yml';
export const DOCS_URL = 'https://dovidmoishe.github.io/dapp-store-publish/docs';

const EAS_CLI = 'eas-cli@28.0.0';
const USES = {
  checkout: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
  setupNode: 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
  pnpm: 'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1',
  bun: 'oven-sh/setup-bun@0c5077e51419868618aeaa5fe8019c62421857d6 # v2.2.0',
  flutter: 'subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2.23.0',
  upload: 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2',
  download: 'actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2',
};

/** @typedef {'eas' | 'eas-tested' | 'expo' | 'native' | 'flutter' | 'apk'} Template */
/** @typedef {'npm' | 'pnpm' | 'yarn' | 'yarn-berry' | 'bun'} PackageManager */

/** @type {Record<Template, string>} */
export const TEMPLATES = {
  eas: 'EAS: build on Expo’s servers when you publish a release',
  'eas-tested': 'EAS: publish the build of that commit you already tested',
  expo: 'Expo: prebuild and build with Gradle on GitHub',
  native: 'Native Android (Gradle)',
  flutter: 'Flutter',
  apk: 'Prebuilt APK you attach to the release',
};

/** @type {Record<PackageManager, string>} */
const INSTALL = {
  npm: 'npm ci',
  pnpm: 'pnpm install --frozen-lockfile',
  yarn: 'yarn install --frozen-lockfile',
  'yarn-berry': 'yarn install --immutable',
  bun: 'bun install --frozen-lockfile',
};

/** setup-node caches these; the lockfile is its cache key. */
/** @type {Partial<Record<PackageManager, string>>} */
const NODE_CACHE_LOCKFILE = { npm: 'package-lock.json', pnpm: 'pnpm-lock.yaml', yarn: 'yarn.lock' };

/**
 * @typedef {object} WorkflowOptions
 * @property {Template} template
 * @property {{ sha: string, label?: string }} actionRef Commit to pin the action to, and its tag for the comment.
 * @property {string} [appDir] Expo app directory, relative to the repository root.
 * @property {string} [lockDir] Directory with the lockfile, relative to the repository root.
 * @property {PackageManager} [packageManager]
 * @property {string} [nodeVersionFile] `.nvmrc` or `.node-version`, relative to the repository root.
 * @property {string} [apkName] File name Gradle gives the release APK (native only).
 * @property {boolean} [dryRun] Add `dry-run: true` for the first test release.
 */

/** @param {WorkflowOptions} o */
export function renderWorkflow(o) {
  const lines = [
    'name: Publish to dApp Store',
    '',
    'on:',
    '  release:',
    '    types: [published]',
    '',
    'permissions: {}',
    '',
    'jobs:',
  ];
  if (o.template !== 'apk') lines.push(...buildJob(o), '');
  lines.push(...publishJob(o));
  return `${lines.join('\n')}\n`;
}

/** @param {WorkflowOptions} o */
function buildJob(o) {
  const app = o.appDir ?? '.';
  switch (o.template) {
    case 'native':
      return [
        '  build:',
        '    runs-on: ubuntu-24.04',
        '    permissions:',
        '      contents: read',
        '    steps:',
        ...checkout(),
        '      - run: ./gradlew assembleRelease',
        ...upload('app/build/outputs/apk/release/*.apk'),
      ];
    case 'flutter':
      return [
        '  build:',
        '    runs-on: ubuntu-24.04',
        '    permissions:',
        '      contents: read',
        '    steps:',
        ...checkout(),
        `      - uses: ${USES.flutter}`,
        '        with:',
        '          channel: stable',
        '      - run: flutter build apk --release',
        ...upload('build/app/outputs/flutter-apk/app-release.apk'),
      ];
    case 'expo': {
      const android = posix.join(app, 'android');
      return [
        '  build:',
        '    runs-on: ubuntu-24.04',
        '    permissions:',
        '      contents: read',
        ...workingDirectory(app),
        '    steps:',
        ...checkout(),
        ...installSteps(o),
        '      - run: npx expo prebuild --platform android --no-install',
        '      - run: ./gradlew assembleRelease',
        `        working-directory: ${android}`,
        ...upload(`${android}/app/build/outputs/apk/release/app-release.apk`),
      ];
    }
    case 'eas':
    case 'eas-tested':
      return [
        '  build:',
        '    runs-on: ubuntu-24.04',
        '    timeout-minutes: 120 # includes time in the EAS queue',
        '    environment: eas # holds EXPO_TOKEN, apart from your store secrets',
        '    permissions:',
        '      contents: read',
        ...workingDirectory(app),
        '    steps:',
        ...checkout(),
        ...installSteps(o),
        ...(o.template === 'eas' ? easBuildStep() : easFindStep()),
        '      - name: Download the APK',
        '        run: |',
        `          url="$(jq -r '.[0].artifacts.buildUrl // empty' "$RUNNER_TEMP/builds.json")"`,
        '          if [[ "$url" != https://*.apk ]]; then',
        `            echo '::error::The EAS build has no APK. Set "android": { "buildType": "apk" } in the dapp-store profile.'`,
        '            exit 1',
        '          fi',
        '          curl -fsSL --retry 3 -o "$RUNNER_TEMP/app.apk" "$url"',
        '          jq -r \'.[0] | "EAS build `\\(.id)`: profile \\(.buildProfile), version \\(.appVersion) (\\(.appBuildVersion)), commit `\\(.gitCommitHash)`"\' \\',
        '            "$RUNNER_TEMP/builds.json" >> "$GITHUB_STEP_SUMMARY"',
        ...upload('${{ runner.temp }}/app.apk'),
      ];
    default:
      return [];
  }
}

export function easBuildStep() {
  return [
    '      - name: Build on EAS',
    '        env:',
    '          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}',
    `        run: npx --yes ${EAS_CLI} build --platform android --profile dapp-store --non-interactive --json > "$RUNNER_TEMP/builds.json"`,
  ];
}

export function easFindStep() {
  return [
    '      - name: Find the EAS build of this commit',
    '        env:',
    '          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}',
    '        run: |',
    `          npx --yes ${EAS_CLI} build:list --platform android --status finished --build-profile dapp-store \\`,
    '            --git-commit-hash "$GITHUB_SHA" --limit 1 --non-interactive --json > "$RUNNER_TEMP/builds.json"',
    '          if [[ "$(jq length "$RUNNER_TEMP/builds.json")" == 0 ]]; then',
    '            echo "::error::No finished dapp-store EAS build for commit $GITHUB_SHA. Build it first: eas build -p android --profile dapp-store"',
    '            exit 1',
    '          fi',
  ];
}

/** @param {WorkflowOptions} o */
function publishJob(o) {
  const signs = o.template === 'native' || o.template === 'expo' || o.template === 'flutter';
  const lines = ['  publish:'];
  if (o.template !== 'apk') lines.push('    needs: build');
  lines.push(
    '    runs-on: ubuntu-24.04',
    '    environment: dapp-store',
    '    permissions:',
    '      contents: write # to add the result to the release notes',
    '    steps:',
  );
  if (o.template === 'apk') {
    lines.push(
      '      - name: Download the APK from the release',
      '        env:',
      '          GH_TOKEN: ${{ github.token }}',
      '          TAG: ${{ github.event.release.tag_name }}',
      `        run: gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern '*.apk' --output app.apk`,
      '',
    );
  } else {
    lines.push(`      - uses: ${USES.download}`, '        with:', '          name: apk', '          path: apk');
  }
  const label = o.actionRef.label ? ` # ${o.actionRef.label}` : '';
  lines.push(`      - uses: ${ACTION}@${o.actionRef.sha}${label}`, '        with:', `          apk-path: ${apkPath(o)}`);
  if (signs) {
    lines.push(
      '          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}',
      '          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}',
      '          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}',
      '          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}',
    );
  }
  lines.push(
    '          api-key: ${{ secrets.DAPP_STORE_API_KEY }}',
    '          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}',
  );
  if (o.dryRun) lines.push('          dry-run: true # delete this line once your first test release passes');
  return lines;
}

/** @param {WorkflowOptions} o */
function apkPath(o) {
  switch (o.template) {
    case 'native':
      return `apk/${o.apkName ?? 'app-release-unsigned.apk'}`;
    case 'eas':
    case 'eas-tested':
      return 'apk/app.apk';
    case 'apk':
      return 'app.apk';
    default:
      return 'apk/app-release.apk';
  }
}

/** @param {WorkflowOptions} o */
function installSteps(o) {
  const pm = o.packageManager ?? 'npm';
  const lockDir = o.lockDir ?? o.appDir ?? '.';
  const lines = [];
  if (pm === 'pnpm') {
    lines.push(`      - uses: ${USES.pnpm}`);
    if (lockDir !== '.') lines.push('        with:', `          package_json_file: ${posix.join(lockDir, 'package.json')}`);
  }
  lines.push(`      - uses: ${USES.setupNode}`, '        with:');
  lines.push(o.nodeVersionFile ? `          node-version-file: ${o.nodeVersionFile}` : '          node-version: 22');
  const lockfile = NODE_CACHE_LOCKFILE[pm];
  if (lockfile) {
    lines.push(`          cache: ${pm}`);
    if (lockDir !== '.') lines.push(`          cache-dependency-path: ${posix.join(lockDir, lockfile)}`);
  }
  if (pm === 'bun') lines.push(`      - uses: ${USES.bun}`);
  if (pm === 'yarn-berry') lines.push('      - run: corepack enable');
  lines.push(`      - run: ${INSTALL[pm]}`);
  if (lockDir !== (o.appDir ?? '.')) lines.push(`        working-directory: ${lockDir}`);
  return lines;
}

/** @param {string} app */
function workingDirectory(app) {
  return app === '.' ? [] : ['    defaults:', '      run:', `        working-directory: ${app} # your Expo app`];
}

function checkout() {
  return [`      - uses: ${USES.checkout}`, '        with:', '          persist-credentials: false'];
}

/** @param {string} path */
function upload(path) {
  return [
    `      - uses: ${USES.upload}`,
    '        with:',
    '          name: apk',
    `          path: ${path}`,
    '          if-no-files-found: error',
  ];
}

/**
 * What the user still has to do after the workflow file exists.
 * @param {{ template: Template, repo?: string, platform?: string, dryRun?: boolean }} o
 */
export function nextSteps(o) {
  const settings = o.repo ? `https://github.com/${o.repo}/settings/environments` : 'Settings → Environments';
  const eas = o.template === 'eas' || o.template === 'eas-tested';
  const signs = o.template === 'native' || o.template === 'expo' || o.template === 'flutter';
  const base64 = o.platform === 'darwin' ? 'base64 -i release.jks' : 'base64 -w0 release.jks';
  /** @type {string[][]} */
  const steps = [
    [
      'Your app must already be live in the dApp Store; this workflow ships updates.',
      'If it isn’t, create it and submit the first release by hand: https://publish.solanamobile.com',
    ],
    [
      `Create a GitHub environment named dapp-store: ${settings}`,
      'Add yourself as a required reviewer, and allow only your release tags (v*).',
    ],
  ];
  if (eas) {
    steps.push([
      'Create a second environment named eas the same way, with your Expo access token:',
      '  gh secret set EXPO_TOKEN --env eas',
    ]);
  }
  steps.push([
    'Add the store secrets. Each command asks for the value, so nothing lands in your shell history:',
    '  gh secret set DAPP_STORE_API_KEY --env dapp-store',
    '  gh secret set DAPP_STORE_SIGNER_KEYPAIR --env dapp-store < dapp-store-publisher.json',
    ...(signs
      ? [
          `  ${base64} | gh secret set ANDROID_KEYSTORE_BASE64 --env dapp-store`,
          '  gh secret set ANDROID_KEYSTORE_PASSWORD --env dapp-store',
          '  gh secret set ANDROID_KEY_ALIAS --env dapp-store',
          '  gh secret set ANDROID_KEY_PASSWORD --env dapp-store',
        ]
      : []),
    'The API key is in the portal under Settings → API keys. The keypair is a small funded wallet just for CI; the guide below shows how to make one.',
  ]);
  if (o.template === 'eas-tested') {
    steps.push([
      'Build and test the commit you want to ship: eas build -p android --profile dapp-store',
      'Then publish a GitHub release on that commit.',
    ]);
  }
  if (o.template === 'apk') {
    steps.push(['Attach your signed release APK to each GitHub release before you publish it.']);
  }
  steps.push(
    o.dryRun
      ? [
          'Commit the workflow and publish a test release (a pre-release is fine). It runs as a dry run and submits nothing.',
          'When it passes, delete the dry-run line, and the test release.',
        ]
      : ['Commit the workflow. Publishing a release now submits it, after your approval.'],
  );
  return steps.map((step, i) => step.map((line, j) => (j === 0 ? `${i + 1}. ${line}` : `   ${line}`)).join('\n'));
}

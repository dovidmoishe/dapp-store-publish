// @ts-check
// Looks at the user's repository: which framework, where the app lives, which
// package manager, and which commit of the action to pin.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { ACTION } from './workflow.js';

/** The action's major version this CLI writes workflows for. */
export const ACTION_MAJOR = 1;
const ACTION_GIT_URL = `https://github.com/${ACTION}.git`;
const FULL_SHA = /^[0-9a-f]{40}$/;

/** @typedef {import('./workflow.js').Template} Template */
/** @typedef {import('./workflow.js').PackageManager} PackageManager */

/** @param {string} file */
export function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** @param {string} path */
const toPosix = (path) => (path === '' ? '.' : path.split(sep).join('/'));

/**
 * Expo apps in the repository: the current directory, the root, and apps/* and packages/*.
 * @param {string} root
 * @param {string} [cwd]
 */
export function findExpoApps(root, cwd = root) {
  const dirs = new Set();
  const here = toPosix(relative(root, cwd));
  if (!here.startsWith('..')) dirs.add(here);
  dirs.add('.');
  for (const parent of ['apps', 'packages']) {
    for (const name of subdirectories(join(root, parent))) dirs.add(`${parent}/${name}`);
  }
  return [...dirs].filter((dir) => {
    const pkg = readJson(join(root, dir, 'package.json'));
    return Boolean(pkg?.dependencies?.expo || pkg?.devDependencies?.expo);
  });
}

/** @param {string} dir */
function subdirectories(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

/** @type {[string, PackageManager][]} */
const LOCKFILES = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

/**
 * Package manager, lockfile and Node version for a JavaScript app.
 * @param {string} root
 * @param {string} appDir
 */
export function inspectNodeApp(root, appDir) {
  /** @type {string[]} */
  const warnings = [];
  let lockDir = appDir;
  /** @type {PackageManager | undefined} */
  let packageManager;
  for (let dir = appDir; ; dir = posix.dirname(dir)) {
    const found = LOCKFILES.find(([file]) => existsSync(join(root, dir, file)));
    if (found) {
      lockDir = dir;
      packageManager = found[1];
      break;
    }
    if (dir === '.') break;
  }
  if (!packageManager) {
    packageManager = 'npm';
    warnings.push(`No lockfile found for ${appDir}. Commit one, or the install step fails.`);
  }
  if (packageManager === 'yarn' && existsSync(join(root, lockDir, '.yarnrc.yml'))) packageManager = 'yarn-berry';
  const manifest = posix.join(lockDir, 'package.json');
  if (packageManager === 'pnpm' && !readJson(join(root, manifest))?.packageManager) {
    warnings.push(
      `pnpm/action-setup reads the pnpm version from "packageManager" in ${manifest}, and it's missing. Add it, for example with: corepack use pnpm@latest`,
    );
  }
  const nodeVersionFile = [...new Set([appDir, lockDir, '.'])]
    .flatMap((dir) => ['.nvmrc', '.node-version'].map((file) => posix.join(dir, file)))
    .find((file) => existsSync(join(root, file)));
  return { lockDir, packageManager, nodeVersionFile, warnings };
}

/**
 * A Gradle project at the root, with the app module in app/.
 * @param {string} root
 */
export function inspectNative(root) {
  if (!existsSync(join(root, 'gradlew'))) return undefined;
  const gradle = ['app/build.gradle.kts', 'app/build.gradle'].map((f) => join(root, f)).find((f) => existsSync(f));
  if (!gradle) return undefined;
  // Without a signing config for release builds, Gradle names the APK *-unsigned.apk.
  const signs = /\bsigningConfig\b/.test(readFileSync(gradle, 'utf8'));
  return { apkName: signs ? 'app-release.apk' : 'app-release-unsigned.apk' };
}

/**
 * The workflow that fits the repository best.
 * @param {string} root
 * @param {string[]} expoApps
 * @returns {Template}
 */
export function suggestTemplate(root, expoApps) {
  const [app] = expoApps;
  if (app !== undefined) return existsSync(join(root, app, 'eas.json')) ? 'eas' : 'expo';
  const pubspec = join(root, 'pubspec.yaml');
  if (existsSync(pubspec) && /^\s*flutter:/m.test(readFileSync(pubspec, 'utf8'))) return 'flutter';
  if (inspectNative(root)) return 'native';
  return 'apk';
}

/**
 * Adds a `dapp-store` build profile that makes an APK, keeping the rest of eas.json.
 * @param {string} text Contents of eas.json.
 * @returns {{ status: 'added' | 'exists' | 'not-apk' | 'unparseable', text?: string, autoVersion?: boolean }}
 */
export function addEasProfile(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: 'unparseable' };
  }
  if (typeof json !== 'object' || json === null) return { status: 'unparseable' };
  const build = (json.build ??= {});
  const existing = build['dapp-store'];
  const profile = existing ?? (build.production ? { extends: 'production', android: { buildType: 'apk' } } : { android: { buildType: 'apk' } });
  const autoIncrement = profile.autoIncrement ?? (profile.extends ? build[profile.extends]?.autoIncrement : undefined);
  const autoVersion = json.cli?.appVersionSource === 'remote' && Boolean(autoIncrement);
  if (existing) return { status: existing.android?.buildType === 'apk' ? 'exists' : 'not-apk', autoVersion };
  build['dapp-store'] = profile;
  const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? '  ';
  return { status: 'added', text: `${JSON.stringify(json, null, indent)}\n`, autoVersion };
}

/**
 * Refs of the action's repository, with annotated tags resolved to their commits.
 * @param {string} lsRemoteOutput Output of `git ls-remote`.
 */
export function parseRefs(lsRemoteOutput) {
  /** @type {Map<string, string>} */
  const refs = new Map();
  for (const line of lsRemoteOutput.split('\n')) {
    const [sha, name] = line.trim().split('\t');
    if (!sha || !name || !FULL_SHA.test(sha)) continue;
    if (name.endsWith('^{}')) refs.set(name.slice(0, -3), sha);
    else if (!refs.has(name)) refs.set(name, sha);
  }
  return refs;
}

/**
 * The commit to pin. By default the newest vMAJOR.x.y tag, or main before the first release.
 * @param {Map<string, string>} refs
 * @param {string} [wanted] A tag, a branch or a full commit SHA.
 * @returns {{ sha: string, label?: string, unreleased?: boolean }}
 */
export function pickActionRef(refs, wanted) {
  if (wanted && FULL_SHA.test(wanted)) return { sha: wanted };
  if (wanted && /^[0-9a-f]{7,39}$/.test(wanted)) throw new Error('Use the full 40-character commit SHA; workflows can’t pin a short one.');
  if (wanted) {
    const sha = refs.get(`refs/tags/${wanted}`) ?? refs.get(`refs/heads/${wanted}`);
    if (!sha) throw new Error(`${ACTION} has no tag or branch named ${wanted}.`);
    return { sha, label: wanted };
  }
  const releases = [...refs.keys()]
    .map((name) => /^refs\/tags\/(v(\d+)\.(\d+)\.(\d+))$/.exec(name))
    .filter((m) => m !== null && Number(m[2]) === ACTION_MAJOR)
    .map((m) => ({ name: m?.[0] ?? '', tag: m?.[1] ?? '', version: [Number(m?.[3]), Number(m?.[4])] }))
    .sort((a, b) => (b.version[0] ?? 0) - (a.version[0] ?? 0) || (b.version[1] ?? 0) - (a.version[1] ?? 0));
  const [latest] = releases;
  if (latest) return { sha: refs.get(latest.name) ?? '', label: latest.tag };
  const main = refs.get('refs/heads/main');
  if (main) return { sha: main, label: 'main', unreleased: true };
  throw new Error(`Found no v${ACTION_MAJOR} release of ${ACTION}. Pass --ref with a full commit SHA.`);
}

/** @param {string[]} args @param {string} [cwd] */
function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: 30_000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

/** @param {string} [wanted] */
export function resolveActionRef(wanted) {
  if (wanted && FULL_SHA.test(wanted)) return pickActionRef(new Map(), wanted);
  let output;
  try {
    output = git(['ls-remote', ACTION_GIT_URL]);
  } catch {
    throw new Error(`Couldn't list the versions of ${ACTION} with git. Check your connection, or pass --ref with a full commit SHA.`);
  }
  return pickActionRef(parseRefs(output), wanted);
}

/** @param {string} cwd */
export function gitRoot(cwd) {
  try {
    return git(['rev-parse', '--show-toplevel'], cwd).trim();
  } catch {
    return undefined;
  }
}

/** owner/repo of the origin remote, if it's on GitHub. @param {string} root */
export function githubRepo(root) {
  try {
    const url = git(['remote', 'get-url', 'origin'], root).trim();
    return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  } catch {
    return undefined;
  }
}

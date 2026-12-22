#!/usr/bin/env node
// @ts-check
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { URL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  addEasProfile,
  findExpoApps,
  gitRoot,
  githubRepo,
  inspectNative,
  inspectNodeApp,
  readJson,
  resolveActionRef,
  suggestTemplate,
} from './project.js';
import { ACTION, DOCS_URL, TEMPLATES, WORKFLOW_PATH, nextSteps, renderWorkflow } from './workflow.js';

/** @typedef {import('./workflow.js').Template} Template */

const HELP = `Usage: npx dapp-store-publish init [options]

Writes ${WORKFLOW_PATH}, a workflow that publishes your Android app
to the Solana dApp Store when you publish a GitHub release, and lists the
secrets to add.

Options:
  --template <name>  ${Object.keys(TEMPLATES).join(', ')}. Detected if left out.
  --app-dir <dir>    Expo app directory, relative to the repository root.
  --ref <ref>        Version of ${ACTION} to pin: a tag such as v1.0.0, or a
                     full commit SHA. Default: the latest v1 release.
  --force            Overwrite an existing workflow file.
  -y, --yes          Use the detected answers without asking.
  -h, --help         Show this help.
  -v, --version      Show the version.

Docs: ${DOCS_URL}
`;

/** @param {string[]} argv */
async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      template: { type: 'string' },
      'app-dir': { type: 'string' },
      ref: { type: 'string' },
      force: { type: 'boolean' },
      yes: { type: 'boolean', short: 'y' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
    console.log(pkg.version);
    return 0;
  }
  if (values.help || positionals.length === 0) {
    console.log(HELP);
    return 0;
  }
  if (positionals[0] !== 'init' || positionals.length > 1) {
    console.error(`Unknown command: ${positionals.join(' ')}\n\n${HELP}`);
    return 1;
  }
  if (values.template !== undefined && !(values.template in TEMPLATES)) {
    console.error(`--template must be one of: ${Object.keys(TEMPLATES).join(', ')}`);
    return 1;
  }

  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY && !values.yes);
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
  try {
    return await init({ ...values, template: /** @type {Template | undefined} */ (values.template) }, rl);
  } finally {
    rl?.close();
  }
}

/** @param {Template} template */
const usesNode = (template) => template === 'expo' || template === 'eas' || template === 'eas-tested';

/**
 * @param {{ template?: Template, 'app-dir'?: string, ref?: string, force?: boolean }} flags
 * @param {import('node:readline/promises').Interface | undefined} rl Absent when not asking questions.
 */
async function init(flags, rl) {
  const cwd = process.cwd();
  const top = gitRoot(cwd);
  const root = top ?? cwd;
  if (!top) console.warn(`Not in a git repository; writing to ${root}.`);

  const appDirFlag = flags['app-dir'] && posix.normalize(flags['app-dir'].replaceAll('\\', '/')).replace(/(.)\/$/, '$1');
  if (appDirFlag && (appDirFlag.startsWith('..') || posix.isAbsolute(appDirFlag) || /^[A-Za-z]:/.test(appDirFlag))) {
    console.error('--app-dir must be a directory inside the repository, relative to its root.');
    return 1;
  }
  const ref = resolveActionRef(flags.ref);

  let expoApps = appDirFlag ? [appDirFlag] : findExpoApps(root, cwd);
  if (expoApps.length > 1 && rl && (!flags.template || usesNode(flags.template))) {
    expoApps = [await choose(rl, 'Which Expo app?', expoApps, 0, (d) => d, '')];
  }
  const suggested = suggestTemplate(root, expoApps);
  /** @type {Template} */
  let template = flags.template ?? suggested;
  if (!flags.template && rl) {
    const keys = /** @type {Template[]} */ (Object.keys(TEMPLATES));
    template = await choose(rl, 'Which workflow?', keys, keys.indexOf(suggested), (k) => TEMPLATES[k]);
  }

  /** @type {import('./workflow.js').WorkflowOptions} */
  const options = { template, actionRef: { sha: '' }, dryRun: true };
  /** @type {string[]} */
  const warnings = [];
  if (usesNode(template)) {
    const appDir = expoApps[0] ?? '.';
    if (expoApps.length > 1) warnings.push(`Found several Expo apps; using ${appDir}. Pick another with --app-dir.`);
    if (expoApps.length === 0) warnings.push('Found no Expo app; assuming it is at the repository root. Pick another with --app-dir.');
    const app = inspectNodeApp(root, appDir);
    warnings.push(...app.warnings);
    Object.assign(options, { appDir, lockDir: app.lockDir, packageManager: app.packageManager, nodeVersionFile: app.nodeVersionFile });
  }
  if (template === 'native') options.apkName = inspectNative(root)?.apkName;

  options.actionRef = { sha: ref.sha, label: ref.label };
  if (ref.unreleased) warnings.push(`${ACTION} has no release yet, so this pins the latest commit on main.`);

  const workflowFile = join(root, WORKFLOW_PATH);
  if (existsSync(workflowFile) && !flags.force) {
    const overwrite = rl && (await confirm(rl, `${WORKFLOW_PATH} already exists. Overwrite it?`, false));
    if (!overwrite) {
      console.error(`${WORKFLOW_PATH} already exists. Pass --force to overwrite it.`);
      return 1;
    }
  }

  /** @type {string[]} */
  const done = [];
  if (template === 'eas' || template === 'eas-tested') {
    const easFile = posix.join(options.appDir ?? '.', 'eas.json');
    const easPath = join(root, easFile);
    const eas = existsSync(easPath) ? addEasProfile(readFileSync(easPath, 'utf8')) : undefined;
    if (!eas) {
      warnings.push(`Found no ${easFile}. Run "eas build:configure", then add the dapp-store profile from ${DOCS_URL}/eas/`);
    } else if (eas.status === 'unparseable') {
      warnings.push(`Couldn't read ${easFile} as JSON. Add the dapp-store profile from ${DOCS_URL}/eas/ by hand.`);
    } else if (eas.status === 'not-apk') {
      warnings.push(`The dapp-store profile in ${easFile} doesn't build an APK. Set "android": { "buildType": "apk" } in it.`);
    } else if (eas.status === 'added' && eas.text) {
      if (!rl || (await confirm(rl, `Add a dapp-store build profile (APK) to ${easFile}?`, true))) {
        writeFileSync(easPath, eas.text);
        done.push(`Added a dapp-store build profile to ${easFile}.`);
      } else {
        warnings.push(`The workflow builds the dapp-store profile; add it to ${easFile}: ${DOCS_URL}/eas/`);
      }
    }
    if (eas && !eas.autoVersion) {
      warnings.push(
        'Raise android.versionCode for every release, or let EAS do it: "appVersionSource": "remote" under "cli" in eas.json, and "autoIncrement": true on the profile.',
      );
    }
  }
  if (template === 'expo') {
    const eas = readJson(join(root, options.appDir ?? '.', 'eas.json'));
    warnings.push(
      eas?.cli?.appVersionSource === 'remote'
        ? 'eas.json keeps versionCode on EAS ("appVersionSource": "remote"), but this workflow builds with Gradle from android.versionCode in your app config. Raise that one for every release, or use the eas template.'
        : 'Raise android.versionCode in your app config for every release, or the portal rejects the update.',
    );
  }

  mkdirSync(dirname(workflowFile), { recursive: true });
  writeFileSync(workflowFile, renderWorkflow(options));
  done.unshift(`Wrote ${WORKFLOW_PATH}, pinned to ${ACTION}@${ref.sha.slice(0, 7)}${ref.label ? ` (${ref.label})` : ''}.`);

  console.log(['', ...done, ...warnings.map((w) => `Note: ${w}`), '', 'Next steps:', ...nextSteps({ template, repo: githubRepo(root), platform: process.platform, dryRun: options.dryRun }), '', `Guide: ${DOCS_URL}/setup/`].join('\n'));
  return 0;
}

/**
 * @template T
 * @param {import('node:readline/promises').Interface} rl
 * @param {string} question
 * @param {T[]} items
 * @param {number} defaultIndex
 * @param {(item: T) => string} label
 * @param {string} [defaultNote] Shown after the default item.
 * @returns {Promise<T>}
 */
async function choose(rl, question, items, defaultIndex, label, defaultNote = 'detected') {
  console.log(`\n${question}`);
  items.forEach((item, i) => console.log(`  ${i + 1}) ${label(item)}${i === defaultIndex && defaultNote ? ` (${defaultNote})` : ''}`));
  for (;;) {
    const answer = (await rl.question(`Choose 1-${items.length} [${defaultIndex + 1}]: `)).trim();
    const item = items[answer === '' ? defaultIndex : Number(answer) - 1];
    if (item !== undefined) return item;
  }
}

/**
 * @param {import('node:readline/promises').Interface} rl
 * @param {string} question
 * @param {boolean} fallback
 */
async function confirm(rl, question, fallback) {
  const answer = (await rl.question(`${question} ${fallback ? '[Y/n]' : '[y/N]'} `)).trim().toLowerCase();
  return answer === '' ? fallback : answer.startsWith('y');
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    // readline rejects the open question when the user presses Ctrl+C or Ctrl+D.
    const cancelled = error instanceof Error && error.name === 'AbortError';
    console.error(cancelled ? '\nCancelled; nothing was written.' : error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  },
);

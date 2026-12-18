import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as core from '@actions/core';

import { findBuildTools, findReleaseApks, pickApk, tool, zipalignArgs, type BuildTools } from './android.js';
import { explainFailure, extractCliError, parsePublishOutput, type PublishResult } from './cliOutput.js';
import { redact } from './redact.js';
import { run, runOrThrow, withoutWorkflowCommands } from './exec.js';
import { editReleaseBody, releaseFromEvent, runUrl } from './github.js';
import { normalizeSignerKeypair, parseInputs, type ActionInputs, type SigningInputs } from './inputs.js';
import { renderReport, updateReleaseBody, type ReportInput } from './report.js';
import { checkVersion, parseBadging, type ApkInfo } from './version.js';
import { resolveWhatsNew } from './whatsNew.js';

const CLI_PATH = fileURLToPath(new URL('./dapp-store-cli.js', import.meta.url));

/** Every secret value, including the forms the action derives from them. */
function secretValues(inputs: ActionInputs): string[] {
  const values = [
    inputs.apiKey,
    inputs.signerKeypair,
    inputs.signing?.keystoreBase64,
    inputs.signing?.keystorePassword,
    inputs.signing?.keyPassword,
    // RPC URLs often embed a provider API key.
    inputs.rpcUrl,
  ];
  if (inputs.signerKeypair) {
    try {
      values.push(normalizeSignerKeypair(inputs.signerKeypair));
    } catch {
      // Reported when the keypair is checked.
    }
  }
  return values.filter((v): v is string => !!v);
}

function writeSecretFile(dir: string, name: string, data: string | Buffer): string {
  const file = path.join(dir, name);
  writeFileSync(file, data, { mode: 0o600 });
  chmodSync(file, 0o600);
  return file;
}

async function buildApk(command: string, cwd: string): Promise<void> {
  await core.group('Build APK', async () => {
    core.info(`$ ${command}`);
    const result = await run('bash', ['-eo', 'pipefail', '-c', command], { cwd, stream: true });
    if (result.code !== 0) throw new Error(`build-command failed with exit code ${result.code}; see the "Build APK" log group.`);
  });
}

async function signApk(bt: BuildTools, apkPath: string, signing: SigningInputs, temp: string): Promise<string> {
  return core.group('Sign APK', async () => {
    const keystoreBytes = Buffer.from(signing.keystoreBase64, 'base64');
    if (keystoreBytes.length === 0) throw new Error('`keystore-base64` did not decode to any bytes.');
    const keystore = writeSecretFile(temp, 'release.keystore', keystoreBytes);
    try {
      const aligned = path.join(temp, 'aligned.apk');
      await runOrThrow(tool(bt, 'zipalign'), zipalignArgs(bt.version, apkPath, aligned));

      // Reads from the aligned copy, so re-signing a `-signed.apk` in place is safe.
      const signed = apkPath.replace(/(-unsigned|-signed)?\.apk$/i, '-signed.apk');
      await runOrThrow(
        tool(bt, 'apksigner'),
        [
          'sign',
          '--ks', keystore,
          '--ks-pass', 'env:DSP_KEYSTORE_PASSWORD',
          '--ks-key-alias', signing.keyAlias,
          '--key-pass', 'env:DSP_KEY_PASSWORD',
          '--out', signed,
          aligned,
        ],
        {
          env: {
            ...process.env,
            DSP_KEYSTORE_PASSWORD: signing.keystorePassword,
            DSP_KEY_PASSWORD: signing.keyPassword,
          },
        },
      );
      // apksigner also writes a v4 signature (.idsig) used only for incremental installs.
      rmSync(`${signed}.idsig`, { force: true });
      core.info(`Signed ${path.basename(apkPath)} with key alias ${signing.keyAlias} -> ${signed}`);
      return signed;
    } finally {
      rmSync(keystore, { force: true });
    }
  });
}

async function verifySignature(bt: BuildTools, apkPath: string): Promise<void> {
  const result = await run(tool(bt, 'apksigner'), ['verify', '--print-certs', apkPath]);
  if (result.code !== 0) {
    throw new Error(
      `${path.basename(apkPath)} is not signed or its signature is invalid. ` +
        'Sign it in your build, or pass keystore-base64, keystore-password and key-alias so this action signs it.\n' +
        result.output.trim().slice(-1000),
    );
  }
  // React Native, Flutter and Expo templates sign release builds with the debug key by default.
  if (/certificate DN: .*\bCN=Android Debug\b/.test(result.output)) {
    throw new Error(
      `${path.basename(apkPath)} is signed with the Android debug key. Sign it with your release key: ` +
        'pass that keystore as keystore-base64, keystore-password and key-alias, or set up release signing in your build.',
    );
  }
  const digest = /certificate SHA-256 digest:\s*(\S+)/.exec(result.output)?.[1];
  if (digest) {
    core.info(`Signing certificate SHA-256: ${digest} (must match the key used for your first dApp Store release)`);
  }
}

async function readApk(bt: BuildTools, apkPath: string): Promise<ApkInfo> {
  const output = await runOrThrow(tool(bt, 'aapt2'), ['dump', 'badging', apkPath]);
  return parseBadging(output);
}

/** A failed submission, with whatever identifiers the CLI printed before it failed. */
class PublishError extends Error {
  constructor(
    message: string,
    readonly partial: PublishResult,
  ) {
    super(message);
  }
}

async function publish(
  inputs: ActionInputs,
  apkPath: string,
  whatsNew: string,
  temp: string,
): Promise<PublishResult> {
  const keypair = writeSecretFile(temp, 'signer-keypair.json', normalizeSignerKeypair(inputs.signerKeypair!));
  try {
    const args = [
      CLI_PATH,
      '--apk-file', apkPath,
      '--whats-new', whatsNew,
      '--keypair', keypair,
      '--portal-url', inputs.portalUrl,
      '--verbose',
    ];
    if (inputs.rpcUrl) args.push('--rpc-url', inputs.rpcUrl);
    if (inputs.idempotencyKey) args.push('--idempotency-key', inputs.idempotencyKey);

    const env = {
      ...process.env,
      DAPP_STORE_API_KEY: inputs.apiKey,
      NO_COLOR: '1',
      FORCE_COLOR: '0',
      NODE_NO_WARNINGS: '1',
    };

    // Run from the temp dir so the CLI does not load a .env from the repo, and
    // don't let text from the portal act as workflow commands.
    const result = await core.group('Submit to the dApp Store', () =>
      run(process.execPath, args, { cwd: temp, env, stream: true, stopCommands: true }),
    );
    const succeeded = result.code === 0 && /This app is now in review/.test(result.output);
    if (!succeeded) {
      const message = extractCliError(result.output) ?? `dapp-store CLI exited with code ${result.code}.`;
      throw new PublishError(message, parsePublishOutput(result.output));
    }
    return parsePublishOutput(result.output);
  } finally {
    rmSync(keypair, { force: true });
  }
}

function portalReleaseUrl(portalUrl: string, releaseId: string | undefined): string {
  return releaseId ? `${portalUrl}/dashboard/releases/${encodeURIComponent(releaseId)}` : `${portalUrl}/dashboard`;
}

export async function main(): Promise<void> {
  let inputs: ActionInputs;
  try {
    inputs = parseInputs((name) => core.getInput(name));
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
    return;
  }
  const secrets = secretValues(inputs);
  for (const secret of secrets) core.setSecret(secret);

  const release = releaseFromEvent();
  const workDir = path.resolve(inputs.workingDirectory);
  const temp = mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'dapp-store-publish-'));
  chmodSync(temp, 0o700);

  const report: ReportInput = { outcome: 'failed', runUrl: runUrl() };
  try {
    // Check the keypair up front, so a dry run catches a bad secret too.
    if (inputs.signerKeypair) normalizeSignerKeypair(inputs.signerKeypair);
    if (inputs.buildCommand) await buildApk(inputs.buildCommand, workDir);

    let apkPath = inputs.apkPath
      ? path.resolve(workDir, inputs.apkPath)
      : pickApk(findReleaseApks(workDir), workDir);
    if (!existsSync(apkPath)) throw new Error(`APK not found: ${apkPath}`);

    const bt = findBuildTools();
    core.info(`Using Android build-tools ${bt.version}`);
    if (inputs.signing) apkPath = await signApk(bt, apkPath, inputs.signing, temp);
    await verifySignature(bt, apkPath);

    const apk = await readApk(bt, apkPath);
    Object.assign(report, apk);
    core.info(`APK: ${apkPath}`);
    core.info(`Package: ${apk.packageName}`);
    core.info(`versionName: ${apk.versionName}`);
    core.info(`versionCode: ${apk.versionCode}`);
    core.setOutput('apk-path', apkPath);
    core.setOutput('package-name', apk.packageName);
    core.setOutput('version-name', apk.versionName);
    core.setOutput('version-code', String(apk.versionCode));

    const check = checkVersion(apk, { previousVersionCode: inputs.previousVersionCode, tag: release?.tagName });
    for (const warning of check.warnings) core.warning(warning);
    if (check.errors.length > 0) throw new Error(check.errors.join('\n'));
    if (inputs.previousVersionCode === undefined) {
      core.info(
        'The portal does not expose the live versionCode to API clients; set `previous-version-code` to check it before submitting.',
      );
    }

    const whatsNew = resolveWhatsNew(
      { input: inputs.whatsNew, releaseBody: release?.body, releaseName: release?.name },
      inputs.whatsNewMaxLength,
    );
    if (whatsNew.truncated) {
      core.warning(`"What's new" was cut to ${inputs.whatsNewMaxLength} characters.`);
    }
    core.startGroup(`What's new (from ${whatsNew.source}, ${Array.from(whatsNew.text).length} chars)`);
    await withoutWorkflowCommands(async () => core.info(whatsNew.text));
    core.endGroup();

    if (inputs.dryRun) {
      report.outcome = 'dry-run';
      report.portalUrl = `${inputs.portalUrl}/dashboard`;
      core.info('dry-run is true: everything checked, nothing submitted.');
    } else {
      const result = await publish(inputs, apkPath, whatsNew.text, temp);
      report.outcome = 'submitted';
      report.releaseId = result.releaseId;
      report.releaseMintAddress = result.releaseMintAddress;
      report.portalUrl = portalReleaseUrl(inputs.portalUrl, result.releaseId);
      core.setOutput('release-id', result.releaseId ?? '');
      core.setOutput('release-mint-address', result.releaseMintAddress ?? '');
    }
    core.setOutput('portal-url', report.portalUrl ?? '');
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (error instanceof PublishError && error.partial.releaseId) {
      // Lets the user find the half-finished release, or run `dapp-store resume --release-id`.
      report.releaseId = error.partial.releaseId;
      report.portalUrl = portalReleaseUrl(inputs.portalUrl, error.partial.releaseId);
      core.setOutput('release-id', error.partial.releaseId);
      core.setOutput('portal-url', report.portalUrl);
      message += `\n\nThe portal had created release ${error.partial.releaseId} before this failed.`;
    }
    if (report.packageName) message = explainFailure(message, report.packageName);
    report.outcome = 'failed';
    // The release body and job summary are not masked like the log is.
    report.error = redact(message, secrets);
    core.setFailed(report.error);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  try {
    await core.summary.addRaw(renderReport(report)).write();
  } catch {
    // No job summary outside GitHub Actions.
  }

  if (!release) {
    if (inputs.commentOnRelease) core.info('Not triggered by a release event; skipping the release note.');
    return;
  }
  if (!inputs.commentOnRelease || inputs.dryRun) return;
  if (!inputs.githubToken) {
    core.warning('No github-token; cannot add the result to the release.');
    return;
  }
  try {
    const edited = await editReleaseBody(inputs.githubToken, release.id, (body) => updateReleaseBody(body, report));
    core.info(
      edited
        ? `Added the result to ${release.htmlUrl}`
        : `Left the release notes alone: they already show versionCode ${report.versionCode} as submitted.`,
    );
  } catch (error) {
    core.warning(`Could not update the release: ${error instanceof Error ? error.message : String(error)}`);
  }
}

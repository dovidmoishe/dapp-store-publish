import { createPrivateKey, createPublicKey } from 'node:crypto';

// PKCS#8 DER header for a raw 32-byte Ed25519 seed.
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

function publicKeyFromSeed(seed: Uint8Array): Buffer {
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  // The SPKI DER encoding ends with the raw 32-byte public key.
  return createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
}

export const DEFAULT_PORTAL_URL = 'https://publish.solanamobile.com';

// The portal has no documented or enforced limit on "What's new"; this keeps
// the store listing readable. Callers can raise or lower it.
export const DEFAULT_WHATS_NEW_MAX_LENGTH = 4000;

export interface SigningInputs {
  keystoreBase64: string;
  keystorePassword: string;
  keyAlias: string;
  keyPassword: string;
}

export interface ActionInputs {
  apkPath?: string;
  buildCommand?: string;
  workingDirectory: string;
  whatsNew?: string;
  whatsNewMaxLength: number;
  apiKey?: string;
  signerKeypair?: string;
  signing?: SigningInputs;
  previousVersionCode?: number;
  dryRun: boolean;
  commentOnRelease: boolean;
  githubToken?: string;
  portalUrl: string;
  rpcUrl?: string;
  idempotencyKey?: string;
}

export type InputReader = (name: string) => string;

export class InputError extends Error {}

export function parseBoolean(name: string, raw: string, fallback: boolean): boolean {
  const value = raw.trim().toLowerCase();
  if (value === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new InputError(`Input \`${name}\` must be "true" or "false", got "${raw}".`);
}

export function parsePositiveInteger(name: string, raw: string): number | undefined {
  const value = raw.trim();
  if (value === '') return undefined;
  if (!/^\d+$/.test(value) || Number(value) < 1 || !Number.isSafeInteger(Number(value))) {
    throw new InputError(`Input \`${name}\` must be a positive integer, got "${raw}".`);
  }
  return Number(value);
}

function optional(raw: string): string | undefined {
  const value = raw.trim();
  return value === '' ? undefined : value;
}

function parseHttpsUrl(name: string, raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new InputError(`Input \`${name}\` must be a URL, got "${raw}".`);
  }
  if (url.protocol !== 'https:') {
    throw new InputError(`Input \`${name}\` must use https.`);
  }
  return url.toString().replace(/\/+$/, '');
}

function parseSigning(read: InputReader): SigningInputs | undefined {
  const keystoreBase64 = read('keystore-base64').replace(/\s+/g, '');
  const keystorePassword = read('keystore-password');
  const keyAlias = read('key-alias').trim();
  const keyPassword = read('key-password');

  const given = [keystoreBase64, keystorePassword, keyAlias, keyPassword].some((v) => v !== '');
  if (!given) return undefined;

  const missing = [
    ['keystore-base64', keystoreBase64],
    ['keystore-password', keystorePassword],
    ['key-alias', keyAlias],
  ]
    .filter(([, value]) => value === '')
    .map(([name]) => `\`${name}\``);
  if (missing.length > 0) {
    throw new InputError(
      `Signing needs ${missing.join(', ')} as well. Set all of keystore-base64, keystore-password and key-alias, or none of them.`,
    );
  }

  return {
    keystoreBase64,
    keystorePassword,
    keyAlias,
    keyPassword: keyPassword === '' ? keystorePassword : keyPassword,
  };
}

export function parseInputs(read: InputReader): ActionInputs {
  const dryRun = parseBoolean('dry-run', read('dry-run'), false);
  const apkPath = optional(read('apk-path'));
  const buildCommand = optional(read('build-command'));
  if (!apkPath && !buildCommand) {
    throw new InputError('Set `apk-path`, or `build-command` to build the APK first.');
  }

  const apiKey = optional(read('api-key'));
  const signerKeypair = optional(read('signer-keypair'));
  if (!dryRun) {
    const missing = [
      ['api-key', apiKey],
      ['signer-keypair', signerKeypair],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => `\`${name}\``);
    if (missing.length > 0) {
      const verb = missing.length === 1 ? 'is' : 'are';
      throw new InputError(`${missing.join(' and ')} ${verb} required unless \`dry-run\` is true.`);
    }
  }

  const whatsNewMaxLength =
    parsePositiveInteger('whats-new-max-length', read('whats-new-max-length')) ??
    DEFAULT_WHATS_NEW_MAX_LENGTH;

  const portalRaw = optional(read('portal-url'));
  // Validated but passed on verbatim: it often carries a provider API key, and
  // a rewritten URL would no longer match the masked secret.
  const rpcRaw = optional(read('rpc-url'));
  if (rpcRaw) parseHttpsUrl('rpc-url', rpcRaw);

  return {
    apkPath,
    buildCommand,
    workingDirectory: optional(read('working-directory')) ?? '.',
    whatsNew: optional(read('whats-new')),
    whatsNewMaxLength,
    apiKey,
    signerKeypair,
    signing: parseSigning(read),
    previousVersionCode: parsePositiveInteger('previous-version-code', read('previous-version-code')),
    dryRun,
    commentOnRelease: parseBoolean('comment-on-release', read('comment-on-release'), true),
    githubToken: optional(read('github-token')),
    portalUrl: portalRaw ? parseHttpsUrl('portal-url', portalRaw) : DEFAULT_PORTAL_URL,
    rpcUrl: rpcRaw,
    idempotencyKey: optional(read('idempotency-key')),
  };
}

/**
 * Accepts a Solana CLI keypair as the JSON array from `id.json`, or as that
 * file base64-encoded, and returns the JSON text. Never echoes the secret.
 */
export function normalizeSignerKeypair(raw: string): string {
  const trimmed = raw.trim();
  let text = trimmed;
  if (!trimmed.startsWith('[')) {
    text = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64').toString('utf8').trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  const valid =
    Array.isArray(parsed) &&
    parsed.length === 64 &&
    parsed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  if (!valid) {
    throw new InputError(
      '`signer-keypair` must be a Solana CLI keypair: the JSON array of 64 numbers from id.json, or that file base64-encoded.',
    );
  }
  const bytes = Uint8Array.from(parsed as number[]);
  if (!publicKeyFromSeed(bytes.subarray(0, 32)).equals(Buffer.from(bytes.subarray(32)))) {
    throw new InputError('`signer-keypair` is not a valid keypair: its public half does not match its secret half.');
  }
  return JSON.stringify(parsed);
}

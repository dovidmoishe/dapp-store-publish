import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { DEFAULT_PORTAL_URL, normalizeSignerKeypair, parseInputs } from '../src/inputs.js';

const reader = (values: Record<string, string>) => (name: string) => values[name] ?? '';

function solanaKeypair(): number[] {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return [...seed, ...pub];
}

describe('parseInputs', () => {
  const live = { 'apk-path': 'app.apk', 'api-key': 'k', 'signer-keypair': '[1]' };

  it('applies defaults', () => {
    const inputs = parseInputs(reader(live));
    expect(inputs).toMatchObject({
      apkPath: 'app.apk',
      workingDirectory: '.',
      dryRun: false,
      commentOnRelease: true,
      whatsNewMaxLength: 4000,
      portalUrl: DEFAULT_PORTAL_URL,
    });
    expect(inputs.signing).toBeUndefined();
  });

  it('needs an APK path or a build command', () => {
    expect(() => parseInputs(reader({ 'dry-run': 'true' }))).toThrow(/apk-path/);
    expect(parseInputs(reader({ 'dry-run': 'true', 'build-command': './gradlew assembleRelease' })).apkPath).toBeUndefined();
  });

  it('needs the API key and signer keypair unless dry-run', () => {
    expect(() => parseInputs(reader({ 'apk-path': 'a.apk' }))).toThrow('`api-key` and `signer-keypair` are required');
    expect(() => parseInputs(reader({ 'apk-path': 'a.apk', 'api-key': 'k' }))).toThrow('`signer-keypair` is required');
    expect(parseInputs(reader({ 'apk-path': 'a.apk', 'dry-run': 'true' })).dryRun).toBe(true);
  });

  it('rejects booleans other than true and false', () => {
    expect(() => parseInputs(reader({ ...live, 'dry-run': 'yes' }))).toThrow(/dry-run/);
    expect(parseInputs(reader({ ...live, 'comment-on-release': 'FALSE' })).commentOnRelease).toBe(false);
  });

  it('parses numeric inputs strictly', () => {
    expect(parseInputs(reader({ ...live, 'whats-new-max-length': '500' })).whatsNewMaxLength).toBe(500);
    expect(() => parseInputs(reader({ ...live, 'whats-new-max-length': '0' }))).toThrow(/positive integer/);
    expect(() => parseInputs(reader({ ...live, 'previous-version-code': '1.5' }))).toThrow(/positive integer/);
    expect(parseInputs(reader({ ...live, 'previous-version-code': ' 41 ' })).previousVersionCode).toBe(41);
  });

  it('takes all signing inputs or none, and defaults key-password', () => {
    expect(() => parseInputs(reader({ ...live, 'keystore-base64': 'AAAA' }))).toThrow(
      'Signing needs `keystore-password`, `key-alias` as well',
    );
    const signing = parseInputs(
      reader({ ...live, 'keystore-base64': 'AA\nAA', 'keystore-password': 'pw', 'key-alias': 'upload' }),
    ).signing;
    expect(signing).toEqual({ keystoreBase64: 'AAAA', keystorePassword: 'pw', keyAlias: 'upload', keyPassword: 'pw' });
  });

  it('requires https portal and RPC URLs', () => {
    expect(() => parseInputs(reader({ ...live, 'portal-url': 'http://localhost:3333' }))).toThrow(/https/);
    expect(parseInputs(reader({ ...live, 'portal-url': 'https://staging.example.com/' })).portalUrl).toBe(
      'https://staging.example.com',
    );
    expect(() => parseInputs(reader({ ...live, 'rpc-url': 'not a url' }))).toThrow(/rpc-url/);
  });
});

describe('normalizeSignerKeypair', () => {
  const keypair = solanaKeypair();

  it('accepts the id.json array, raw or base64-encoded', () => {
    const json = JSON.stringify(keypair);
    expect(normalizeSignerKeypair(json)).toBe(json);
    expect(normalizeSignerKeypair(`\n${JSON.stringify(keypair, null, 2)}\n`)).toBe(json);
    expect(normalizeSignerKeypair(Buffer.from(json).toString('base64'))).toBe(json);
  });

  it('rejects anything that is not a 64-byte keypair', () => {
    expect(() => normalizeSignerKeypair('[1,2,3]')).toThrow(/64 numbers/);
    expect(() => normalizeSignerKeypair('not base64 json')).toThrow(/64 numbers/);
    expect(() => normalizeSignerKeypair(JSON.stringify(keypair.map(() => 256)))).toThrow(/64 numbers/);
  });

  it('rejects a keypair whose halves do not match', () => {
    const mismatched = [...keypair.slice(0, 32), ...solanaKeypair().slice(32)];
    expect(() => normalizeSignerKeypair(JSON.stringify(mismatched))).toThrow(/does not match/);
  });

  it('never puts the secret in its error message', () => {
    const secret = JSON.stringify([...keypair.slice(0, 63)]);
    try {
      normalizeSignerKeypair(secret);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(String(keypair[0]) + ',' + String(keypair[1]));
    }
  });
});

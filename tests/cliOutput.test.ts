import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { explainFailure, extractCliError, parsePublishOutput } from '../src/cliOutput.js';

// Rendered by dapp-store-cli 1.0.1 itself (its own boxen and summary code).
// The failure fixtures are real runs; cli-wrapped-error.txt and the identifiers
// in cli-success.txt are made up but rendered by the CLI's own code.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('parsePublishOutput', () => {
  it('reads identifiers from a successful run', () => {
    expect(parsePublishOutput(fixture('cli-success.txt'))).toEqual({
      releaseId: 'rel_01JH8XQ2V9K4',
      publicationSessionId: 'pub_01JH8XQ3',
      releaseMintAddress: 'GZ3hW8cUqYfK7aJ1pD9rT2xM4nB6vE5sL8kQ1wR3tY7u',
      collectionMintAddress: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
      ticketId: '31337',
    });
  });

  it('ignores ANSI colour codes', () => {
    expect(parsePublishOutput('\x1b[36mVerbose: Release ID: abc\x1b[39m').releaseId).toBe('abc');
  });

  it('drops values that are not plain identifiers or addresses', () => {
    const out = [
      'Verbose: Release ID: [click](https://evil.example)',
      'Release mint address: not-base58-0OIl',
      'Ticket ID: 42',
    ].join('\n');
    expect(parsePublishOutput(out)).toEqual({ ticketId: '42' });
  });

  it('returns nothing for a failed run', () => {
    expect(parsePublishOutput(fixture('cli-no-sol.txt'))).toEqual({});
  });
});

describe('extractCliError', () => {
  it('unwraps the error box', () => {
    expect(extractCliError(fixture('cli-no-sol.txt'))).toBe(
      'Signer vHJgudQDqCAsTeoeAVE8YMFKjpMim6EvZxAQLXTjQiW has 0.000000 SOL, but publishing needs at least 0.016000 SOL available before it starts.',
    );
  });

  it('takes the final Error box, not an earlier titled box', () => {
    expect(extractCliError(fixture('cli-bad-keypair.txt'))).toBe('Failed to load the signer keypair.');
  });

  it('rejoins words and URLs that boxen hard-wrapped', () => {
    expect(extractCliError(fixture('cli-wrapped-error.txt'))).toBe(
      'publication.getPublicationSession: Release failed. See ' +
        'https://publish.solanamobile.com/dashboard/apps/0123456789abcdef0123456789abcdef01234567/releases for details.\n' +
        'Cleanup also failed for release rel_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123.',
    );
  });

  it('keeps paragraph breaks', () => {
    // Same geometry as boxen: border, 3 columns of padding, 24-column text area.
    const out = [
      '┌─────────── Error ────────────┐',
      '│                              │',
      '│   First part                 │',
      '│   continues.                 │',
      '│                              │',
      '│   Second.                    │',
      '│                              │',
      '└──────────────────────────────┘',
    ].join('\n');
    expect(extractCliError(out)).toBe('First part continues.\nSecond.');
  });

  it('returns undefined when there is no error box', () => {
    expect(extractCliError(fixture('cli-success.txt'))).toBeUndefined();
  });
});

describe('explainFailure', () => {
  it.each([
    'publication.createIngestionSession: No app found for package finance.example',
    'Dapp not found',
    'Package finance.example does not exist in the portal',
  ])('adds the first-publish hint to "%s"', (message) => {
    expect(explainFailure(message, 'finance.example')).toMatch(/publish its first release by hand/);
  });

  it('leaves unrelated errors alone', () => {
    const message = 'Signer has 0.000000 SOL';
    expect(explainFailure(message, 'finance.example')).toBe(message);
  });
});

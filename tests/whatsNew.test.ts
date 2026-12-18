import { describe, expect, it } from 'vitest';

import { REPORT_END, REPORT_START } from '../src/report.js';
import { cleanReleaseNotes, resolveWhatsNew, truncate } from '../src/whatsNew.js';

describe('cleanReleaseNotes', () => {
  it('normalizes line endings, comments and blank runs', () => {
    expect(cleanReleaseNotes('  ## Fixes\r\n\r\n\r\n\r\n- one   \r\n<!-- hidden -->- two\n\n')).toBe('## Fixes\n\n- one\n- two');
  });

  it('drops a previous report from this action', () => {
    const body = `Bug fixes\n\n${REPORT_START}\n### ✅ Submitted\n${REPORT_END}\n`;
    expect(cleanReleaseNotes(body)).toBe('Bug fixes');
  });

  it('drops an unterminated report to the end', () => {
    expect(cleanReleaseNotes(`Fixes\n${REPORT_START}\n### half`)).toBe('Fixes');
  });
});

describe('truncate', () => {
  it('leaves short text alone', () => {
    expect(truncate('hello', 5)).toBe('hello');
  });

  it('cuts at a word break near the end and adds an ellipsis', () => {
    const out = truncate('the quick brown fox jumps over the lazy dog', 20);
    expect(out).toBe('the quick brown fox…');
    expect(Array.from(out).length).toBeLessThanOrEqual(20);
  });

  it('prefers a line break', () => {
    expect(truncate('- first item here\n- second item that is long', 22)).toBe('- first item here…');
  });

  it('hard-cuts when there is no break in the last fifth', () => {
    expect(truncate('abcdefghijklmnopqrstuvwxyz', 10)).toBe('abcdefghi…');
  });

  it('counts emoji as one character and never splits them', () => {
    const out = truncate('🚀🚀🚀🚀🚀🚀', 4);
    expect(out).toBe('🚀🚀🚀…');
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('resolveWhatsNew', () => {
  it('prefers the input, then the release body, then the release name', () => {
    expect(resolveWhatsNew({ input: 'Manual', releaseBody: 'Body' }, 100)).toMatchObject({ text: 'Manual', source: 'input' });
    expect(resolveWhatsNew({ input: ' ', releaseBody: 'Body', releaseName: 'v1' }, 100)).toMatchObject({
      text: 'Body',
      source: 'release-body',
    });
    expect(resolveWhatsNew({ releaseBody: '<!-- only a comment -->', releaseName: 'v1.2.0' }, 100)).toMatchObject({
      text: 'v1.2.0',
      source: 'release-name',
    });
  });

  it('reports truncation', () => {
    const resolved = resolveWhatsNew({ releaseBody: 'x'.repeat(50) }, 10);
    expect(resolved.truncated).toBe(true);
    expect(Array.from(resolved.text)).toHaveLength(10);
  });

  it('fails when there is nothing to say', () => {
    expect(() => resolveWhatsNew({ releaseBody: '\n\n' }, 100)).toThrow(/whats-new/);
  });
});

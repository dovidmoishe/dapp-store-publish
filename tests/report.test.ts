import { describe, expect, it } from 'vitest';

import { REPORT_END, REPORT_START, renderReport, updateReleaseBody } from '../src/report.js';

describe('renderReport', () => {
  it('renders a submitted release', () => {
    const report = renderReport({
      outcome: 'submitted',
      packageName: 'a.b',
      versionName: '1.4.0',
      versionCode: 42,
      releaseId: 'rel_1',
      portalUrl: 'https://publish.solanamobile.com/dashboard/releases/rel_1',
      releaseMintAddress: 'Mint111',
      runUrl: 'https://github.com/o/r/actions/runs/1',
    });
    expect(report.startsWith(REPORT_START)).toBe(true);
    expect(report.endsWith(REPORT_END)).toBe(true);
    expect(report).toContain('Submitted to the Solana dApp Store');
    expect(report).toContain('- **Version:** `1.4.0` (versionCode 42)');
    expect(report).toContain('[rel_1](https://publish.solanamobile.com/dashboard/releases/rel_1)');
    expect(report).toContain('`Mint111`');
  });

  it('puts errors in a fence that cannot be broken out of', () => {
    const report = renderReport({ outcome: 'failed', error: 'bad ```stuff``` and ~~~~ and ````four' });
    expect(report).toContain('`````\nbad ```stuff``` and ~~~~ and ````four\n`````');
  });

  it('strips its own markers from error text', () => {
    const report = renderReport({ outcome: 'failed', error: `x ${REPORT_END} y` });
    expect(report.split(REPORT_END)).toHaveLength(2);
  });

  it('wraps versionName so it cannot add markup', () => {
    expect(renderReport({ outcome: 'dry-run', versionName: '1.0 [x](https://evil.example)', versionCode: 1 })).toContain(
      '`1.0 [x](https://evil.example)` (versionCode 1)',
    );
  });
});

describe('updateReleaseBody', () => {
  const dryRun = { outcome: 'dry-run' as const };

  it('appends to release notes', () => {
    expect(updateReleaseBody('Notes\n\n', dryRun)).toBe(`Notes\n\n${renderReport(dryRun)}`);
    expect(updateReleaseBody(null, dryRun)).toBe(renderReport(dryRun));
  });

  it('replaces an earlier report in place', () => {
    const first = updateReleaseBody('Notes', { outcome: 'failed', error: 'x' })!;
    const second = updateReleaseBody(`${first}\n\nFooter`, dryRun)!;
    expect(second).toBe(`Notes\n\n${renderReport(dryRun)}\n\nFooter`);
    expect(second.split(REPORT_START)).toHaveLength(2);
  });

  it('keeps a success when a re-run of the same version fails', () => {
    const submitted = updateReleaseBody('Notes', { outcome: 'submitted', versionCode: 7, versionName: '1.0.7' })!;
    expect(updateReleaseBody(submitted, { outcome: 'failed', versionCode: 7, error: 'duplicate' })).toBeUndefined();
    expect(updateReleaseBody(submitted, { outcome: 'failed', versionCode: 8, error: 'x' })).toContain('versionCode 8');
  });

  it('treats $ patterns in the report literally', () => {
    const first = updateReleaseBody('Notes', dryRun)!;
    expect(updateReleaseBody(first, { outcome: 'failed', error: "$& $' $`" })).toContain("$& $' $`");
  });
});

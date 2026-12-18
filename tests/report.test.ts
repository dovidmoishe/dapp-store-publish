import { describe, expect, it } from 'vitest';

import { REPORT_END, REPORT_START, renderReport, upsertReport } from '../src/report.js';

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
    expect(report).toContain('- **Version:** 1.4.0 (versionCode 42)');
    expect(report).toContain('[rel_1](https://publish.solanamobile.com/dashboard/releases/rel_1)');
    expect(report).toContain('`Mint111`');
  });

  it('puts errors in a fence that cannot be broken out of', () => {
    const report = renderReport({ outcome: 'failed', error: 'bad ```stuff```' });
    expect(report).toContain('~~~~\nbad ```stuff```\n~~~~');
  });
});

describe('upsertReport', () => {
  const report = renderReport({ outcome: 'dry-run' });

  it('appends to release notes', () => {
    expect(upsertReport('Notes\n\n', report)).toBe(`Notes\n\n${report}`);
    expect(upsertReport(null, report)).toBe(report);
  });

  it('replaces an earlier report in place', () => {
    const first = upsertReport('Notes', renderReport({ outcome: 'failed', error: 'x' }));
    const second = upsertReport(`${first}\n\nFooter`, report);
    expect(second).toBe(`Notes\n\n${report}\n\nFooter`);
    expect(second.split(REPORT_START)).toHaveLength(2);
  });
});

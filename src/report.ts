export const REPORT_START = '<!-- dapp-store-publish:start -->';
export const REPORT_END = '<!-- dapp-store-publish:end -->';

export interface ReportInput {
  outcome: 'submitted' | 'dry-run' | 'failed';
  packageName?: string;
  versionName?: string;
  versionCode?: number;
  releaseId?: string;
  portalUrl?: string;
  releaseMintAddress?: string;
  error?: string;
  runUrl?: string;
}

const HEADINGS: Record<ReportInput['outcome'], string> = {
  submitted: '✅ Submitted to the Solana dApp Store for review',
  'dry-run': '🧪 Solana dApp Store dry run passed (nothing was submitted)',
  failed: '❌ Solana dApp Store submission failed',
};

function inlineCode(value: string): string {
  return '`' + value.replace(/`/g, "'") + '`';
}

export function renderReport(input: ReportInput): string {
  const lines = [`### ${HEADINGS[input.outcome]}`, ''];
  const rows: [string, string | undefined][] = [
    ['Package', input.packageName && inlineCode(input.packageName)],
    [
      'Version',
      input.versionName !== undefined || input.versionCode !== undefined
        ? `${input.versionName ? inlineCode(input.versionName) : '?'} (versionCode ${input.versionCode ?? '?'})`
        : undefined,
    ],
    ['Portal release', input.releaseId && input.portalUrl ? `[${input.releaseId}](${input.portalUrl})` : undefined],
    ['Release NFT', input.releaseMintAddress && inlineCode(input.releaseMintAddress)],
    ['Workflow run', input.runUrl && `[logs](${input.runUrl})`],
  ];
  for (const [label, value] of rows) {
    if (value) lines.push(`- **${label}:** ${value}`);
  }
  if (input.error) {
    // The block's own markers would cut it short the next time it is replaced.
    const error = input.error.replaceAll(REPORT_START, '').replaceAll(REPORT_END, '').trim();
    // A fence longer than any backtick run inside can't be closed early.
    const longestRun = Math.max(0, ...Array.from(error.matchAll(/`+/g), (m) => m[0].length));
    const fence = '`'.repeat(Math.max(3, longestRun + 1));
    if (lines.at(-1) !== '') lines.push('');
    lines.push(fence, error, fence);
  }
  return [REPORT_START, ...lines, REPORT_END].join('\n');
}

function currentReport(body: string): string | undefined {
  const start = body.indexOf(REPORT_START);
  if (start === -1) return undefined;
  const end = body.indexOf(REPORT_END, start);
  return end === -1 ? undefined : body.slice(start, end + REPORT_END.length);
}

/**
 * Returns the release body with this action's report replaced or appended, or
 * `undefined` to leave it as it is: a failed re-run must not hide that the same
 * versionCode was already submitted.
 */
export function updateReleaseBody(body: string | null | undefined, input: ReportInput): string | undefined {
  const current = (body ?? '').replace(/\r\n?/g, '\n');
  const report = renderReport(input);
  const existing = currentReport(current);
  if (existing !== undefined) {
    const alreadySubmitted =
      input.outcome !== 'submitted' &&
      input.versionCode !== undefined &&
      existing.includes(HEADINGS.submitted) &&
      existing.includes(`(versionCode ${input.versionCode})`);
    if (alreadySubmitted) return undefined;
    return current.replace(existing, () => report);
  }
  const trimmed = current.trimEnd();
  return trimmed === '' ? report : `${trimmed}\n\n${report}`;
}

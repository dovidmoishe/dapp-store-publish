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
        ? `${input.versionName ?? '?'} (versionCode ${input.versionCode ?? '?'})`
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
    const fence = input.error.includes('```') ? '~~~~' : '```';
    if (lines.at(-1) !== '') lines.push('');
    lines.push(fence, input.error.trim(), fence);
  }
  return [REPORT_START, ...lines, REPORT_END].join('\n');
}

/** Replaces this action's report in a release body, or appends it. */
export function upsertReport(body: string | null | undefined, report: string): string {
  const current = (body ?? '').replace(/\r\n?/g, '\n');
  const start = current.indexOf(REPORT_START);
  if (start !== -1) {
    const end = current.indexOf(REPORT_END, start);
    if (end !== -1) {
      return current.slice(0, start) + report + current.slice(end + REPORT_END.length);
    }
  }
  const trimmed = current.trimEnd();
  return trimmed === '' ? report : `${trimmed}\n\n${report}`;
}

import { REPORT_END, REPORT_START } from './report.js';

const ELLIPSIS = '…';

/** Removes this action's own report block and HTML comments from release notes. */
export function cleanReleaseNotes(body: string): string {
  let text = body.replace(/\r\n?/g, '\n');
  const start = text.indexOf(REPORT_START);
  if (start !== -1) {
    const end = text.indexOf(REPORT_END, start);
    text = text.slice(0, start) + (end === -1 ? '' : text.slice(end + REPORT_END.length));
  }
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Shortens text to at most `max` characters (counted as code points), cutting
 * at a line or word break when one falls in the last fifth, and marks the cut
 * with an ellipsis.
 */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  if (max <= 1) return chars.slice(0, max).join('');

  const head = chars.slice(0, max - 1).join('');
  const floor = Math.floor(head.length * 0.8);
  const lineBreak = head.lastIndexOf('\n');
  const space = head.lastIndexOf(' ');
  let cut = head;
  if (/\s/.test(chars[max - 1] ?? '')) cut = head;
  else if (lineBreak >= floor) cut = head.slice(0, lineBreak);
  else if (space >= floor) cut = head.slice(0, space);
  return cut.trimEnd() + ELLIPSIS;
}

export interface WhatsNewSource {
  input?: string;
  releaseBody?: string | null;
  releaseName?: string | null;
}

export interface ResolvedWhatsNew {
  text: string;
  source: 'input' | 'release-body' | 'release-name';
  truncated: boolean;
}

export function resolveWhatsNew(source: WhatsNewSource, max: number): ResolvedWhatsNew {
  const candidates: [ResolvedWhatsNew['source'], string | null | undefined][] = [
    ['input', source.input],
    ['release-body', source.releaseBody],
    ['release-name', source.releaseName],
  ];
  for (const [kind, raw] of candidates) {
    const cleaned = raw ? cleanReleaseNotes(raw) : '';
    if (cleaned !== '') {
      const text = truncate(cleaned, max);
      return { text, source: kind, truncated: text !== cleaned };
    }
  }
  throw new Error(
    'No "what\'s new" text: set the `whats-new` input, or run on a release that has release notes.',
  );
}

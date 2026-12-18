// Parses what the dApp Store CLI (1.0.1, run with --verbose) prints. The CLI
// has no machine-readable output, so this reads its labelled lines.

export interface PublishResult {
  releaseId?: string;
  publicationSessionId?: string;
  releaseMintAddress?: string;
  collectionMintAddress?: string;
  ticketId?: string;
}

// eslint-disable-next-line no-control-regex -- matching ANSI escapes is the point
const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
// boxen frames and padding.
const BOX = /[│─┌┐└┘├┤┬┴┼╭╮╯╰║═]/g;

export function cleanCliText(text: string): string {
  return text
    .replace(ANSI, '')
    .split(/\r?\n/)
    .map((line) => line.replace(BOX, ' ').trim())
    .join('\n');
}

function lastMatch(text: string, label: string): string | undefined {
  const re = new RegExp(`^(?:Verbose:\\s*)?${label}:\\s*(\\S+)\\s*$`, 'gm');
  let value: string | undefined;
  for (const m of text.matchAll(re)) value = m[1];
  return value;
}

export function parsePublishOutput(raw: string): PublishResult {
  const text = cleanCliText(raw);
  const result: PublishResult = {
    releaseId: lastMatch(text, 'Release ID'),
    publicationSessionId: lastMatch(text, 'Publication session ID'),
    releaseMintAddress: lastMatch(text, 'Release mint address'),
    collectionMintAddress: lastMatch(text, 'Collection mint address'),
    ticketId: lastMatch(text, 'Ticket ID'),
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, v]) => v !== undefined),
  ) as PublishResult;
}

/**
 * Returns the text of the CLI's last "Error" box, if it printed one, with
 * boxen's line wrapping undone.
 */
export function extractCliError(raw: string): string | undefined {
  const lines = cleanCliText(raw).split('\n');
  const start = lines.findLastIndex((line) => line === 'Error');
  if (start === -1) return undefined;

  const paragraphs: string[] = [];
  let current: string[] = [];
  let blanks = 0;
  for (const line of lines.slice(start + 1)) {
    if (line !== '') {
      current.push(line);
      blanks = 0;
      continue;
    }
    if (current.length > 0) paragraphs.push(current.join(' '));
    current = [];
    // boxen pads with one blank line, then the bottom border also cleans to blank.
    if (++blanks >= 2 && paragraphs.length > 0) break;
  }
  if (current.length > 0) paragraphs.push(current.join(' '));
  const message = paragraphs.join('\n').trim();
  return message === '' ? undefined : message;
}

const APP_MISSING =
  /(no (matching )?(d?app|application)|(d?app|application|package)[^\n]{0,60}(not found|does not exist|doesn't exist|is not registered|unknown)|not found[^\n]{0,40}package|app nft)/i;

export function firstPublishHint(packageName: string): string {
  return (
    `The portal could not match package ${packageName} to an existing app. ` +
    'This action only ships updates: create the app and publish its first release by hand in the publisher portal ' +
    '(https://publish.solanamobile.com), which also mints the App NFT. Then re-run this workflow.'
  );
}

/** Adds a pointer to the manual first publish when the error looks like a missing app. */
export function explainFailure(message: string, packageName: string): string {
  return APP_MISSING.test(message) ? `${message}\n\n${firstPublishHint(packageName)}` : message;
}

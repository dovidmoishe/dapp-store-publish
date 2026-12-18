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

// What a well-formed value looks like, so text from the portal can't smuggle
// links or markup into the release notes or into users' later workflow steps.
const ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function lastMatch(text: string, label: string, valid: RegExp): string | undefined {
  const re = new RegExp(`^(?:Verbose:\\s*)?${label}:\\s*(\\S+)\\s*$`, 'gm');
  let value: string | undefined;
  for (const m of text.matchAll(re)) value = m[1];
  return value !== undefined && valid.test(value) ? value : undefined;
}

export function parsePublishOutput(raw: string): PublishResult {
  const text = cleanCliText(raw);
  const result: PublishResult = {
    releaseId: lastMatch(text, 'Release ID', ID),
    publicationSessionId: lastMatch(text, 'Publication session ID', ID),
    releaseMintAddress: lastMatch(text, 'Release mint address', BASE58_ADDRESS),
    collectionMintAddress: lastMatch(text, 'Collection mint address', BASE58_ADDRESS),
    ticketId: lastMatch(text, 'Ticket ID', ID),
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, v]) => v !== undefined),
  ) as PublishResult;
}

// boxen (as the CLI configures it) adds a border and 3 columns of padding on each side.
const BOX_CHROME = 2 + 2 * 3;

/**
 * Returns the text of the CLI's last "Error" box, if it printed one, with
 * boxen's line wrapping undone. boxen moves whole words to the next line and
 * only cuts a word that is wider than the box, so a line break is a cut word
 * (rejoined without a space) when the line fills the box and the word across
 * the break is wider than the box. One case stays ambiguous: a long word whose
 * last piece exactly fills a line, followed by another word.
 */
export function extractCliError(raw: string): string | undefined {
  const rawLines = raw.replace(ANSI, '').split(/\r?\n/);
  const lines = cleanCliText(raw).split('\n');
  const start = lines.findLastIndex((line) => line === 'Error');
  if (start === -1) return undefined;
  const innerWidth = Array.from((rawLines[start] ?? '').trim()).length - BOX_CHROME;

  const paragraphs: string[] = [];
  let current = '';
  let previous = '';
  let blanks = 0;
  for (const line of lines.slice(start + 1)) {
    if (line !== '') {
      const wordSoFar = current.slice(current.lastIndexOf(' ') + 1);
      const nextWord = line.split(' ', 1)[0] ?? '';
      const hardWrapped =
        Array.from(previous).length >= innerWidth && Array.from(wordSoFar + nextWord).length > innerWidth;
      current = current === '' ? line : current + (hardWrapped ? '' : ' ') + line;
      previous = line;
      blanks = 0;
      continue;
    }
    if (current !== '') paragraphs.push(current);
    current = '';
    previous = '';
    // boxen pads with one blank line, then the bottom border also cleans to blank.
    if (++blanks >= 2 && paragraphs.length > 0) break;
  }
  if (current !== '') paragraphs.push(current);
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

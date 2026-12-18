/** Replaces every occurrence of each secret (longest first) with `***`. */
export function redact(text: string, secrets: string[]): string {
  return [...new Set(secrets)]
    .filter((secret) => secret.length >= 4)
    .sort((a, b) => b.length - a.length)
    .reduce((out, secret) => out.split(secret).join('***'), text);
}

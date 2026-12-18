import { describe, expect, it } from 'vitest';

import { redact } from '../src/redact.js';

describe('redact', () => {
  it('replaces every occurrence, longest secret first', () => {
    expect(redact('key=abcd1234 url=https://rpc.example/?k=abcd1234xyz', ['abcd1234', 'https://rpc.example/?k=abcd1234xyz'])).toBe(
      'key=*** url=***',
    );
  });

  it('ignores very short values that would mangle ordinary text', () => {
    expect(redact('a b c', ['a', ''])).toBe('a b c');
  });

  it('treats secrets as literal text, not patterns', () => {
    expect(redact('p@ss.(1)+ and p@ss.(1)+', ['p@ss.(1)+'])).toBe('*** and ***');
  });
});

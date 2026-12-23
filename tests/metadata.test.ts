import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const action = readFileSync(new URL('../action.yml', import.meta.url), 'utf8');

describe('action.yml', () => {
  it('fits the GitHub Marketplace limits', () => {
    const description = /^description: (.+)$/m.exec(action)?.[1] ?? '';
    expect(description).not.toBe('');
    expect(description.length).toBeLessThan(125);
  });
});

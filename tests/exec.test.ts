import { describe, expect, it } from 'vitest';

import { run, withoutActionInputs } from '../src/exec.js';

describe('withoutActionInputs', () => {
  it('drops every INPUT_* variable, whatever its case', () => {
    expect(
      withoutActionInputs({ 'INPUT_API-KEY': 'secret', 'input_signer-keypair': 'secret', PATH: '/bin', HOME: '/h' }),
    ).toEqual({ PATH: '/bin', HOME: '/h' });
  });
});

describe('run', () => {
  it('does not pass action inputs to child processes', async () => {
    const result = await run(process.execPath, ['-e', 'console.log(Object.keys(process.env).filter(k => /^input_/i.test(k)).join(","))'], {
      env: { ...process.env, 'INPUT_API-KEY': 'secret', KEEP: '1' },
    });
    expect(result.code).toBe(0);
    expect(result.output.trim()).toBe('');
  });
});

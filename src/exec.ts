import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Echo output to the job log as it arrives. */
  stream?: boolean;
  /** While streaming, stop the runner from acting on `::workflow commands::` in the output. */
  stopCommands?: boolean;
}

export interface RunResult {
  code: number;
  output: string;
}

// Credentials the runner gives JavaScript actions but not ordinary `run:` steps:
// the Actions runtime/cache/artifact token and, with `id-token: write`, the
// OIDC token request.
const RUNNER_CREDENTIALS = /^ACTIONS_(?:RUNTIME_TOKEN|RUNTIME_URL|CACHE_URL|RESULTS_URL|ID_TOKEN_REQUEST_TOKEN|ID_TOKEN_REQUEST_URL)$/i;

/**
 * The runner passes every action input, secrets included, as an `INPUT_*`
 * variable. Child processes (a project's build, SDK tools, the CLI) need
 * neither those nor the runner's credentials, so they don't get them. This
 * stops accidental exposure; it does not sandbox code that runs as the same
 * user (see the README on building in a separate job).
 */
export function withoutActionInputs(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => !key.toUpperCase().startsWith('INPUT_') && !RUNNER_CREDENTIALS.test(key)),
  );
}

/** Runs `block` with workflow commands in log output disabled. */
export async function withoutWorkflowCommands<T>(block: () => Promise<T>): Promise<T> {
  const token = randomUUID();
  process.stdout.write(`::stop-commands::${token}\n`);
  try {
    return await block();
  } finally {
    process.stdout.write(`::${token}::\n`);
  }
}

/** Runs a program without a shell and returns its exit code and combined output. */
export function run(command: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
  const spawnIt = () =>
    new Promise<RunResult>((resolve, reject) => {
      const child = spawn(command, args, {
        cwd: options.cwd,
        env: withoutActionInputs(options.env ?? process.env),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const chunks: Buffer[] = [];
      const collect = (target: NodeJS.WriteStream) => (chunk: Buffer) => {
        chunks.push(chunk);
        if (options.stream) target.write(chunk);
      };
      child.stdout.on('data', collect(process.stdout));
      child.stderr.on('data', collect(process.stderr));
      child.on('error', reject);
      child.on('close', (code) => {
        resolve({ code: code ?? 1, output: Buffer.concat(chunks).toString('utf8') });
      });
    });
  return options.stream && options.stopCommands ? withoutWorkflowCommands(spawnIt) : spawnIt();
}

export async function runOrThrow(command: string, args: string[], options: RunOptions = {}): Promise<string> {
  const result = await run(command, args, options);
  if (result.code !== 0) {
    const tail = options.stream ? '' : `\n${result.output.trim().slice(-2000)}`;
    throw new Error(`${command.split('/').pop()} exited with code ${result.code}.${tail}`);
  }
  return result.output;
}

import { readFileSync } from 'node:fs';

export interface ReleaseContext {
  id: number;
  tagName: string;
  name: string | null;
  body: string | null;
  htmlUrl: string;
}

/** Reads the release from the triggering event payload, if this run came from a release event. */
export function releaseFromEvent(env: NodeJS.ProcessEnv = process.env): ReleaseContext | undefined {
  const eventPath = env.GITHUB_EVENT_PATH;
  if (!eventPath) return undefined;
  let payload: { release?: Record<string, unknown> };
  try {
    payload = JSON.parse(readFileSync(eventPath, 'utf8')) as typeof payload;
  } catch {
    return undefined;
  }
  const r = payload.release;
  if (!r || typeof r.id !== 'number') return undefined;
  return {
    id: r.id,
    tagName: String(r.tag_name ?? ''),
    name: typeof r.name === 'string' ? r.name : null,
    body: typeof r.body === 'string' ? r.body : null,
    htmlUrl: String(r.html_url ?? ''),
  };
}

export function runUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = env;
  if (!GITHUB_SERVER_URL || !GITHUB_REPOSITORY || !GITHUB_RUN_ID) return undefined;
  return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
}

async function api(token: string, method: string, route: string, body?: unknown): Promise<unknown> {
  const base = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const response = await fetch(`${base}${route}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'dapp-store-publish-action',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    const hint =
      response.status === 403 || response.status === 404
        ? ' Give the job `permissions: contents: write` so it can edit the release.'
        : '';
    throw new Error(`GitHub API ${method} ${route} returned ${response.status}: ${detail}${hint}`);
  }
  return response.json();
}

/**
 * Re-reads the release body (it may have been edited since the event) and
 * rewrites it. `transform` returns `undefined` to leave it unchanged; the
 * result says whether the release was edited.
 */
export async function editReleaseBody(
  token: string,
  releaseId: number,
  transform: (body: string | null) => string | undefined,
): Promise<boolean> {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY is not set.');
  const route = `/repos/${repo}/releases/${releaseId}`;
  const release = (await api(token, 'GET', route)) as { body: string | null };
  const body = transform(release.body);
  if (body === undefined) return false;
  await api(token, 'PATCH', route, { body });
  return true;
}

# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue.

Include what you found, how to reproduce it, and which version or commit you used. You should get a reply within a week.

## Using this action safely

- Pin the action to a full commit SHA, not a tag or branch.
- Pass the API key, signer keypair and keystore only through `secrets.*`.
- Keep only a small amount of SOL in the signer keypair; it sits in CI as a hot wallet.
- Give the job only `contents: write` (needed to edit the release) and nothing else.
- Run it from workflows triggered by `release` events in your own repository, not from `pull_request_target` or other events that run untrusted code with secrets.

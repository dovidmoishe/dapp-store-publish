# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue.

Include what you found, how to reproduce it, and which version or commit you used. You should get a reply within a week.

## Using this action safely

- Pin the action to a full commit SHA, not a tag or branch.
- Build the APK in a job with no secrets and pass it to the publish job as an artifact. A build runs third-party code (Gradle plugins, npm packages), and in the publish job that code could read your API key, signer keypair and keystore.
- Put the secrets in a deployment environment (for example `dapp-store`) with required reviewers and with deployment limited to your release tags. Protect those tags with a ruleset. Otherwise anyone with write access can push a tag on an unreviewed commit, publish a release, and run with your secrets.
- Keep only a few releases' worth of SOL in the signer keypair. It is a hot wallet in CI. The CLI blocks transfers in the transactions it signs, but not unlimited priority fees.
- Give the publish job `contents: write` (needed to edit the release) and nothing else. Give the build job `contents: read`.
- Trigger it from `release` events in your own repository. Never trigger it from `pull_request_target` or other events that run untrusted code with secrets.

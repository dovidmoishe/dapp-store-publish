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

## Known advisories in dependencies

As of December 2026, GitHub flags 36 advisories on this repository: 2 critical, 14 high, 18 moderate and 2 low. All of them are in the dependencies of Solana Mobile's [`@solana-mobile/dapp-store-cli`](https://github.com/solana-mobile/dapp-publishing) 1.0.1, which the action bundles into `dist/`. None is in this action's own code. We checked each one against the bundle and a live publish run:

- **crypto-js (both critical), axios, elliptic, csv-parse, stream-json:** not in the action. They come with the old Metaplex JS SDK and Irys libraries, which the CLI depends on but never imports when it publishes. So esbuild leaves them out of `dist/`.
- **bigint-buffer** (high): the bug is in its native add-on. The action doesn't ship `node_modules`, so the add-on can't load and the library uses its pure JavaScript fallback instead. The publish log shows this as `bigint: Failed to load bindings, pure JS will be used`.
- **@solana/web3.js 1.68.0** (high, CVE-2024-30253): crafted input can exhaust memory. The CLI's publishing tools bundle this copy and use it while publishing. At worst, the publish step runs out of memory and fails.
- **image-size** (high): a crafted JXL, HEIF or ICNS image can make it loop forever. The CLI measures your listing's existing images, which it downloads from the portal. At worst, the job hangs until GitHub's job timeout stops it.
- **uuid** (moderate): only affects `v3`, `v5` and `v6` when the caller passes a buffer. The bundled code only calls `v1` and `v4`.

None of these can leak your secrets or change what gets submitted. We bundle the CLI's dependencies at the versions in our lockfile, without overrides, so the action runs the CLI as Solana Mobile ships it. Solana Mobile's [PR #334](https://github.com/solana-mobile/dapp-publishing/pull/334), which drops NFT minting, should remove most of this tree. [#2](https://github.com/dovidmoishe/dapp-store-publish/issues/2) tracks moving to that release, and Solana Mobile tracks dependency updates in [dapp-publishing#238](https://github.com/solana-mobile/dapp-publishing/issues/238).

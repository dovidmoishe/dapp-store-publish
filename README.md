# Publish to Solana dApp Store

A GitHub Action that ships an Android app update to the [Solana dApp Store](https://docs.solanamobile.com/dapp-store) when you publish a GitHub release.

One step in your release workflow:

1. builds the APK (optional),
2. zipaligns and signs it with your keystore (optional, using `apksigner` from the runner's Android SDK),
3. reads `versionCode`, `versionName` and the package name from the APK and checks them,
4. submits it to the dApp Store publisher portal, with the release notes as "What's new",
5. adds the result to the GitHub release notes and the job summary.

It drives Solana Mobile's official [`dapp-store` CLI](https://github.com/solana-mobile/dapp-publishing) (`@solana-mobile/dapp-store-cli`, pinned to 1.0.1 and bundled into `dist/`, so nothing is installed at run time).

```yaml
- uses: dovidmoishe/dapp-store-publish@<commit-sha>
  with:
    apk-path: app/build/outputs/apk/release/app-release.apk
    api-key: ${{ secrets.DAPP_STORE_API_KEY }}
    signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

## Before the first run

### 1. Publish the first release by hand

This action only ships **updates**. The portal finds your app from the APK's package name, so the app must already exist there with its App NFT minted.

1. Sign in to the [publisher portal](https://publish.solanamobile.com) and connect your publisher wallet.
2. Create the app, fill in the listing, upload your first signed release APK and submit it. This mints the App NFT.
3. Keep the keystore you signed that APK with. Every update must be signed with the **same key** and use the **same package name**, with a higher `versionCode`.

If you run the action before this, the submission fails and the error says to do the first release by hand.

### 2. Create the secrets

In your repository, open **Settings → Secrets and variables → Actions** and add:

| Secret | What it is |
| --- | --- |
| `DAPP_STORE_API_KEY` | Portal API key from [Settings → API keys](https://publish.solanamobile.com/dashboard/settings/api-keys). |
| `DAPP_STORE_SIGNER_KEYPAIR` | A Solana keypair: the contents of a Solana CLI `id.json` (a JSON array of 64 numbers), or that file base64-encoded. The CLI uses it to sign the release NFT transaction, and requires it to hold **at least 0.016 SOL on mainnet** (each release costs about 0.015 SOL in rent and fees). Solana Mobile's docs only call it "a signer keypair"; the publisher wallet connected in the portal is the safe choice. |
| `ANDROID_KEYSTORE_BASE64` | Your release keystore, base64-encoded: `base64 -w0 release.jks` (macOS: `base64 -i release.jks`). Only if the action signs the APK. |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password. |
| `ANDROID_KEY_ALIAS` | Key alias in the keystore. |
| `ANDROID_KEY_PASSWORD` | Key password. Leave it out if it equals the keystore password. |

The signer keypair is a hot wallet sitting in CI. Keep only a little SOL in it and top it up as needed.

### 3. Let the workflow edit the release

To write the result back to the release, the job needs `permissions: contents: write`. Without it the submission still happens; the action only warns.

## Workflows

Each workflow runs when a GitHub release is published. The release notes become "What's new" unless you set `whats-new`.

### Native Android (Gradle)

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - uses: dovidmoishe/dapp-store-publish@<commit-sha>
        with:
          build-command: ./gradlew assembleRelease
          # apk-path: app/build/outputs/apk/release/app-release-unsigned.apk
          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}
          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

GitHub's `ubuntu-24.04` image has the Android SDK (with `ANDROID_HOME` set) and Java 17. If your build needs another JDK, add `actions/setup-java` first. If Gradle already signs the release build, drop the four keystore inputs; the action still checks that the APK is signed.

### Expo

`npx expo prebuild` generates `android/`, then Gradle builds it. Expo's generated project signs release builds with the debug key, so let the action sign with your real keystore (it replaces the debug signature).

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-24.04
    defaults:
      run:
        working-directory: apps/mobile # your Expo app
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx expo prebuild --platform android --no-install

      - uses: dovidmoishe/dapp-store-publish@<commit-sha>
        with:
          working-directory: apps/mobile/android
          build-command: ./gradlew assembleRelease
          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}
          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

Set `android.versionCode` in `app.json`/`app.config.*` and bump it for every release, or the portal rejects the update. In a monorepo, adjust `working-directory` and the install step to your package manager.

**With `eas build --local` instead:** use an EAS profile that outputs an APK (`"android": { "buildType": "apk" }`), then pass its output path:

```yaml
      - run: npx eas-cli@<version> build --platform android --profile dapp-store --local --non-interactive --output dapp-store.apk
        env:
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}

      - uses: dovidmoishe/dapp-store-publish@<commit-sha>
        with:
          apk-path: apps/mobile/dapp-store.apk
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

EAS signs with the credentials it manages, so no keystore inputs are needed. Those credentials must be the same key as your first dApp Store release.

### Prebuilt APK attached to the release

Build however you like, attach the signed APK to the GitHub release, and publish the release:

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions:
  contents: write

jobs:
  publish:
    runs-on: ubuntu-24.04
    steps:
      - name: Download the APK from the release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.event.release.tag_name }}
        run: gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern '*.apk' --output app.apk

      - uses: dovidmoishe/dapp-store-publish@<commit-sha>
        with:
          apk-path: app.apk
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

`--pattern '*.apk'` must match exactly one asset; use a narrower pattern if the release has several.

### Try it first

Add `dry-run: true` to any of these. The action builds, signs, reads the version and prints the "What's new" text, but does not submit and does not edit the release. Dry runs need neither the API key nor the signer keypair.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `apk-path` | | APK to submit, relative to `working-directory`. Required unless `build-command` is set; then the action looks for one release APK under `**/build/outputs/apk/`. |
| `build-command` | | Bash command that builds the APK, run in `working-directory`. |
| `working-directory` | `.` | Directory for `build-command` and a relative `apk-path`. |
| `whats-new` | release body | "What's new" text. Defaults to the triggering release's notes (then its title). |
| `whats-new-max-length` | `4000` | Longer text is cut at a word break and ends in "…". Solana Mobile documents no limit and the portal's form enforces none; this keeps listings readable. |
| `api-key` | | Portal API key. Required unless `dry-run`. |
| `signer-keypair` | | Solana keypair JSON (or base64 of it), funded with ≥ 0.016 SOL. Required unless `dry-run`. |
| `keystore-base64` | | Base64 keystore. Set it with `keystore-password` and `key-alias` to have the action sign the APK. |
| `keystore-password` | | Keystore password. |
| `key-alias` | | Key alias. |
| `key-password` | keystore password | Key password. |
| `previous-version-code` | | Fail unless the APK's `versionCode` is greater than this. |
| `dry-run` | `false` | Check everything, submit nothing. |
| `comment-on-release` | `true` | Append the outcome to the release notes. Re-runs replace the earlier block. |
| `github-token` | `github.token` | Token used to edit the release. |
| `portal-url` | `https://publish.solanamobile.com` | Portal origin. |
| `rpc-url` | public mainnet RPC | RPC the CLI uses to check the signer's SOL balance before it starts. |
| `idempotency-key` | random per run | Sent to the portal so a retried submission isn't duplicated. |

## Outputs

| Output | Description |
| --- | --- |
| `release-id` | Portal release ID. |
| `portal-url` | `https://publish.solanamobile.com/dashboard/releases/<release-id>` (the dashboard on a dry run). |
| `release-mint-address` | Address of the release NFT. |
| `version-name` | `versionName` from the APK. |
| `version-code` | `versionCode` from the APK. |
| `package-name` | Package name from the APK. |
| `apk-path` | Absolute path of the APK that was submitted (the `-signed.apk` copy when the action signs). |

## Checks before submitting

- The APK exists and is signed (`apksigner verify`). The action prints the signing certificate's SHA-256 so you can compare it with your first release.
- `versionCode` is between 1 and 2,100,000,000, and above `previous-version-code` when you set it. The portal doesn't let API-key clients read the live version, so it can't be checked automatically; the portal rejects a version that hasn't gone up.
- A warning when the release tag (`v1.4.0`) doesn't match `versionName`.
- "What's new" is not empty.

## Secrets handling

- The API key, keypair, keystore and passwords are registered as masked secrets and never printed.
- The keystore and keypair are written with mode 600 into a private (700) directory under `$RUNNER_TEMP`. Each is deleted as soon as its step is done, and the directory is removed at the end even if a step fails.
- Passwords reach `apksigner` through environment variables (`--ks-pass env:…`), not the command line. The API key reaches the CLI through `DAPP_STORE_API_KEY`. The CLI runs with the action's `INPUT_*` variables removed, from the temp directory, so it doesn't read a `.env` file from your repository.

## How it works

The action is a JavaScript action (`node24`), bundled with esbuild into `dist/index.js`. The official CLI and its dependencies, at the exact versions in `package-lock.json`, are bundled into `dist/dapp-store-cli.js`. The action runs it as:

```
dapp-store --apk-file <apk> --whats-new <text> --keypair <file> --portal-url <url> --verbose
```

It reads the release ID and mint addresses from the CLI's output.

Why the CLI and not the library: portal publishing moved into `@solana-mobile/dapp-store-publishing-tools` in [PR #330](https://github.com/solana-mobile/dapp-publishing/pull/330), but that change isn't on npm yet. The latest published library (1.0.1) has no portal client, and the CLI package's `exports` point at a path that doesn't exist, so its internals can't be imported cleanly. The CLI's command line is the documented, stable interface. To move to a newer CLI, bump the pinned version, run `npm run build` and commit `dist/`.

## Development

```sh
npm ci
npm run lint   # eslint + tsc
npm test       # vitest
npm run build  # writes dist/; commit it
```

CI runs lint, tests and the build, fails if `dist/` isn't up to date, and does a dry run on the small Gradle app in `test-app/`: it builds the app on `ubuntu-24.04`, signs it with a throwaway keystore and checks the outputs.

## License

[MIT](LICENSE)

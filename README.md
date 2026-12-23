# Publish to Solana dApp Store

A GitHub Action that ships an Android app update to the [Solana dApp Store](https://docs.solanamobile.com/dapp-store) when you publish a GitHub release.

One step in your release workflow:

1. builds the APK (optional),
2. zipaligns and signs it with your keystore (optional, using `apksigner` from the runner's Android SDK),
3. reads `versionCode`, `versionName` and the package name from the APK and checks them,
4. submits it to the dApp Store publisher portal, with the release notes as "What's new",
5. adds the result to the GitHub release notes and the job summary.

**Docs and step-by-step setup: https://dovidmoishe.github.io/dapp-store-publish/**

To add it to your app's repository, run this at its root. It detects your framework and package manager, and writes one of the [workflows](#workflows) below, with every action pinned to a commit:

```sh
npx dapp-store-publish init
```

It drives Solana Mobile's official [`dapp-store` CLI](https://github.com/solana-mobile/dapp-publishing) (`@solana-mobile/dapp-store-cli`, pinned to 1.0.1 and bundled into `dist/`, so nothing is installed at run time).

```yaml
- uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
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

### 2. Create a `dapp-store` environment with the secrets

Open **Settings → Environments → New environment**, name it `dapp-store`, and add the secrets there, not as repository secrets. Then only jobs that declare `environment: dapp-store` can read them, and you can control who can use them:

- **Required reviewers:** someone has to approve each publish before the job gets the secrets.
- **Deployment branches and tags:** allow only your release tags (for example `v*`). Then a tag pushed on some unreviewed commit can't reach the secrets.

Also protect those tags with a tag ruleset (**Settings → Rules → Rulesets**), so they can't be moved or deleted once a release ships.

| Secret | What it is |
| --- | --- |
| `DAPP_STORE_API_KEY` | Portal API key from [Settings → API keys](https://publish.solanamobile.com/dashboard/settings/api-keys). Anyone holding it can submit updates to your app, so treat it like a signing key. |
| `DAPP_STORE_SIGNER_KEYPAIR` | A Solana keypair: the contents of a Solana CLI `id.json` (a JSON array of 64 numbers), or that file base64-encoded. The CLI uses it to sign the release NFT transaction, and requires it to hold **at least 0.016 SOL on mainnet** (each release costs about 0.015 SOL in rent and fees). Solana Mobile's docs only call it "a signer keypair"; the publisher wallet connected in the portal is the safe choice. |
| `ANDROID_KEYSTORE_BASE64` | Your release keystore, base64-encoded: `base64 -w0 release.jks` (macOS: `base64 -i release.jks`). Only if the action signs the APK. |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password. |
| `ANDROID_KEY_ALIAS` | Key alias in the keystore. |
| `ANDROID_KEY_PASSWORD` | Key password. Leave it out if it equals the keystore password. |

The signer keypair is a hot wallet in CI. Keep only a few releases' worth of SOL in it. The CLI checks each transaction the portal asks it to sign, which blocks plain transfers, but it doesn't cap the priority fee. So a compromised portal or CLI could still spend the balance on fees.

### 3. Let the workflow edit the release

To write the result back to the release, the publish job needs `permissions: contents: write`. Without it the submission still happens; the action only warns.

## Workflows

Each workflow runs when a GitHub release is published. The release notes become "What's new" unless you set `whats-new`.

**Build and publish in separate jobs.** A build runs a lot of third-party code: Gradle plugins, npm packages, and scripts they start. If that code runs in the job that holds your secrets, it can read them. Removing the secrets from its environment doesn't stop that, because it runs as the same user. So build in a job with no secrets, pass the APK along as an artifact, and publish in a job where only this action and the Android SDK's signing tools run. The examples below do this.

The `build-command` input builds and publishes in one step, for apps whose whole build you trust. In that setup the build runs alongside your API key, signer keypair and keystore.

### Native Android (Gradle)

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions: {}

jobs:
  build:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - run: ./gradlew assembleRelease
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: apk
          path: app/build/outputs/apk/release/*.apk
          if-no-files-found: error

  publish:
    needs: build
    runs-on: ubuntu-24.04
    environment: dapp-store
    permissions:
      contents: write # to add the result to the release notes
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: apk
          path: apk
      - uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
        with:
          apk-path: apk/app-release-unsigned.apk
          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}
          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

GitHub's `ubuntu-24.04` image has the Android SDK (with `ANDROID_HOME` set) and Java 17. If your build needs another JDK, add `actions/setup-java` to the build job. Gradle names the APK `app-release-unsigned.apk` when the release build has no signing config. If your Gradle build already signs it with your release key, use `apk/app-release.apk` and drop the four keystore inputs; the action still checks the signature. It refuses an APK signed with the Android debug key or built as debuggable.

### Expo

`npx expo prebuild` generates `android/`, then Gradle builds it. Expo's generated project signs release builds with the debug key, so the publish job signs again with your real keystore, which replaces the debug signature.

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions: {}

jobs:
  build:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    defaults:
      run:
        working-directory: apps/mobile # your Expo app
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: apps/mobile/package-lock.json
      - run: npm ci
      - run: npx expo prebuild --platform android --no-install
      - run: ./gradlew assembleRelease
        working-directory: apps/mobile/android
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: apk
          path: apps/mobile/android/app/build/outputs/apk/release/app-release.apk
          if-no-files-found: error

  publish:
    needs: build
    runs-on: ubuntu-24.04
    environment: dapp-store
    permissions:
      contents: write # to add the result to the release notes
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: apk
          path: apk
      - uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
        with:
          apk-path: apk/app-release.apk
          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}
          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

Set `android.versionCode` in `app.json`/`app.config.*` and bump it for every release, or the portal rejects the update. In a monorepo where the lockfile sits at the root, point `cache-dependency-path` there and adjust the install step to your package manager.

Building with EAS instead? See the next section.

### EAS Build

EAS builds and signs the APK with the credentials it already manages, so the publish job needs no keystore inputs. Setup:

1. Add an APK profile to `eas.json`, since the dApp Store takes APKs and production builds default to AABs:

   ```json
   { "build": { "dapp-store": { "extends": "production", "android": { "buildType": "apk" } } } }
   ```

   With `"appVersionSource": "remote"` and `"autoIncrement": true`, EAS raises `versionCode` on every build.
2. Create an [Expo access token](https://docs.expo.dev/accounts/programmatic-access/), ideally for a robot user. Store it as `EXPO_TOKEN` in a second environment, `eas`, that allows only your release tags. The token can start builds signed with your release key, and the job that uses it installs your npm packages, so keep it apart from the `dapp-store` secrets.

**Build on release:** publishing a release builds that commit on EAS and submits it.

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions: {}

jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 120 # includes time in the EAS queue
    environment: eas # holds EXPO_TOKEN, apart from your store secrets
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - name: Build on EAS
        env:
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
        run: npx --yes eas-cli@28.0.0 build --platform android --profile dapp-store --non-interactive --json > "$RUNNER_TEMP/builds.json"
      - name: Download the APK
        run: |
          url="$(jq -r '.[0].artifacts.buildUrl // empty' "$RUNNER_TEMP/builds.json")"
          if [[ "$url" != https://*.apk ]]; then
            echo '::error::The EAS build has no APK. Set "android": { "buildType": "apk" } in the dapp-store profile.'
            exit 1
          fi
          curl -fsSL --retry 3 -o "$RUNNER_TEMP/app.apk" "$url"
          jq -r '.[0] | "EAS build `\(.id)`: profile \(.buildProfile), version \(.appVersion) (\(.appBuildVersion)), commit `\(.gitCommitHash)`"' \
            "$RUNNER_TEMP/builds.json" >> "$GITHUB_STEP_SUMMARY"
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: apk
          path: ${{ runner.temp }}/app.apk
          if-no-files-found: error

  publish:
    needs: build
    runs-on: ubuntu-24.04
    environment: dapp-store
    permissions:
      contents: write # to add the result to the release notes
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: apk
          path: apk
      - uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
        with:
          apk-path: apk/app.apk
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

EAS queues builds, so the build job allows two hours.

**Publish a build you already tested:** build with `eas build -p android --profile dapp-store`, test it, then publish a GitHub release on the same commit. Replace the "Build on EAS" step with this one, which finds that exact build instead of making a new one:

```yaml
      - name: Find the EAS build of this commit
        env:
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
        run: |
          npx --yes eas-cli@28.0.0 build:list --platform android --status finished --build-profile dapp-store \
            --git-commit-hash "$GITHUB_SHA" --limit 1 --non-interactive --json > "$RUNNER_TEMP/builds.json"
          if [[ "$(jq length "$RUNNER_TEMP/builds.json")" == 0 ]]; then
            echo "::error::No finished dapp-store EAS build for commit $GITHUB_SHA. Build it first: eas build -p android --profile dapp-store"
            exit 1
          fi
```

Both record the EAS build ID, profile, version and commit in the job summary. EAS's keystore must be the key your first dApp Store release used. If it isn't, pass that release's keystore to the action and it re-signs.

To build on the runner with `eas build --local` instead, replace the "Build on EAS" step with the one below and drop "Download the APK". The build job then holds your signing key, because EAS downloads it there.

```yaml
      - run: npx --yes eas-cli@28.0.0 build --platform android --profile dapp-store --local --non-interactive --output "$RUNNER_TEMP/app.apk"
        env:
          EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
```

### Flutter

Flutter's default template signs release builds with the debug key, so the publish job signs with your release keystore.

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions: {}

jobs:
  build:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2.23.0
        with:
          channel: stable
      - run: flutter build apk --release
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: apk
          path: build/app/outputs/flutter-apk/app-release.apk
          if-no-files-found: error

  publish:
    needs: build
    runs-on: ubuntu-24.04
    environment: dapp-store
    permissions:
      contents: write # to add the result to the release notes
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: apk
          path: apk
      - uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
        with:
          apk-path: apk/app-release.apk
          keystore-base64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          keystore-password: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          key-alias: ${{ secrets.ANDROID_KEY_ALIAS }}
          key-password: ${{ secrets.ANDROID_KEY_PASSWORD }}
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

The version comes from `version: 1.2.3+4` in `pubspec.yaml`: `1.2.3` is the versionName and `4` the versionCode, so bump the number after `+` for every release. Build one universal APK; `--split-per-abi` makes several, and the dApp Store takes one per release.

### Prebuilt APK attached to the release

Build however you like, attach the signed APK to the GitHub release, and publish the release:

```yaml
name: Publish to dApp Store

on:
  release:
    types: [published]

permissions: {}

jobs:
  publish:
    runs-on: ubuntu-24.04
    environment: dapp-store
    permissions:
      contents: write # to add the result to the release notes
    steps:
      - name: Download the APK from the release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ github.event.release.tag_name }}
        run: gh release download "$TAG" --repo "$GITHUB_REPOSITORY" --pattern '*.apk' --output app.apk

      - uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
        with:
          apk-path: app.apk
          api-key: ${{ secrets.DAPP_STORE_API_KEY }}
          signer-keypair: ${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}
```

`--pattern '*.apk'` must match exactly one asset; use a narrower pattern if the release has several.

### Try it first

Add `dry-run: true` to any of these. The action signs, reads the version, checks the keypair if you pass one, and prints the "What's new" text. It does not submit and does not edit the release. Dry runs need neither the API key nor the signer keypair.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `apk-path` | | APK to submit, relative to `working-directory`. Required unless `build-command` is set; then the action looks for one release APK under `**/build/outputs/apk/**/release/` or Flutter's `build/app/outputs/flutter-apk/`. |
| `build-command` | | Bash command that builds the APK, run in `working-directory`. It runs in the same job as your secrets; see [Workflows](#workflows). |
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
| `comment-on-release` | `true` | Append the outcome to the release notes. Re-runs replace the earlier block, except that a failed re-run never hides an earlier successful submission of the same versionCode. |
| `github-token` | `github.token` | Token used to edit the release. |
| `portal-url` | `https://publish.solanamobile.com` | Portal origin. |
| `rpc-url` | public mainnet RPC | RPC the CLI uses to check the signer's SOL balance before it starts. |
| `idempotency-key` | random per run | Sent to the portal so a retried submission isn't duplicated. |

## Outputs

| Output | Description |
| --- | --- |
| `release-id` | Portal release ID. Also set when a submission fails after the portal created the release, so you can find it or resume it. |
| `portal-url` | `https://publish.solanamobile.com/dashboard/releases/<release-id>` (the dashboard on a dry run). |
| `release-mint-address` | Address of the release NFT. |
| `version-name` | `versionName` from the APK. |
| `version-code` | `versionCode` from the APK. |
| `package-name` | Package name from the APK. |
| `apk-path` | Absolute path of the APK that was submitted (the `-signed.apk` copy when the action signs). |

## Checks before submitting

- The APK exists and is signed (`apksigner verify`), and not with the Android debug key. The action prints the signing certificate's SHA-256 so you can compare it with your first release.
- The APK is not a debuggable build.
- `versionCode` is between 1 and 2,100,000,000, and above `previous-version-code` when you set it. The portal doesn't let API-key clients read the live version, so it can't be checked automatically; the portal rejects a version that hasn't gone up.
- A warning when the release tag (`v1.4.0`) doesn't match `versionName`.
- "What's new" is not empty.
- The signer keypair is a valid keypair (its public half matches its secret half), on dry runs too.

## Secrets handling

- The API key, keypair, keystore, passwords and `rpc-url` are registered as masked secrets and never printed. Error text written to the release notes and job summary has them replaced with `***`, since GitHub masks only the log.
- The keystore and keypair are written with mode 600 into a private (700) directory under `$RUNNER_TEMP`. Each is deleted as soon as its step is done, and the directory is removed at the end even if a step fails.
- Passwords reach `apksigner` through environment variables (`--ks-pass env:…`), not the command line. The API key reaches the CLI through `DAPP_STORE_API_KEY`.
- Programs the action starts (the build command, the SDK tools, the CLI) get an environment without the action's inputs and without the runner's Actions and OIDC tokens. This stops accidental leaks only. It doesn't sandbox code running as the same user; that is why the build belongs in its own job.
- The CLI runs from the temp directory, so it doesn't read a `.env` file from your repository. While it runs, GitHub workflow commands are turned off, so text from the portal can't act as one.
- Identifiers from the CLI's output are checked against a strict format before they go into outputs or the release notes.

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

CI runs lint, tests and the build, fails if `dist/` isn't up to date, and smoke-tests the bundled CLI. It also does a dry run on the small Gradle app in `test-app/`: it builds the app on `ubuntu-24.04`, signs it with a throwaway keystore, and checks the outputs. It then checks that a stale versionCode, missing credentials and a debug-signed APK are each refused.

Report security problems privately; see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

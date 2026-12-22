# dapp-store-publish

Sets up [`dovidmoishe/dapp-store-publish`](https://github.com/dovidmoishe/dapp-store-publish) in your app's repository: a GitHub Actions workflow that ships each release of your Android app to the Solana dApp Store.

```sh
npx dapp-store-publish init
```

Run it at the root of your repository. It:

1. detects your app: Expo (with or without EAS), native Android, Flutter, or a prebuilt APK,
2. writes `.github/workflows/publish-dapp-store.yml`, with the action and every other action pinned to a commit SHA,
3. adds an APK build profile to `eas.json` if you build with EAS,
4. lists the GitHub environments and secrets to add.

The workflow starts as a dry run, so your first test release submits nothing.

| Option | |
| --- | --- |
| `--template <name>` | `eas`, `eas-tested`, `expo`, `native`, `flutter` or `apk`. Detected if left out. |
| `--app-dir <dir>` | Expo app directory, relative to the repository root. |
| `--ref <ref>` | Action version to pin: a tag such as `v1.0.0`, or a full commit SHA. Defaults to the latest v1 release. |
| `--force` | Overwrite an existing workflow file. |
| `-y`, `--yes` | Use the detected answers without asking. |

It has no dependencies, and needs Node 20 or later and `git`.

Docs: https://dovidmoishe.github.io/dapp-store-publish/

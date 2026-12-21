import Link from 'next/link';
import { ArrowRight, BadgeCheck, GitBranch, KeyRound, ShieldCheck } from 'lucide-react';
import { repoUrl } from '@/lib/shared';

const snippet = `- uses: dovidmoishe/dapp-store-publish@<commit-sha>
  with:
    apk-path: apk/app-release.apk
    api-key: \${{ secrets.DAPP_STORE_API_KEY }}
    signer-keypair: \${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}`;

const steps = [
  { title: 'Publish a GitHub release', body: 'Tag it and write what changed, as you already do.' },
  { title: 'Build without secrets', body: 'Gradle, Expo or Flutter builds the APK in its own job.' },
  { title: 'Sign, check, submit', body: 'The action signs the APK, checks it and sends it for review.' },
  { title: '✅ on your release', body: 'The result and a portal link are added to the release notes.' },
];

const features = [
  {
    icon: GitBranch,
    title: 'Native, Expo, Flutter',
    body: 'Copy-paste workflows for each, or hand it an APK you already built.',
  },
  {
    icon: BadgeCheck,
    title: 'Checks before it submits',
    body: 'Refuses debug-signed or debuggable APKs and version numbers that went backwards.',
  },
  {
    icon: KeyRound,
    title: 'Secrets stay secret',
    body: 'Masked in logs, kept out of your build, deleted from the runner when it ends.',
  },
  {
    icon: ShieldCheck,
    title: 'Official CLI inside',
    body: "Runs Solana Mobile's dapp-store CLI, pinned and bundled. Nothing is installed at run time.",
  },
];

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-5xl px-6 pt-20 pb-16 md:pt-28">
        <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-fd-border px-3 py-1 text-xs font-medium text-fd-muted-foreground">
          GitHub Action · Solana dApp Store
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-fd-foreground md:text-6xl">
          Ship to the Solana dApp Store from a GitHub release.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-fd-muted-foreground">
          Publish a release on GitHub and your Android update is signed, checked and submitted for review. No more
          uploading APKs by hand.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link
            href="/docs/setup"
            className="inline-flex items-center gap-2 rounded-lg bg-fd-primary px-5 py-2.5 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
          >
            Set it up <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/docs"
            className="inline-flex items-center rounded-lg border border-fd-border px-5 py-2.5 text-sm font-medium text-fd-foreground transition-colors hover:bg-fd-accent"
          >
            Read the docs
          </Link>
          <a
            href={repoUrl}
            className="inline-flex items-center rounded-lg px-5 py-2.5 text-sm font-medium text-fd-muted-foreground transition-colors hover:text-fd-foreground"
          >
            GitHub
          </a>
        </div>

        <div className="mt-14 overflow-hidden rounded-xl border border-fd-border bg-fd-card shadow-sm">
          <div className="flex items-center gap-1.5 border-b border-fd-border px-4 py-3">
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="ml-3 font-mono text-xs text-fd-muted-foreground">.github/workflows/publish.yml</span>
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-6 text-fd-foreground">
            <code>{snippet}</code>
          </pre>
        </div>
      </section>

      <section className="border-y border-fd-border bg-fd-secondary/40">
        <div className="mx-auto w-full max-w-5xl px-6 py-16">
          <h2 className="text-sm font-medium text-fd-muted-foreground">How it works</h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-4">
            {steps.map((step, i) => (
              <li key={step.title}>
                <span className="flex size-7 items-center justify-center rounded-full border border-fd-border bg-fd-background text-xs font-semibold text-fd-foreground">
                  {i + 1}
                </span>
                <p className="mt-4 font-medium text-fd-foreground">{step.title}</p>
                <p className="mt-1 text-sm text-fd-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-6 py-16">
        <div className="grid gap-px overflow-hidden rounded-xl border border-fd-border bg-fd-border sm:grid-cols-2">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-fd-background p-6">
              <Icon className="size-5 text-fd-primary" />
              <p className="mt-4 font-medium text-fd-foreground">{title}</p>
              <p className="mt-1 text-sm text-fd-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-auto border-t border-fd-border">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap justify-between gap-4 px-6 py-8 text-sm text-fd-muted-foreground">
          <span>MIT licensed. Not affiliated with Solana Mobile.</span>
          <a href={repoUrl} className="hover:text-fd-foreground">
            github.com/dovidmoishe/dapp-store-publish
          </a>
        </div>
      </footer>
    </main>
  );
}

import Link from 'next/link';
import { ServerCodeBlock } from 'fumadocs-ui/components/codeblock.rsc';
import { ArrowRight, BookOpen, FileCode2, GitPullRequestArrow, ShieldCheck, Tag } from 'lucide-react';
import { repoUrl } from '@/lib/shared';

const snippet = `- uses: dovidmoishe/dapp-store-publish@a2e7391f387cb761afa66d2539858704ebca4bfd # v1.0.1
  with:
    apk-path: apk/app-release.apk
    api-key: \${{ secrets.DAPP_STORE_API_KEY }}
    signer-keypair: \${{ secrets.DAPP_STORE_SIGNER_KEYPAIR }}`;

const guides = [
  { icon: Tag, title: 'Release notes', path: 'releasing', body: 'Use your GitHub release body as the store update text or supply your own.' },
  { icon: ShieldCheck, title: 'Signing and security', path: 'security', body: 'Keep signing keys out of the build job and limit access to release secrets.' },
  { icon: GitPullRequestArrow, title: 'Inputs and outputs', path: 'reference', body: 'Test with a dry run, configure version checks and use the release ID.' },
];

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 text-[#19172b] sm:px-10">
      <section className="flex flex-col items-center py-16 text-center md:py-24 lg:py-28">
        <h1 className="max-w-[15em] text-[clamp(2.4rem,6.1vw,4.5rem)] leading-[1.04] font-semibold tracking-[-0.045em] text-balance">
          Ship to the Solana dApp&nbsp;Store from GitHub Releases
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-balance text-slate-600">
          Publish a GitHub release to sign, check and submit your Android update for review with your release notes.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3 text-sm font-medium">
          <Link href="/docs/setup" className="flex items-center gap-2 rounded-lg bg-fd-primary px-5 py-3 text-white shadow-sm transition-colors hover:bg-violet-800">
            Get started <ArrowRight size={16} />
          </Link>
          <Link href="/docs" className="flex items-center gap-2 rounded-lg border border-fd-border px-4 py-3 transition-colors hover:bg-fd-accent">
            <BookOpen size={16} /> Read the docs
          </Link>
        </div>
      </section>

      <section className="grid items-center gap-8 border-y border-fd-border py-14 lg:grid-cols-[.85fr_1.6fr] lg:gap-14 lg:py-20">
        <div>
          <h2 className="text-3xl font-semibold tracking-[-.04em]">Add a publish step</h2>
          <p className="mt-4 leading-7 text-slate-600">
            Already have a signed APK? Add this step to your release workflow. It pins the action to the v1.0.1 commit, so the code you run can&apos;t change under you. For Gradle, Expo, EAS or Flutter, start with a complete workflow.
          </p>
          <Link href="/docs/workflows" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-fd-primary hover:underline">
            Browse workflows <ArrowRight size={16} />
          </Link>
        </div>
        <div className="min-w-0">
          <ServerCodeBlock lang="yaml" code={snippet} codeblock={{
            title: '.github/workflows/publish.yml',
            icon: <FileCode2 size={16} className="text-fd-primary" />,
            className: 'bg-white shadow-[0_8px_32px_-14px_#33206530] [&_pre]:leading-7',
          }} />
        </div>
      </section>

      <nav aria-label="Guides" className="grid gap-9 py-14 md:grid-cols-3 md:gap-12">
        {guides.map(({ icon: Icon, title, body, path }) => (
          <Link key={path} href={`/docs/${path}`} className="group">
            <Icon className="mb-4 size-5 text-fd-primary" />
            <span className="flex items-center gap-2 font-semibold group-hover:text-fd-primary">{title} <ArrowRight size={15} /></span>
            <p className="mt-2 text-sm leading-6 text-slate-600">{body}</p>
          </Link>
        ))}
      </nav>
      <footer className="flex flex-wrap justify-between gap-4 border-t border-fd-border py-8 text-sm text-slate-600">
        <span>MIT licensed. Not affiliated with Solana Mobile.</span>
        <a href={repoUrl} className="hover:text-fd-primary">View on GitHub</a>
      </footer>
    </main>
  );
}

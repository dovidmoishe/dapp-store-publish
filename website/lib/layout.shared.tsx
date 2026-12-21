import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { appName, repoUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2 font-semibold">
          <span className="inline-block size-5 rounded-md bg-gradient-to-br from-violet-500 to-fuchsia-500" aria-hidden />
          {appName}
        </span>
      ),
    },
    githubUrl: repoUrl,
    themeSwitch: { enabled: false },
  };
}

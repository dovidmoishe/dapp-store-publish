import { Upload } from "lucide-react";
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { appName, repoUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2 font-semibold">
          <Upload aria-hidden className="size-7 rounded-lg bg-fd-primary p-1.5 text-white" strokeWidth={2.5} />
          {appName}
        </span>
      ),
    },
    githubUrl: repoUrl,
    themeSwitch: { enabled: false },
  };
}

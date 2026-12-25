import Image from "next/image";
import solanaMobile from "./solana-mobile-black.svg";
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { repoUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-xs font-medium text-fd-muted-foreground">Built for</span>
          <Image src={solanaMobile} alt="Solana Mobile" width={156} height={26} className="-mx-1 h-6.5 w-39 max-w-none" />
        </span>
      ),
    },
    githubUrl: repoUrl,
    themeSwitch: { enabled: false },
  };
}

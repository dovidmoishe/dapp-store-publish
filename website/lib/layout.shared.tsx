import Image from "next/image";
import logo from "@/app/icon.png";
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { appName, repoUrl } from './shared';

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: (
        <span className="flex items-center gap-2 font-semibold">
          <Image src={logo} alt="" width={32} height={32} className="rounded-lg" />
          {appName}
        </span>
      ),
    },
    githubUrl: repoUrl,
    themeSwitch: { enabled: false },
  };
}

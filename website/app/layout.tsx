import type { Metadata } from 'next';
import { Instrument_Sans } from 'next/font/google';
import { Provider } from '@/components/provider';
import './global.css';

const instrumentSans = Instrument_Sans({
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: {
    template: '%s · dapp-store-publish',
    default: 'dapp-store-publish: ship to the Solana dApp Store from GitHub',
  },
  description:
    'A GitHub Action that submits your Android app update to the Solana dApp Store when you publish a GitHub release.',
};

export default function Layout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${instrumentSans.className} light`} style={{ colorScheme: 'light' }} suppressHydrationWarning>
      <body className="flex flex-col min-h-screen">
        <Provider>{children}</Provider>
      </body>
    </html>
  );
}

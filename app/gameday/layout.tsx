import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { GameDay } from '@/components/gd/GD';
import { NowProvider } from '@/lib/gd/client';
import { AgentToast } from '@/components/gd/Agent';
import { FollowToast } from '@/components/gd/People';
import { AgentProvider } from '@/lib/gd/agentClient';
import { AlertToast, Footer, Header, LimitsSheet, TabBar } from '@/components/gd/Chrome';
import { DemoBanner } from '@/components/gd/Demo';
import { ProfileHost } from '@/components/gd/Crowd';
import { SearchHost } from '@/components/gd/Search';
import { ViewNavHost } from '@/components/gd/ViewNav';
import '@/components/sol/sol.css';
import '@/components/gd/gd.css';

const title = 'Sesame · bet on live sports';
export const viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F5F3EF' }, { media: '(prefers-color-scheme: dark)', color: '#000000' }],
};
const description = 'Live games, real odds. Sign in with email, Google or Apple.';

export const metadata: Metadata = {
  title, description,
  openGraph: { title, description, siteName: 'Sesame', type: 'website' },
  twitter: { card: 'summary_large_image', title, description },
  appleWebApp: { title: 'Sesame' },
};

export default function GameDayLayout({ children }: { children: ReactNode }) {
  return (
    <div className="gd">
      {/* The server's clock at render time, so the first browser render matches the HTML. */}
      {/* eslint-disable-next-line react-hooks/purity */}
      <NowProvider now={Date.now()}>
      <Suspense fallback={null}>
        <GameDay>
          <AgentProvider>
          <Header />
          <DemoBanner />
          {children}
          <Footer />
          <TabBar />
          <LimitsSheet />
          <AlertToast />
          <ProfileHost />
          <SearchHost />
          <ViewNavHost />
          <AgentToast />
          <FollowToast />
          </AgentProvider>
        </GameDay>
      </Suspense>
      </NowProvider>
    </div>
  );
}

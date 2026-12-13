import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { SolanaWalletProvider } from "@/components/sol/Wallet";
import { PrivyRoot } from "@/components/sol/Privy";
import { ToastProvider } from "@/components/Toast";
import { Analytics } from "@vercel/analytics/next";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import ThemeSync from "@/components/ThemeSync";

// Funnel Display for headlines and numbers, Funnel Sans for everything you read. Chosen 2026-11-09
// over Sora + Inter: Sora's heavy weights are wide and round, so big words and figures looked chunky.
//
// The font files are in the repo (app/fonts, the latin variable file of each family from Google
// Fonts). Google now answers next/font/google's build-time request with a URL format Turbopack
// cannot read, which failed every build; local files also mean a build never waits on Google.
const displayFace = localFont({ src: './fonts/funnel-display-latin.woff2', variable: '--font-display-face', weight: '300 800', display: 'swap', preload: false });
const bodyFace = localFont({ src: './fonts/funnel-sans-latin.woff2', variable: '--font-body-face', weight: '300 800', display: 'swap', preload: false });
// Geist for the game day screens (components/gd), chosen 2026-12-10 after the launch film used it.
// The variable file is in the repo, like the others. SIL Open Font License.
const geistFace = localFont({ src: './fonts/geist-variable.woff2', variable: '--font-geist', weight: '100 900', display: 'swap' });
const jetbrainsMono = localFont({ src: './fonts/jetbrains-mono-latin.woff2', variable: '--font-jetbrains', weight: '100 800', display: 'swap', preload: false });
const notoSerifJP = localFont({ src: './fonts/noto-serif-jp-latin.woff2', variable: '--font-noto-serif-jp', weight: '200 900', display: 'swap', preload: false });

export const metadata: Metadata = {
  metadataBase: new URL('https://mysesame.app'),
  title: 'Sesame · bet on live sports',
  description: 'Live games, real odds. Sign in with email, Google or Apple.',
  openGraph: {
    title: 'Sesame · bet on live sports',
    description: 'Live games, real odds. Sign in with email, Google or Apple.',
    siteName: 'Sesame',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sesame · bet on live sports',
    description: 'Live games, real odds. Sign in with email, Google or Apple.',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Sesame',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${displayFace.variable} ${bodyFace.variable} ${geistFace.variable} ${jetbrainsMono.variable} ${notoSerifJP.variable} antialiased cursor-custom`}
        suppressHydrationWarning
      >
        {/* Paint the resolved theme on the FIRST frame (no flash of dark). Runs
            synchronously before the app renders; mirrors lib/theme resolveTheme. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeSync />
        <PrivyRoot>
          <SolanaWalletProvider>
            <ToastProvider>
              {children}
            </ToastProvider>
          </SolanaWalletProvider>
        </PrivyRoot>
        <Analytics />
      </body>
    </html>
  );
}

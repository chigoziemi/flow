import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import { PwaProvider } from "@/components/pwa";
import { APPEARANCE_SCRIPT, BAR } from "@/lib/appearance";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: { default: "Flow", template: "%s · Flow" },
  description: "Regwell Flow: plan, track and run your team's work.",
  applicationName: "Flow",
  appleWebApp: { capable: true, title: "Flow", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch, Dynamic Island and home bar; the shell pads itself with the safe-area insets.
  viewportFit: "cover",
  // On Android the keyboard shrinks the page instead of covering the bottom of it.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The appearance script below sets data-theme/data-accent before React hydrates.
      suppressHydrationWarning
      className={`${plexSans.variable} ${newsreader.variable} ${plexMono.variable}`}>
      <head>
        {/* The phone's status bar and browser chrome match the top bar (black, or cream in dark
            mode). Rendered here rather than through `viewport` so React sets them once and the
            appearance script can retarget them for Light or Dark without being undone. */}
        <meta name="theme-color" id="flow-tc-light" media="(prefers-color-scheme: light)" content={BAR.light} suppressHydrationWarning />
        <meta name="theme-color" id="flow-tc-dark" media="(prefers-color-scheme: dark)" content={BAR.dark} suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body>
        <PwaProvider>{children}</PwaProvider>
      </body>
    </html>
  );
}

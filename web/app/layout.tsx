import type { Metadata } from "next";
import { Bricolage_Grotesque, IBM_Plex_Mono, Inter } from "next/font/google";
import Header from "@/components/Header";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", weight: ["500", "700"] });
const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--font-mono", weight: "500" });

export const metadata: Metadata = {
  title: "Astera Studio",
  description: "Ad review and eval results for Astera Studio's claim-safe ad gate.",
  robots: { index: false },
};

// Applies the saved theme before first paint. localStorage can be blocked, so failure is ignored here only.
const THEME_INIT = `try{var t=localStorage.getItem('astera-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <div className="wrap">
          <Header />
          <main id="main">{children}</main>
          <footer className="foot">
            <p style={{ margin: 0 }}>Fictional brand and demo rules. Not legal or medical advice.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}

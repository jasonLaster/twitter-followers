import type { Metadata } from "next";
import { Arimo } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import "./directory.css";

const arimo = Arimo({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-arimo" });

export const metadata: Metadata = {
  title: "Jason's followers",
  description: "The accounts Jason follows on X, with sourced profiles for oncology and biotech experts.",
  robots: { index: false, follow: false },
};

// Set the theme before paint: saved choice, else the system setting.
const themeScript = `try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={arimo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ClerkProvider>{children}</ClerkProvider>
      </body>
    </html>
  );
}

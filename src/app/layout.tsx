import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";
import { AnimatedToastHost } from "@/components/toast/animated-toast-host";
import { THEME_SCRIPT } from "@/lib/theme-script";

// Theme parity with the MIRDC event system: Manrope carries the whole UI
// voice (geometric grotesque, 400–700 — bold section headings like MERMS).
const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

// Replica voice (user directive 2026-11-30): the reference screening mock is
// drawn in Inter (the neutral UI grotesque) — loaded alongside Manrope and
// consumed ONLY by the screening workspace via the .font-inter utility, so
// that page reads exactly like the mock while the rest of the system keeps
// the Manrope voice.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Recruitment Management Information System (RMIS)",
  description:
    "Recruitment Management Information System of the Metals Industry Research and Development Center (DOST-MIRDC). Browse positions, apply online, and track your application.",
  icons: { icon: "/MIRDC-mark.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${manrope.variable} ${inter.variable} antialiased bg-background text-foreground`}>
        {/* Pre-paint theme: applies the saved .dark class BEFORE the first
            frame so a dark choice never flashes light on reload (Task 35). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
        <AnimatedToastHost />
      </body>
    </html>
  );
}

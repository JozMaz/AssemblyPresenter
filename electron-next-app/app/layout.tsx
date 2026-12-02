import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { THEME_INIT_SCRIPT } from "./lib/theme";
import { I18nProvider } from "./lib/i18n/context";

export const metadata: Metadata = {
  title: "Assembly Presenter",
  description: "Presentation app for songs, Bible and sermons",
};

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const myriadPro = localFont({
  src: [
    {
      path: "../public/fonts/MyriadPro/MyriadProRegular/MyriadProRegular.woff",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/MyriadPro/MyriadProItalic/MyriadProItalic.woff",
      weight: "400",
      style: "italic",
    },
    {
      path: "../public/fonts/MyriadPro/MyriadProSemiBold/MyriadProSemiBold.woff",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-myriad-pro",
  display: "swap",
});

const myriadProText = localFont({
  src: [
    {
      path: "../public/fonts/MyriadPro/MyriadProSemiBold/MyriadProSemiBold.woff",
      weight: "400",
      style: "normal",
    },
    {
      path: "../public/fonts/MyriadPro/MyriadProBold/MyriadProBold.woff",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-myriad-text",
  display: "swap",
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${geistMono.variable} ${myriadPro.variable} ${myriadProText.variable} antialiased`}
      >
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}

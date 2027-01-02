import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import "../components/auth-page.css";
import "../components/public/info-pages.css";
import "./admin.css";
import Sidebar from "@/components/Sidebar";
import SearchContainer from "@/components/SearchContainer";
import PathSyncListener from "@/components/PathSyncListener";
import PageWrapper from "@/components/layouts/home/PageWrapper";
import PublicSiteShell from "@/components/public/PublicSiteShell";
import AdminShell from "@/components/admin/AdminShell";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.mugisub.com"),
  title: {
    default: "MugiSub — Discover and Download Subtitles",
    template: "%s | MugiSub",
  },
  description:
    "MugiSub helps you discover anime titles and download subtitles for the stories you love.",
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "512x512" }],
    apple: [{ url: "/favicon.png", type: "image/png", sizes: "512x512" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased font-sans"
    >
      <body className="min-h-screen w-full m-0 p-0 bg-[#b1b3b5] overflow-x-hidden select-none">
        <PathSyncListener />
        <AdminShell>{children}</AdminShell>
        <Suspense fallback={children}><PublicSiteShell legacy={ <>
        <header>
          <SearchContainer />
        </header>
        <main className="flex">
          <aside>
            <Sidebar />
          </aside>
          <section className="w-full min-w-0 pt-2 overflow-x-hidden">
            <PageWrapper>
              {children}
            </PageWrapper>
          </section>
        </main>
        </> }>{children}</PublicSiteShell></Suspense>
      </body>
    </html>
  );
}

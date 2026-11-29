/**
 * The website's own navbar and footer around a page that is not the home page (used by the app sign-in pages).
 * `id="top"` is what the footer's "Back to top" link scrolls to.
 */
import type { ReactNode } from "react";
import Navbar from "./Navbar";
import Footer from "./Footer";
import { cn } from "@/lib/utils";

export default function SiteFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div id="top" className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <Navbar page />
      <main className={cn("flex flex-1 items-center justify-center px-4 pb-12 pt-24 sm:pb-16 sm:pt-28", className)}>
        {children}
      </main>
      <Footer />
    </div>
  );
}

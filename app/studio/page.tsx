import type { Metadata } from "next";
import Link from "next/link";

import { GitHubLink } from "@/components/github-link";
import { Studio } from "@/components/studio/studio";
import { Button } from "@/components/ui/button";
import { gradientToCss, getGradient } from "@/lib/gradients";

export const metadata: Metadata = {
  title: "clyp studio - dither, halftone, ASCII and knit effects",
  description:
    "Drop in an image or a video, pick an effect, tune it live, and export a PNG or an MP4. Runs in the browser.",
  alternates: { canonical: "/studio" },
};

export default function StudioPage() {
  return (
    /* The same shell as the editor: the viewport is filled and never scrolls,
       and each panel owns its scroll. Below lg the panels stack. */
    <div className="flex min-h-svh flex-col gap-3 p-3 lg:h-svh lg:overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-4 px-4 sm:px-5">
        <Link
          href="/"
          className="flex items-center gap-2 transition-opacity duration-150 hover:opacity-70"
        >
          <span
            aria-hidden="true"
            className="size-5 shrink-0 rounded-md ring-1 ring-black/10 ring-inset"
            style={{ backgroundImage: gradientToCss(getGradient("last-light")) }}
          />
          <span className="text-sm font-medium tracking-tight">clyp</span>
          <span className="text-sm text-muted-foreground">studio</span>
        </Link>

        <div className="flex items-center gap-1">
          <Button variant="ghost" asChild>
            {/* Shortened on a phone, where the full name and the GitHub
                mark ran the header past a 320px screen. */}
            <Link href="/">
              <span className="sm:hidden">Editor</span>
              <span className="hidden sm:inline">Screenshot editor</span>
            </Link>
          </Button>
          <GitHubLink />
        </div>
      </header>

      <Studio />
    </div>
  );
}

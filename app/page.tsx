import Link from "next/link";

import { Clyp } from "@/components/clyp";
import { GitHubLink } from "@/components/github-link";
import { Button } from "@/components/ui/button";
import { gradientToCss, getGradient } from "@/lib/gradients";

export default function Home() {
  return (
    /* The app fills the viewport and never scrolls as a page. Each of the two
       panels below owns its own scroll region. Below lg the panels stack and
       the page scrolls normally. */
    <div className="flex min-h-svh flex-col gap-3 p-3 lg:h-svh lg:overflow-hidden">
      {/* Padding tracks the panel toolbars below, so the wordmark and the panel
          headings share a left edge. The remaining 1px is the panel border. */}
      <header className="flex shrink-0 items-center justify-between gap-4 px-4 sm:px-5">
        <div className="flex items-center">
          <Link
            href="/"
            className="flex items-center gap-2 transition-opacity duration-150 hover:opacity-70"
          >
            <span
              aria-hidden="true"
              className="size-5 shrink-0 rounded-md ring-1 ring-black/10 ring-inset"
              style={{
                backgroundImage: gradientToCss(getGradient("last-light")),
              }}
            />
            <span className="text-sm font-medium tracking-tight">clyp</span>
          </Link>
        </div>

        <div className="flex items-center gap-1">
          <Button variant="ghost" asChild>
            <Link href="/studio">Studio</Link>
          </Button>
          <GitHubLink />
        </div>
      </header>

      <Clyp />
    </div>
  );
}

import { useQueryClient, type Query } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/** Asked for in the background: a page loses nothing without them. */
const UNSEEN = ["/api/scraping-jobs", "/api/contributions/entity"];

const isSeen = (query: Query) => query.isActive() && query.state.data === undefined && !UNSEEN.some((start) => String(query.queryKey[0]).startsWith(start));
/** After this long a reader may ask again, in milliseconds. */
const PATIENCE = 20_000;
const isWaiting = (query: Query) => isSeen(query) && query.state.fetchStatus === "fetching";

/** What there is no record of is not a failure, and the page says that itself. */
const isLost = (query: Query) => isSeen(query) && query.state.status === "error" && !/^404/.test(query.state.error?.message ?? "") && query.state.error?.name !== "NotFound";
/** Whether the page says already that something of it is missing, with a way to ask again, where a reader sees it. */
const isTold = () => [...document.querySelectorAll("button")].some((button) => button.textContent === "Try again" && button.checkVisibility() && !button.closest("[data-page-status]"));

/**
 * Says that a page is still loading, or that a part of it did not come. A page that is made from
 * several answers can do without one of them, but must not leave a reader to take the rest for all there is.
 */
export function PageStatus() {
  const client = useQueryClient();
  const [status, setStatus] = useState<"loading" | "slow" | "lost" | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    let waited = false;
    let since: number | undefined;
    const look = () => {
      timer = undefined;
      const queries = client.getQueryCache().getAll();
      const lost = queries.some(isLost);
      const untold = lost && !isTold();
      // The page may take longer than this to say it: this speaks only at the second look, and gives way later
      if (lost) timer = window.setTimeout(look, 750);
      const waiting = queries.some(isWaiting);
      since = waiting ? since ?? Date.now() : undefined;
      if (waiting) timer ??= window.setTimeout(look, 1000);
      const speak = untold && waited;
      waited = untold;
      setStatus(speak ? "lost" : waiting ? (Date.now() - since! > PATIENCE ? "slow" : "loading") : null);
    };
    // A moment later, when the page has drawn what it was told
    const soon = () => void (timer ??= window.setTimeout(look, 250));
    soon();
    const stop = client.getQueryCache().subscribe(soon);
    return () => { stop(); window.clearTimeout(timer); };
  }, [client]);

  if (status === "loading") return <div role="status" aria-label="Loading" data-page-status className="page-loading" />;
  if (!status) return null;
  const lost = status === "lost";
  const again = async () => {
    // One still under way would only be waited for again
    const asked = client.getQueryCache().getAll().filter(lost ? isLost : isWaiting);
    if (!lost) await client.cancelQueries({ predicate: (query) => asked.includes(query) });
    await client.refetchQueries({ predicate: (query) => asked.includes(query) });
  };
  return (
    <div role={lost ? "alert" : "status"} data-page-status className="fixed bottom-4 left-1/2 z-[2000] flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-warning/50 bg-card px-4 py-2 text-sm text-foreground shadow-lg print:hidden">
      <span>{lost ? "A part of this page could not be loaded." : "This is taking longer than it should."}</span>
      <button type="button" className="shrink-0 rounded-md border px-3 py-1.5 font-medium hover:bg-accent" onClick={again}>Try again</button>
    </div>
  );
}

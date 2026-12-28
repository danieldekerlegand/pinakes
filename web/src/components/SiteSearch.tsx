import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import GlobalSearchDialog from "@/components/global-search-dialog";
import { recordPath } from "@/lib/record";

const OPEN = "pinakes-open-search";

/** Open the search of the page from anywhere on it. */
export const openSearch = () => window.dispatchEvent(new Event(OPEN));

/** The atlas's own search, for the pages that stand outside it. Ctrl+K opens it too. */
export function SiteSearch() {
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();
  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== "k") return;
      event.preventDefault();
      setOpen((was) => !was);
    };
    window.addEventListener(OPEN, show);
    document.addEventListener("keydown", onKey);
    return () => { window.removeEventListener(OPEN, show); document.removeEventListener("keydown", onKey); };
  }, []);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label="Search" title="Search (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K" data-testid="input-search" className="h-9 min-w-9 justify-start gap-2 px-2.5 font-normal text-muted-foreground lg:w-56 lg:border lg:bg-background">
        <Search className="h-4 w-4" aria-hidden="true" /><span className="hidden lg:inline">Search</span>
      </Button>
      <GlobalSearchDialog open={open} onOpenChange={setOpen} onNavigate={(kind, id, name) => navigate(kind === "word" ? `/word-etymology?word=${encodeURIComponent(name)}` : recordPath(kind, id))} />
    </>
  );
}

import { Menu, Moon, Sun } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { SiteSearch } from "@/components/SiteSearch";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { cn } from "@/lib/utils";

const PLACES = [
  { href: "/", label: "Atlas" },
  { href: "/stories", label: "Stories" },
  { href: "/?view=tree", label: "Languages" },
  { href: "/?view=explorer", label: "Cultures" },
  { href: "/quiz", label: "Quiz" },
  { href: "/?panel=data-overview", label: "Data" },
];

/** Which of the site's places an address is in: those inside the atlas differ by what is asked of it. */
function placeOf(path: string, search: string): string | undefined {
  if (path !== "/") return PLACES.find(({ href }) => href !== "/" && (path === href || path.startsWith(`${href}/`)))?.label;
  const asked = new URLSearchParams(search);
  if (asked.get("panel")) return asked.get("panel") === "data-overview" ? "Data" : undefined;
  return { tree: "Languages", explorer: "Cultures", map: "Atlas" }[asked.get("view") ?? "map"];
}

/** The way to the site's main places. `open` is for the atlas, which turns to a place within it without starting over. */
export function SiteNav({ className, open }: { className?: string; open?: (asked: URLSearchParams) => void }) {
  const [path] = useLocation();
  const here = placeOf(path, useSearch());
  const go = (href: string) => (event: React.MouseEvent) => {
    if (!open || !(href === "/" || href.startsWith("/?")) || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    open(new URLSearchParams(href.slice(2)));
  };
  return (
    <nav aria-label="Site" className={cn("gap-1", className)}>
      {PLACES.map(({ href, label }) => (
        <Link key={label} href={href} onClick={go(href)} aria-current={here === label ? "page" : undefined} className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm hover:bg-accent", here === label ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</Link>
      ))}
    </nav>
  );
}

/** The top of every page but the atlas, which has the same bar with its tools beside it. */
export function SiteHeader() {
  const { darkMode, toggleDarkMode } = useDarkMode();
  return (
    <header className="border-b bg-card print:hidden">
      <a href="#page" className="skip-to-content">Skip to main content</a>
      <div className="mx-auto flex h-12 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="font-serif text-lg font-semibold">Pinakes</Link>
        <SiteNav className="hidden flex-1 sm:flex" />
        <div className="ml-auto flex items-center">
          <SiteSearch />
          <Button variant="ghost" size="sm" onClick={toggleDarkMode} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}>
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="sm:hidden" aria-label="Menu"><Menu className="h-5 w-5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {PLACES.map(({ href, label }) => <DropdownMenuItem key={label} asChild><Link href={href} className="py-2.5 text-base">{label}</Link></DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

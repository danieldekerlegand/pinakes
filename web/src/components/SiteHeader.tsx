import { Menu, Moon, Sun } from "lucide-react";
import { Link, useLocation } from "wouter";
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

/** The top of every page but the atlas, which has the same bar with its own menu. */
export function SiteHeader() {
  const [path] = useLocation();
  const { darkMode, toggleDarkMode } = useDarkMode();
  const here = (href: string) => (path === href || path.startsWith(`${href}/`) ? "page" : undefined);
  return (
    <header className="border-b bg-card print:hidden">
      <a href="#page" className="skip-to-content">Skip to main content</a>
      <div className="mx-auto flex h-12 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="font-serif text-lg font-semibold">Pinakes</Link>
        <nav aria-label="Site" className="hidden flex-1 gap-1 sm:flex">
          {PLACES.map(({ href, label }) => (
            <Link key={label} href={href} aria-current={here(href)} className={cn("rounded-md px-3 py-1.5 text-sm hover:bg-accent", here(href) ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</Link>
          ))}
        </nav>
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

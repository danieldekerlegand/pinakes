import { Moon, PanelLeft, PanelLeftClose, Sun } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { createContext, useContext, useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { AppSidebar } from "@/components/AppSidebar";
import { SiteSearch } from "@/components/SiteSearch";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { placeAt } from "@/lib/places";
import { cn } from "@/lib/utils";

const PLACES = [
  { href: "/", label: "Atlas" },
  { href: "/stories", label: "Stories" },
  { href: "/?view=tree", label: "Languages" },
  { href: "/?panel=discover", label: "Cultures" },
  { href: "/quiz", label: "Quiz" },
  { href: "/?panel=data-overview", label: "Data" },
];

function SiteNav({ className }: { className?: string }) {
  const [path] = useLocation();
  const search = useSearch();
  const here = placeAt(path, search);
  const isHere = (href: string) => here === (href === "/" ? "/?view=map" : href) || here.startsWith(`${href}/`);
  return (
    <nav aria-label="Site" className={cn("gap-1", className)}>
      {PLACES.map(({ href, label }) => (
        <Link key={label} href={href} aria-current={isHere(href) ? "page" : undefined} className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm hover:bg-accent", isHere(href) ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</Link>
      ))}
    </nav>
  );
}

/** Whether the atlas has the menu beside it, where there is room for that. */
export const DockedMenu = createContext(true);
export const useDockedMenu = () => useContext(DockedMenu);

/** A phone, upright or on its side: the menu lies over the page there. */
const SMALL = "(max-width: 767px), (max-height: 500px)";

export function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(SMALL).matches);
  useEffect(() => {
    const phone = window.matchMedia(SMALL);
    const turn = () => setNarrow(phone.matches);
    phone.addEventListener("change", turn);
    return () => phone.removeEventListener("change", turn);
  }, []);
  return narrow;
}

/** The top of every page. The menu stands beside the atlas, and opens over any other page. */
export function SiteHeader({ docked, onDock }: { docked: boolean; onDock: (docked: boolean) => void }) {
  const { darkMode, toggleDarkMode } = useDarkMode();
  const [path] = useLocation();
  const beside = !useNarrow() && path === "/";
  const [over, setOver] = useState(false);
  const shown = beside ? docked : over;
  const show = (open: boolean) => (beside ? onDock(open) : setOver(open));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== "b" || (event.target as HTMLElement).isContentEditable) return;
      event.preventDefault();
      show(!shown);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const Icon = shown ? PanelLeftClose : PanelLeft;
  const icon = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-accent";
  return (
    <header className="relative z-50 border-b bg-card print:hidden">
      <a href="#page" className="skip-to-content">Skip to main content</a>
      <div className="flex h-12 items-center gap-2 px-2 sm:px-4">
        <Dialog.Root open={!beside && over} onOpenChange={setOver}>
          <Dialog.Trigger asChild onClick={(event) => { event.preventDefault(); show(!shown); }}>
            <button type="button" className={icon} aria-label={shown ? "Hide the menu" : "Show the menu"} title={`${shown ? "Hide" : "Show"} the menu (Ctrl+B)`} {...(beside && { "aria-haspopup": undefined, "aria-controls": undefined, "aria-expanded": docked })}><Icon className="h-4 w-4" aria-hidden="true" /></button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[1100] bg-black/40" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-[1101] flex w-64 max-w-[85vw] shadow-xl">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <AppSidebar className="w-full" onChoose={() => setOver(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <Link href="/" className="font-serif text-lg font-semibold sm:mr-2" data-testid="text-app-title">Pinakes</Link>
        <SiteNav className="hidden sm:flex" />
        <div className="ml-auto flex items-center gap-1">
          <SiteSearch />
          <button type="button" className={icon} onClick={toggleDarkMode} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title="Light or dark">
            {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>
    </header>
  );
}

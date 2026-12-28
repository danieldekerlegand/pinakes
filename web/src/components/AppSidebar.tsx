import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { placeAt } from "@/lib/places";
import {
  ChevronDown,
  Landmark,
  TreePine,
  Network,
  Clock,
  Map,
  Box,
  Compass,
  GitBranch,
  Plus,
  FileCheck,
  FileText,
  BookOpen,
  Scale,
  Ruler,
  Volume2,
  Languages,
  PenTool,
  ListOrdered,
  Building2,
  BarChart3,
  Database,
  Library,
  Brain,
  Hammer,
  Dna,
  FlaskConical,
  Globe,
  ShieldAlert, LocateFixed } from "lucide-react";

type Item = { label: string; icon: typeof TreePine; href: string };

const GROUPS: { label: string; about?: string; items: Item[] }[] = [
  {
    label: "Atlas",
    items: [
      { href: "/?view=map", label: "Map", icon: Map },
      { href: "/?view=map-3d", label: "3D map", icon: Box },
      { href: "/civilization-timeline", label: "Civilizations", icon: Building2 },
      { href: "/around", label: "Around you", icon: LocateFixed },
      { href: "/stories", label: "Stories", icon: Library },
    ],
  },
  {
    label: "Languages",
    items: [
      { href: "/?view=tree", label: "Family tree", icon: TreePine },
      { href: "/?view=network", label: "Family network", icon: Network },
      { href: "/?view=timeline", label: "Timeline", icon: Clock },
      { href: "/endangered-languages", label: "Languages at risk", icon: ShieldAlert },
      { href: "/?panel=phonology", label: "Sounds", icon: Volume2 },
      { href: "/?panel=grammar", label: "Grammar", icon: Languages },
      { href: "/?panel=writing", label: "Writing", icon: PenTool },
      { href: "/?panel=verbs", label: "Verbs", icon: ListOrdered },
    ],
  },
  {
    label: "Words",
    items: [
      { href: "/?panel=word-etymology", label: "Word origins", icon: BookOpen },
      { href: "/?panel=comparison", label: "Words compared", icon: Scale },
      { href: "/?panel=distance", label: "Nearest languages", icon: Ruler },
      { href: "/?panel=text-analyzer", label: "Origins of a text", icon: FileText },
    ],
  },
  {
    label: "Cultures",
    items: [
      { href: "/?panel=discover", label: "All cultures", icon: BookOpen },
      { href: "/?view=explorer", label: "Connections", icon: Compass },
      { href: "/?view=lineage", label: "Lineage", icon: GitBranch },
      { href: "/?panel=correlation", label: "What goes together", icon: BarChart3 },
      { href: "/?panel=mesopotamia", label: "Mesopotamia", icon: Landmark },
      { href: "/hypotheses", label: "Open questions", icon: FlaskConical },
      { href: "/quiz", label: "Quiz", icon: Brain },
    ],
  },
  {
    label: "Data",
    items: [
      { href: "/?panel=explore", label: "Datasets", icon: Database },
      { href: "/?panel=data-overview", label: "What the atlas holds", icon: BarChart3 },
      { href: "/living-dataset", label: "Data releases", icon: Library },
      { href: "/contribute", label: "Contribute", icon: Plus },
    ],
  },
  {
    label: "Lab",
    about: "Trials: of use, but not finished",
    items: [
      { href: "/ancestry", label: "Your ancestry", icon: Dna },
      { href: "/immersive", label: "World in the round", icon: Globe },
      { href: "/scraper", label: "Word lists", icon: Hammer },
      { href: "/ai-review", label: "AI drafts", icon: FileCheck },
    ],
  },
];

const OPEN_AT_FIRST = 2;

/** The way to every page of the site. */
export function AppSidebar({ className, onChoose }: { className?: string; onChoose?: () => void }) {
  const [path] = useLocation();
  const here = placeAt(path, useSearch());
  const isActive = ({ href }: Item) => href === here || (path !== "/" && path.startsWith(`${href}/`));
  // A group opens for the page inside it, and otherwise stays as the reader left it
  const [open, setOpen] = useState(() => new Set(GROUPS.slice(0, OPEN_AT_FIRST).map((group) => group.label)));
  const active = GROUPS.find((group) => group.items.some(isActive))?.label;
  useEffect(() => {
    if (active) setOpen((labels) => new Set(labels).add(active));
  }, [active]);

  return (
    <aside
      className={cn("flex flex-shrink-0 flex-col border-r border-border bg-card print:hidden", className)}
      role="navigation"
      aria-label="Primary"
    >
      <ScrollArea className="flex-1">
        <div className="py-3">
          {GROUPS.map(({ label, about, items }) => (
            <div key={label} className="px-2 pb-2">
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-semibold text-muted-foreground hover:bg-accent"
                aria-expanded={open.has(label)}
                onClick={() =>
                  setOpen((labels) => {
                    const next = new Set(labels);
                    if (!next.delete(label)) next.add(label);
                    return next;
                  })
                }
              >
                {label}
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !open.has(label) && "-rotate-90")} aria-hidden="true" />
              </button>
              {open.has(label) && (
                <div className="flex flex-col gap-0.5">
                  {about && <p className="px-2 pb-1 text-xs text-muted-foreground">{about}</p>}
                  {items.map((item) => (
                    <SidebarButton key={item.label} icon={item.icon} label={item.label} href={item.href} active={isActive(item)} onClick={onChoose} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>
    </aside>
  );
}

interface SidebarButtonProps {
  icon: typeof TreePine;
  label: string;
  href: string;
  active: boolean;
  onClick?: () => void;
}

function SidebarButton({ icon: Icon, label, href, active, onClick }: SidebarButtonProps) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-left text-sm transition-colors",
        active
          ? "bg-primary/10 text-primary font-medium"
          : "text-foreground hover:bg-accent"
      )}
    >
      <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </Link>
  );
}

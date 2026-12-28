import { useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { ViewMode } from "@/lib/visualization/types";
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

interface AppSidebarProps {
  /** Whether it lies over the page, as on a phone */
  over: boolean;
  activeView: ViewMode;
  activeSection: string | null;
  onViewChange: (view: ViewMode) => void;
  onSectionChange: (section: string | null) => void;
  onNavigate: (path: string) => void;
}

type Item = { label: string; icon: typeof TreePine } & ({ view: ViewMode } | { section: string } | { path: string });

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "Atlas",
    items: [
      { view: "map", label: "Map", icon: Map },
      { view: "map-3d", label: "3D map", icon: Box },
      { path: "/civilization-timeline", label: "Civilizations", icon: Building2 },
      { path: "/around", label: "Around you", icon: LocateFixed },
      { path: "/stories", label: "Stories", icon: Library },
    ],
  },
  {
    label: "Languages",
    items: [
      { view: "tree", label: "Family tree", icon: TreePine },
      { view: "network", label: "Family network", icon: Network },
      { view: "timeline", label: "Timeline", icon: Clock },
      { path: "/endangered-languages", label: "Languages at risk", icon: ShieldAlert },
      { section: "phonology", label: "Sounds", icon: Volume2 },
      { section: "grammar", label: "Grammar", icon: Languages },
      { section: "writing", label: "Writing", icon: PenTool },
      { section: "verbs", label: "Verbs", icon: ListOrdered },
    ],
  },
  {
    label: "Words",
    items: [
      { section: "word-etymology", label: "Word origins", icon: BookOpen },
      { section: "comparison", label: "Words compared", icon: Scale },
      { section: "distance", label: "Nearest languages", icon: Ruler },
      { section: "text-analyzer", label: "Origins of a text", icon: FileText },
    ],
  },
  {
    label: "Cultures",
    items: [
      { section: "discover", label: "Profiles", icon: BookOpen },
      { view: "explorer", label: "Connections", icon: Compass },
      { view: "lineage", label: "Lineage", icon: GitBranch },
      { section: "correlation", label: "What goes together", icon: BarChart3 },
      { section: "mesopotamia", label: "Mesopotamia", icon: Landmark },
      { path: "/hypotheses", label: "Open questions", icon: FlaskConical },
      { path: "/ancestry", label: "Your ancestry", icon: Dna },
      { path: "/immersive", label: "World in the round", icon: Globe },
      { path: "/quiz", label: "Quiz", icon: Brain },
    ],
  },
  {
    label: "Data",
    items: [
      { section: "explore", label: "Datasets", icon: Database },
      { section: "data-overview", label: "What the atlas holds", icon: BarChart3 },
      { path: "/living-dataset", label: "Data releases", icon: Library },
      { path: "/contribute", label: "Contribute", icon: Plus },
      { path: "/scraper", label: "Scraper", icon: Hammer },
    ],
  },
];

const OPEN_AT_FIRST = 2;

export function AppSidebar({ over, activeView, activeSection, onViewChange, onSectionChange, onNavigate }: AppSidebarProps) {
  const isActive = (item: Item) =>
    "view" in item ? !activeSection && activeView === item.view : "section" in item && activeSection === item.section;
  const choose = (item: Item) => {
    if ("path" in item) onNavigate(item.path);
    else if ("section" in item) onSectionChange(activeSection === item.section ? null : item.section);
    else onViewChange(item.view);
  };
  // A group opens for the page inside it, and otherwise stays as the reader left it
  const [open, setOpen] = useState(() => new Set(GROUPS.slice(0, OPEN_AT_FIRST).map((group) => group.label)));
  const active = GROUPS.find((group) => group.items.some(isActive))?.label;
  useEffect(() => {
    if (active) setOpen((labels) => new Set(labels).add(active));
  }, [active]);
  // Over the page it is what a reader opened, and the keyboard goes there
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    if (over) menu.current?.focus();
  }, [over]);

  return (
    <aside
      ref={menu}
      tabIndex={-1}
      className="absolute inset-y-0 left-0 z-[1101] w-64 max-w-[85vw] shadow-xl md:static md:z-auto md:w-56 md:shadow-none flex-shrink-0 border-r border-border bg-card flex flex-col"
      role="navigation"
      aria-label="Primary"
    >
      <ScrollArea className="flex-1">
        <div className="py-3">
          {GROUPS.map(({ label, items }) => (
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
                  {items.map((item) => (
                    <SidebarButton key={item.label} icon={item.icon} label={item.label} active={isActive(item)} onClick={() => choose(item)} />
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
  active: boolean;
  onClick: () => void;
}

function SidebarButton({ icon: Icon, label, active, onClick }: SidebarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-left text-sm transition-colors",
        active
          ? "bg-primary/10 text-primary font-medium"
          : "text-foreground hover:bg-accent"
      )}
    >
      <Icon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

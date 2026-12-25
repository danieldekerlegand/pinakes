import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ChevronDown, Swords } from "lucide-react";
import { RelatedEntities } from "@/components/shared/RelatedEntities";

interface Belligerent {
  name: string;
  civilization_id: string | null;
}

interface Battle {
  id: string;
  name: string;
  date: string | number;
  belligerents: Belligerent[];
  outcome: string;
  casualtiesEstimate: string;
  significance: string;
  associatedLanguageChanges: string;
  warName: string;
}

interface Props {
  civilizationId: string | null;
  cultureName?: string;
}

function formatYear(year: string | number): string {
  const n = typeof year === "string" ? parseInt(year, 10) : year;
  if (!Number.isFinite(n)) return String(year);
  if (n < 0) return `${Math.abs(n)} BCE`;
  return `${n} CE`;
}

function getOutcomeStyle(outcome: string): string {
  const lower = outcome.toLowerCase();
  if (lower.includes("decisive") && lower.includes("victory"))
    return "bg-green-100 text-green-800";
  if (lower.includes("victory")) return "bg-primary/10 text-primary";
  if (lower.includes("stalemate") || lower.includes("inconclusive"))
    return "bg-yellow-100 text-yellow-800";
  if (lower.includes("defeat") || lower.includes("destruction"))
    return "bg-red-100 text-red-800";
  return "bg-muted text-foreground";
}

function BattleCard({ battle, civilizationId }: { battle: Battle; civilizationId: string | null }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center gap-3 p-3 text-left hover:bg-accent transition-colors"
        onClick={() => setExpanded((p) => !p)}
        aria-expanded={expanded}
      >
        <Swords className="h-4 w-4 text-red-600 flex-shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-foreground truncate">
            {battle.name}
          </div>
          <div className="text-xs text-muted-foreground truncate">
            {formatYear(battle.date)}
            {battle.warName && ` · ${battle.warName}`}
          </div>
        </div>
        {battle.outcome && (
          <span
            className={`text-[10px] px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${getOutcomeStyle(battle.outcome)}`}
          >
            {battle.outcome}
          </span>
        )}
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
        )}
      </button>
      {expanded && (
        <div className="px-4 py-3 border-t border-border bg-surface-variant space-y-2 text-xs">
          <div>
            <span className="font-medium text-muted-foreground">Belligerents:</span>{" "}
            <span className="text-foreground">
              {battle.belligerents
                .map((b) =>
                  b.civilization_id === civilizationId ? `${b.name} (this culture)` : b.name
                )
                .join(" vs. ")}
            </span>
          </div>
          {battle.casualtiesEstimate && (
            <div>
              <span className="font-medium text-muted-foreground">Casualties:</span>{" "}
              <span className="text-foreground">{battle.casualtiesEstimate}</span>
            </div>
          )}
          {battle.significance && (
            <p className="text-foreground">{battle.significance}</p>
          )}
          {battle.associatedLanguageChanges && (
            <div>
              <span className="font-medium text-muted-foreground">Linguistic impact:</span>{" "}
              <span className="text-foreground">
                {battle.associatedLanguageChanges}
              </span>
            </div>
          )}
          {/* Related entities from the shared graph (US-006) */}
          <RelatedEntities
            entity={{ type: "battle", id: battle.id, name: battle.name }}
            limit={6}
            className="pt-2"
          />
        </div>
      )}
    </div>
  );
}

export default function MilitaryWarfareSection({ civilizationId, cultureName }: Props) {
  const { data, isLoading } = useQuery<{ battles: Battle[] }>({
    queryKey: ["/api/battles"],
    enabled: !!civilizationId,
  });

  const matched = useMemo(() => {
    if (!data?.battles || !civilizationId) return [];
    return data.battles.filter((b) =>
      b.belligerents.some((bel) => bel.civilization_id === civilizationId)
    );
  }, [data, civilizationId]);

  if (!civilizationId) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        This culture is not linked to a civilization, so no battle records can be scoped to it.
      </div>
    );
  }

  if (isLoading) {
    return <div className="p-4 text-sm text-muted-foreground">Loading battles…</div>;
  }

  if (matched.length === 0) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        No recorded battles involve{" "}
        {cultureName ? <strong>{cultureName}</strong> : "this civilization"}.
      </div>
    );
  }

  return (
    <div className="space-y-2 p-4">
      <div className="text-xs text-muted-foreground mb-2">
        {matched.length} battle{matched.length === 1 ? "" : "s"} involving{" "}
        {cultureName ?? "this civilization"}
      </div>
      {matched
        .slice()
        .sort((a, b) => {
          const aN = typeof a.date === "string" ? parseInt(a.date, 10) : a.date;
          const bN = typeof b.date === "string" ? parseInt(b.date, 10) : b.date;
          return (Number.isFinite(aN) ? aN : 0) - (Number.isFinite(bN) ? bN : 0);
        })
        .map((b) => (
          <BattleCard key={b.id} battle={b} civilizationId={civilizationId} />
        ))}
    </div>
  );
}

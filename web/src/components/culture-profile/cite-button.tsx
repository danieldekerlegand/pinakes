import { useState } from "react";
import { Quote, FileDown, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * "Cite" action for an entity detail panel (US-008). Downloads / copies an academic
 * citation built server-side from the entity's `sources[]` by `/api/citations/*`.
 * Entities with missing/partial sources still yield a usable record-level citation.
 */
interface CiteButtonProps {
  /** The citation domain, e.g. `"culture-profiles"`. */
  domain: string;
  /** The entity id. */
  entityId: string;
  /** A base filename stem (slugged server-side); usually the entity name/id. */
  filename?: string;
  /** Words beside the icon, where there is room for them. */
  label?: string;
}

type CitationFormat = "bibtex" | "ris" | "csljson";

const FORMAT_EXT: Record<CitationFormat, string> = {
  bibtex: "bib",
  ris: "ris",
  csljson: "json",
};

function citationUrl(domain: string, entityId: string, format: CitationFormat): string {
  return `/api/citations/${encodeURIComponent(domain)}/${encodeURIComponent(entityId)}?format=${format}`;
}

async function fetchCitation(domain: string, entityId: string, format: CitationFormat): Promise<string> {
  const res = await fetch(citationUrl(domain, entityId, format), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Citation request failed (${res.status})`);
  return res.text();
}

function triggerDownload(content: string, filename: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function CiteButton({ domain, entityId, filename, label }: CiteButtonProps) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const lost = () => toast({ title: "The citation could not be fetched", description: "Try again in a moment.", variant: "destructive" });
  const stem = (filename ?? entityId).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "citation";

  const handleDownload = async (format: CitationFormat) => {
    setBusy(true);
    try {
      const content = await fetchCitation(domain, entityId, format);
      triggerDownload(content, `${stem}.${FORMAT_EXT[format]}`);
    } catch {
      lost();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyBibtex = async () => {
    setBusy(true);
    try {
      const content = await fetchCitation(domain, entityId, "bibtex");
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else if (typeof window !== "undefined") {
        window.prompt("Copy BibTeX", content);
      }
      toast({ title: "The citation is copied" });
    } catch {
      lost();
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={label ? "outline" : "ghost"}
          size="sm"
          data-testid="culture-panel-cite"
          aria-label="Cite this record"
          title="Cite this record"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" role="status" aria-label="Fetching the citation" /> : <Quote className="h-4 w-4" />}
          {label && <span className="ml-2">{label}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" data-testid="culture-panel-cite-menu">
        <DropdownMenuLabel>Cite this record</DropdownMenuLabel>
        <DropdownMenuItem onClick={handleCopyBibtex} data-testid="cite-action-copy-bibtex">
          <Copy className="h-4 w-4 mr-2" />
          Copy for LaTeX (BibTeX)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => handleDownload("bibtex")} data-testid="cite-action-download-bibtex">
          <FileDown className="h-4 w-4 mr-2" />
          For LaTeX and JabRef (.bib)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleDownload("ris")} data-testid="cite-action-download-ris">
          <FileDown className="h-4 w-4 mr-2" />
          For EndNote and Mendeley (.ris)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleDownload("csljson")} data-testid="cite-action-download-csl">
          <FileDown className="h-4 w-4 mr-2" />
          For Zotero (.json)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

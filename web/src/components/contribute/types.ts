import { formatYear } from "@/lib/data-explorer/format-year";
import { factValues } from "@/lib/plain-values";
import type { CorpusRecord } from "@/lib/record";

export type Contribution = {
  id: string;
  entityType: string;
  action: "add" | "edit" | "flag";
  status: "pending" | "approved" | "rejected";
  submittedAt: string;
  reviewNote?: string;
  contributorName?: string;
  entityId?: string;
  entityData: Record<string, unknown>;
  sources: { title: string; url?: string }[];
  confidence: number;
  notes?: string;
  fieldName?: string;
  currentValue?: string;
  suggestedValue?: string;
  confirmations?: { reviewer: string }[];
  verified?: boolean;
};

/** What a new record of each kind needs beside its name. The service turns down one without it. */
export const NEW_KINDS: Record<string, { label: string; field?: string; ask?: string; example?: string }> = {
  civilization: { label: "A civilization" },
  language: { label: "A language" },
  cuisine: { label: "A cuisine" },
  "music-tradition": { label: "A music tradition" },
  "musical-instrument": { label: "A musical instrument", field: "instrumentFamily", ask: "What family of instrument", example: "Strings" },
  religion: { label: "A religion", field: "religionType", ask: "What kind of religion", example: "Polytheistic" },
  "archaeological-site": { label: "An archaeological site", field: "coordinates", ask: "Where, as latitude and longitude", example: "30.33, 35.44" },
  "trade-good": { label: "A trade good" },
  "historical-figure": { label: "A historical figure" },
};

export const HOW_SURE = [{ value: 90, label: "Sure" }, { value: 70, label: "Fairly sure" }, { value: 40, label: "Not sure" }];

/** The point in "30.33, 35.44", or null when it is none on earth. */
export function readPoint(text: string): { lat: number; lng: number } | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  const [lat, lng] = parts;
  return parts.length === 2 && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** All that a record says in one line each, so that a correction can point at one. */
export const statements = ({ name, nativeName, summary, years, facts }: CorpusRecord) =>
  [
    { label: "Name", value: name },
    { label: "Own name", value: nativeName },
    { label: "Summary", value: summary },
    { label: "Began", value: years.start === null ? null : formatYear(years.start) },
    { label: "Ended", value: years.end === null ? null : formatYear(years.end) },
    ...facts.map((fact) => ({ label: fact.label, value: sentence(factValues(fact).join(", ")) })),
  ].flatMap(({ label, value }) => (value === null || value === "" ? [] : [{ label, value: String(value) }]));

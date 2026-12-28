/**
 * Pure helpers for the Datalog/Cypher research console (US-011).
 *
 * The console is an advanced, experimental surface: it lets a researcher run
 * read-only inference queries against the shared culture-scrape graph through the
 * first-party `POST /api/graph/datalog` and `POST /api/graph/cypher` proxy routes.
 * This module holds the shipped example presets and the normalisation of each
 * endpoint's response into a single `{ columns, rows }` table shape, so the page
 * component stays a thin renderer and the logic is unit-testable (the repo has no
 * jsdom — see the neighborhood-graph precedent).
 */

/** A ready-to-run example query shown as a clickable preset in the console. */
export interface ConsolePreset {
  /** Short label for the preset button. */
  label: string;
  /** What its answer's columns hold, where the graph does not name them. */
  columns?: string[];
  /** One-line description of what the query answers. */
  description: string;
  /** The query text loaded into the editor when the preset is chosen. */
  query: string;
}

/**
 * Datalog presets — ad-hoc `main/0` goals over the inference rules culture-scrape
 * ships (see engine/inputs/datalog-examples). The csids are drawn from
 * the bundled example dataset so the presets are runnable, not just illustrative.
 */
export const DATALOG_PRESETS: ConsolePreset[] = [
  {
    label: "What was there with the Indus Valley",
    columns: ["Name", "Kind"],
    description: "Everything whose years overlap a culture's (contemporary/2). It counts as its own contemporary, so the query leaves it out.",
    query: `main :-
    Indus = 'cs:archaeological-culture:indus-valley',
    forall(
        ( contemporary(Indus, Other), Other \\== Indus, node(Other, Kind, Name) ),
        format("~w\\t~w~n", [Name, Kind])
    ).`,
  },
  {
    label: "Religions that came after it",
    columns: ["Name"],
    description: "What began once a culture had ended (precedes/2).",
    query: `main :-
    forall(
        ( precedes('cs:archaeological-culture:indus-valley', Later), node(Later, 'Religion', Name) ),
        format("~w~n", [Name])
    ).`,
  },
  {
    label: "Where Latin comes from",
    columns: ["Name"],
    description: "Every family that a language descends from (ancestor/2).",
    query: `main :-
    forall(
        ( ancestor('cs:language:lat', Family), node(Family, _, Name) ),
        format("~w~n", [Name])
    ).`,
  },
  {
    label: "Every Italic language",
    columns: ["Name"],
    description: "The same question the other way: all that descends from a family (ancestor/2).",
    query: `main :-
    forall(
        ( ancestor(Language, 'cs:language-family:indo_european__italic'), node(Language, 'Language', Name) ),
        format("~w~n", [Name])
    ).`,
  },
];

/** Cypher presets — read-only `MATCH … RETURN … LIMIT` reads over the graph. */
export const CYPHER_PRESETS: ConsolePreset[] = [
  {
    label: "What descends from what",
    description: "Descendant → ancestor pairs across the shared graph.",
    query: `MATCH (n)-[:DESCENDS_FROM]->(m)
RETURN n.name AS descendant, m.name AS ancestor
LIMIT 25`,
  },
  {
    label: "Some languages",
    description: "Sample of language nodes with their csid.",
    query: `MATCH (n:Language)
RETURN n.csid AS csid, n.name AS name
LIMIT 25`,
  },
];

/** A normalised tabular result: named columns and stringified rows. */
export interface ConsoleTable {
  columns: string[];
  rows: string[][];
}

/** Response shape of `POST /api/graph/datalog` (mirrors DatalogResponse). */
export interface DatalogResult {
  ran: boolean;
  rows: string[][];
  problems: string[];
  error: string | null;
  reason: string | null;
}

/** Response shape of `POST /api/graph/cypher` (mirrors CypherResponse). */
export interface CypherResult {
  columns: string[];
  rows: string[][];
}

/**
 * Normalise a Datalog outcome into a table. Datalog answer rows are unnamed
 * tuples, so the columns are synthesised: a single-column answer is labelled
 * `Result`, a wider answer `Column 1..N` (from the widest row).
 */
export function datalogToTable(result: DatalogResult): ConsoleTable {
  const width = result.rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columns =
    width <= 1
      ? ["Result"]
      : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  return { columns, rows: result.rows };
}

/** Normalise a Cypher result into a table (its columns are already named). */
export function cypherToTable(result: CypherResult): ConsoleTable {
  return { columns: result.columns, rows: result.rows };
}

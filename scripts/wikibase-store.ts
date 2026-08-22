/**
 * Store-canonical corpus projection.
 *
 * Wikibase is the write authority. TSV files are a deterministic, reviewable export
 * (and the input to the legacy import path), never an implicit write target. The
 * manifest makes accidental edits to generated TSVs fail closed instead of being
 * silently folded into the next export.
 */
import fs from "node:fs";
import path from "node:path";
import {
  exportStoreToTsv,
  readStoreSnapshot,
  type RollbackExport,
  type StoreSnapshot,
} from "./wikibase-rollback.ts";
import {
  STORE_EXPORT_MANIFEST,
  assertStoreExportUnchanged,
  manifestFileHashes,
  type StoreExportManifest,
} from "./store-export-integrity.ts";

function manifestFor(snapshot: StoreSnapshot, projection: RollbackExport): StoreExportManifest {
  return {
    version: 1,
    storeVersion: snapshot.version,
    files: manifestFileHashes(projection.files),
  };
}

function manifestText(manifest: StoreExportManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export { assertStoreExportUnchanged, STORE_EXPORT_MANIFEST };

/** Write a deterministic TSV projection and its integrity manifest. */
export function writeStoreExport(snapshot: StoreSnapshot, exportDir: string): StoreExportManifest {
  const projection = exportStoreToTsv(snapshot);
  fs.mkdirSync(exportDir, { recursive: true });
  for (const [file, content] of [...projection.files.entries()].sort()) {
    fs.writeFileSync(path.join(exportDir, file), content, "utf8");
  }
  const manifest = manifestFor(snapshot, projection);
  fs.writeFileSync(path.join(exportDir, STORE_EXPORT_MANIFEST), manifestText(manifest), "utf8");
  return manifest;
}

/** Read a store snapshot and project it for release, import, or rollback rehearsal. */
export function exportStoreSnapshot(storePath: string, exportDir: string): StoreExportManifest {
  return writeStoreExport(readStoreSnapshot(storePath), exportDir);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^file:\/\//, ""))) {
  const [storePath, exportDir] = process.argv.slice(2);
  if (storePath === undefined || exportDir === undefined) {
    throw new Error("usage: tsx scripts/wikibase-store.ts <store-snapshot.json> <tsv-output-dir>");
  }
  const manifest = exportStoreSnapshot(storePath, exportDir);
  console.log(`Wikibase export: ${Object.keys(manifest.files).length} deterministic TSV files`);
}

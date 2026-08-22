import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const STORE_EXPORT_MANIFEST = ".wikibase-export.json";

export interface StoreExportManifest {
  readonly version: 1;
  readonly storeVersion: number;
  readonly files: Readonly<Record<string, string>>;
}

function digest(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

/** Fail closed when a generated TSV is missing or was hand-edited. */
export function assertStoreExportUnchanged(exportDir: string): StoreExportManifest {
  const manifestPath = path.join(exportDir, STORE_EXPORT_MANIFEST);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`wikibase-store: missing ${STORE_EXPORT_MANIFEST}; export TSV from the store first`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as StoreExportManifest;
  if (manifest.version !== 1 || manifest.files === undefined) {
    throw new Error("wikibase-store: unsupported export manifest");
  }
  for (const [file, expected] of Object.entries(manifest.files)) {
    const filePath = path.join(exportDir, file);
    if (!fs.existsSync(filePath)) throw new Error(`wikibase-store: generated file missing: ${file}`);
    if (digest(fs.readFileSync(filePath, "utf8")) !== expected) {
      throw new Error(`wikibase-store: generated TSV was edited: ${file}`);
    }
  }
  return manifest;
}

export function manifestFileHashes(
  files: ReadonlyMap<string, string>,
): Readonly<Record<string, string>> {
  return Object.fromEntries(
    [...files.entries()].sort().map(([file, content]) => [file, digest(content)]),
  );
}

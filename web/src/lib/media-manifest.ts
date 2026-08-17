export interface MediaManifestAsset {
  entityType: string;
  entityId: string;
  role: "ipa-pronunciation" | "music-pronunciation" | "artifact-model";
  mediaType: "audio" | "model";
  form: string;
  title: string;
  url: string;
  mimeType: string;
  checksum: string;
  license: string;
  attribution: string;
  source: string;
  sourceUrl: string;
  retrievedAt: string;
  confidence: number;
}

export interface MediaManifestResponse {
  version: number;
  assets: MediaManifestAsset[];
  coverage: {
    realAssets: number;
    realEntities: number;
    entityTypes: Record<string, number>;
    roles: Array<{
      role: MediaManifestAsset["role"];
      mediaType: MediaManifestAsset["mediaType"];
      assets: number;
      entities: number;
      entityTypes: string[];
    }>;
  };
}

/** Normalize fields before comparing a recorded form to a requested word. */
export function normalizeManifestForm(value: string | null | undefined): string {
  return (value ?? "").trim().normalize("NFC").toLocaleLowerCase();
}

/** Find a real pronunciation only when it speaks this exact requested form. */
export function resolvePronunciationAsset(
  assets: readonly MediaManifestAsset[] | null | undefined,
  entityType: string,
  entityId: string,
  form: string | null | undefined,
): MediaManifestAsset | null {
  const requested = normalizeManifestForm(form);
  if (!requested) return null;
  return (
    assets?.find(
      (asset) =>
        asset.entityType === entityType &&
        asset.entityId === entityId &&
        asset.role === "ipa-pronunciation" &&
        normalizeManifestForm(asset.form) === requested,
    ) ?? null
  );
}

/** Find all real audio clips for a corpus entity, preserving manifest order. */
export function resolveMusicAssets(
  assets: readonly MediaManifestAsset[] | null | undefined,
  entityType: string,
  entityId: string,
): MediaManifestAsset[] {
  return (
    assets?.filter(
      (asset) =>
        asset.entityType === entityType &&
        asset.entityId === entityId &&
        asset.mediaType === "audio" &&
        asset.role === "music-pronunciation",
    ) ?? []
  );
}

/** Find real 3D assets for a map/entity domain. */
export function resolveModelAssets(
  assets: readonly MediaManifestAsset[] | null | undefined,
): MediaManifestAsset[] {
  return assets?.filter((asset) => asset.role === "artifact-model" && asset.mediaType === "model") ?? [];
}

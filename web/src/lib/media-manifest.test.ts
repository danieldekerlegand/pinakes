import { describe, expect, it } from "vitest";
import {
  normalizeManifestForm,
  resolveModelAssets,
  resolveMusicAssets,
  resolvePronunciationAsset,
  type MediaManifestAsset,
} from "./media-manifest";

const asset = (overrides: Partial<MediaManifestAsset> = {}): MediaManifestAsset => ({
  entityType: "language",
  entityId: "eng",
  role: "ipa-pronunciation",
  mediaType: "audio",
  form: "water",
  title: "English water",
  url: "https://commons.example/water.ogg",
  mimeType: "audio/ogg",
  checksum: "sha1:abc",
  license: "CC-BY-SA-3.0",
  attribution: "Speaker",
  source: "wikimedia-commons",
  sourceUrl: "https://commons.example/file",
  retrievedAt: "2026-08-17T00:00:00Z",
  confidence: 0.8,
  ...overrides,
});

describe("media manifest resolvers", () => {
  it("matches pronunciation recordings by entity and exact form", () => {
    const assets = [asset(), asset({ form: "eau", entityId: "fra" })];
    expect(resolvePronunciationAsset(assets, "language", "eng", "WATER")?.url).toContain(
      "water.ogg",
    );
    expect(resolvePronunciationAsset(assets, "language", "eng", "fire")).toBeNull();
    expect(normalizeManifestForm("  Eau ")).toBe("eau");
  });

  it("keeps music assets separate from pronunciation and models", () => {
    const assets = [
      asset({
        entityType: "musical_instrument",
        entityId: "koto",
        role: "music-pronunciation",
        form: "",
        mediaType: "audio",
      }),
      asset({
        entityType: "civilization",
        entityId: "ancient-egypt",
        role: "artifact-model",
        form: "",
        mediaType: "model",
      }),
    ];
    expect(resolveMusicAssets(assets, "musical_instrument", "koto")).toHaveLength(1);
    expect(resolveModelAssets(assets).map((item) => item.entityId)).toEqual(["ancient-egypt"]);
  });

  it("returns no real asset for an uncovered entity so callers can fall back", () => {
    expect(resolveMusicAssets([], "music_tradition", "missing")).toEqual([]);
    expect(resolvePronunciationAsset(undefined, "language", "missing", "word")).toBeNull();
  });
});

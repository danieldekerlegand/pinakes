import { describe, expect, it } from "vitest";
import { detectAudioSupport } from "./support";

describe("detectAudioSupport", () => {
  it("finds an element that can play", () => {
    expect(detectAudioSupport({ createElement: () => ({ canPlayType: () => "" }) })).toBe(true);
  });

  it("finds none without a document or canPlayType", () => {
    expect(detectAudioSupport(null)).toBe(false);
    expect(detectAudioSupport({ createElement: () => ({}) })).toBe(false);
  });
});

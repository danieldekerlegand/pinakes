import { describe, it, expect } from "vitest";

import {
  type SitePrediction,
  joinAcrossDateLine,
  overlayBounds,
} from "./site-overlay";

function pred(overrides: Partial<SitePrediction> & { id: string }): SitePrediction {
  return {
    center: { lat: 0, lng: 0 },
    uncertaintyRadiusKm: 200,
    confidence: 0.6,
    nearestKnownKm: 500,
    basedOn: { corridorId: "r", corridorName: "Route" },
    rationale: "gap",
    ...overrides,
  };
}

describe("overlayBounds", () => {
  it("frames a cluster that crosses the 180° line as one", () => {
    const joined = joinAcrossDateLine([
      pred({ id: "a", center: { lat: -20, lng: 175 } }),
      pred({ id: "b", center: { lat: 0, lng: -160 } }),
    ]);
    expect(overlayBounds(joined)).toEqual([[-25, 170], [5, 205]]);
  });

  it("leaves a cluster on one side as it is", () => {
    const predictions = [
      pred({ id: "a", center: { lat: 0, lng: -20 } }),
      pred({ id: "b", center: { lat: 0, lng: 40 } }),
    ];
    expect(joinAcrossDateLine(predictions)).toEqual(predictions);
  });

  it("shows the world when there is nothing to frame", () => {
    expect(joinAcrossDateLine([])).toEqual([]);
    expect(overlayBounds([])).toEqual([[-50, -120], [70, 160]]);
  });
});

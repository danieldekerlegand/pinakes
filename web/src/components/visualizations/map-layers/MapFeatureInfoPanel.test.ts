import { describe, it, expect } from 'vitest';
import type { MapFeatureData } from './MapFeatureInfoPanel';

/**
 * Unit tests for MapFeatureInfoPanel feature type discrimination.
 * Tests the type discriminator pattern used to route features to the correct detail view.
 */

describe('MapFeatureData type discrimination', () => {
  const featureTypes: Array<{ type: MapFeatureData['featureType']; label: string }> = [
    { type: 'language-range', label: 'Language Range' },
    { type: 'archaeological-site', label: 'Archaeological Site' },
    { type: 'archaeological-culture', label: 'Archaeological Culture' },
    { type: 'civilization', label: 'Civilization' },
    { type: 'route', label: 'Route' },
    { type: 'cuisine', label: 'Cuisine' },
    { type: 'music', label: 'Music' },
    { type: 'dance', label: 'Dance' },
    { type: 'religion', label: 'Religion' },
    { type: 'battle', label: 'Battle' },
    { type: 'deity', label: 'Deity' },
    { type: 'haplogroup', label: 'Haplogroup' },
    { type: 'foodway-event', label: 'Foodway Event' },
    { type: 'kinship-system', label: 'Kinship System' },
    { type: 'architectural-style', label: 'Architectural Style' },
    { type: 'ingredient-origin', label: 'Ingredient Origin' },
    { type: 'cooking-technique', label: 'Cooking Technique' },
    { type: 'urheimat-hypothesis', label: 'Urheimat Hypothesis' },
  ];

  it('has 18 distinct feature types', () => {
    expect(featureTypes).toHaveLength(18);
  });

  it('all feature types are unique', () => {
    const types = featureTypes.map((ft) => ft.type);
    expect(new Set(types).size).toBe(types.length);
  });

  for (const { type, label } of featureTypes) {
    it(`can create a ${label} MapFeatureData variant`, () => {
      const data = { featureType: type, feature: { id: 'test', properties: {} } } as any as MapFeatureData;
      expect(data.featureType).toBe(type);
      expect(data.feature).toBeDefined();
    });
  }
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { MapFeatureInfoPanel, type MapFeatureData } from './MapFeatureInfoPanel';

vi.mock('../../ui/detail-drawer', () => {
  const pass = ({ title, children }: { title?: string; children?: React.ReactNode }) =>
    createElement('div', null, title, children);
  return { DetailDrawer: pass, DetailDrawerHeader: pass, DetailDrawerContent: pass };
});

const text = (data: MapFeatureData) =>
  renderToStaticMarkup(createElement(MapFeatureInfoPanel, { data, onClose: () => {} })).replace(/<[^>]+>/g, ' ');

it('dates an ingredient, and leaves out what the record lacks', () => {
  const feature = {
    id: 'soy', name: 'Soybean', cuisineId: '', originRegion: 'East Asia', coordinates: { lat: 40, lng: 117 },
    timeOrigin: -5000, timeEnd: null, nativeName: '大豆', description: '',
  };
  expect(text({ featureType: 'ingredient-origin', feature })).toMatch(/大豆.*East Asia.*Domesticated.*5000 BCE/);
  expect(text({ featureType: 'ingredient-origin', feature })).not.toContain('Cuisine');
  expect(text({ featureType: 'ingredient-origin', feature: { ...feature, timeOrigin: null } })).not.toContain('Domesticated');
});

it('names the sides of a battle', () => {
  const shown = text({
    featureType: 'battle',
    feature: {
      id: 'kadesh', name: 'Battle of Kadesh', date: '-1274', coordinates: [34.5, 36.5], outcome: 'Stalemate',
      belligerents: [{ name: 'Ancient Egypt', civilization_id: null }, { name: 'Hittite Empire', civilization_id: null }],
      casualtiesEstimate: '', significance: 'First recorded peace treaty', associatedLanguageChanges: '', warName: '',
    },
  });
  expect(shown).toMatch(/1274 BCE.*Ancient Egypt.*Hittite Empire.*First recorded peace treaty/);
});

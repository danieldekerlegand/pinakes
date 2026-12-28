import React from 'react';
import { Polyline, CircleMarker, Popup, Tooltip } from 'react-leaflet';
import type { LatLngExpression, Path } from 'leaflet';
import { CONTACTS } from '@/lib/data-explorer/columns';
import { LANGUAGE_CONTACT_COLORS, INTERACTION_COLORS } from '../../../lib/visualization/color-theme';

export interface LanguageContactFeature {
  id: string;
  sourceLanguageId: string;
  targetLanguageId: string;
  contactType: string;
  timePeriod: string;
  region: string;
  featuresTransferred: {
    phonological: string[];
    lexical: string[];
    grammatical: string[];
  };
  exampleFeatures: string;
  intensity: string;
}

interface LanguageCoords {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface LanguageContactsLayerProps {
  contacts: LanguageContactFeature[];
  languageCoords: Map<string, LanguageCoords>;
  opacity?: number;
  onLanguageClick?: (id: string) => void;
  onContactClick?: (id: string) => void;
  selectedContactId?: string | null;
}

const INTENSITY: Record<string, string> = { heavy: 'Deep and lasting', moderate: 'Moderate', light: 'Slight' };
/** "200BCE-500CE" → "200 BCE to 500 CE" */
const plainPeriod = (text: string) => text.replace(/(\d)(BCE|CE)/g, '$1 $2').replace(/\s*[-–]\s*(?=\d|present)/i, ' to ');

const getContactColor = (contactType: string): string => {
  return LANGUAGE_CONTACT_COLORS[contactType] || INTERACTION_COLORS.defaultFallback;
};

const getIntensityWeight = (intensity: string): number => {
  switch (intensity) {
    case 'heavy': return 4;
    case 'moderate': return 2.5;
    case 'light': return 1.5;
    default: return 2;
  }
};

// Offset curve control point for curved lines between languages
function getCurvedPositions(
  from: [number, number],
  to: [number, number]
): LatLngExpression[] {
  const midLat = (from[0] + to[0]) / 2;
  const midLng = (from[1] + to[1]) / 2;
  // Bow the line out sideways by 15% of its length.
  const dx = to[1] - from[1];
  const dy = to[0] - from[0];
  const controlLat = midLat + dx * 0.15;
  const controlLng = midLng - dy * 0.15;

  // Approximate curve with segments
  const points: LatLngExpression[] = [];
  for (let t = 0; t <= 1; t += 0.1) {
    const lat = (1 - t) * (1 - t) * from[0] + 2 * (1 - t) * t * controlLat + t * t * to[0];
    const lng = (1 - t) * (1 - t) * from[1] + 2 * (1 - t) * t * controlLng + t * t * to[1];
    points.push([lat, lng]);
  }
  return points;
}

export function LanguageContactsLayer({
  contacts,
  languageCoords,
  opacity = 0.7,
  onLanguageClick,
  onContactClick,
  selectedContactId,
}: LanguageContactsLayerProps) {
  if (contacts.length === 0) return null;

  // Collect unique language nodes that appear in contacts
  const languageNodes = new Map<string, LanguageCoords>();
  for (const contact of contacts) {
    const src = languageCoords.get(contact.sourceLanguageId);
    const tgt = languageCoords.get(contact.targetLanguageId);
    if (src) languageNodes.set(contact.sourceLanguageId, src);
    if (tgt) languageNodes.set(contact.targetLanguageId, tgt);
  }

  return (
    <>
      {/* Contact edges as curved polylines */}
      {contacts.map((contact) => {
        const src = languageCoords.get(contact.sourceLanguageId);
        const tgt = languageCoords.get(contact.targetLanguageId);
        if (!src || !tgt) return null;

        const isSelected = selectedContactId === contact.id;
        const color = getContactColor(contact.contactType);
        const weight = getIntensityWeight(contact.intensity);
        const positions = getCurvedPositions([src.lat, src.lng], [tgt.lat, tgt.lng]);

        const { phonological = [], lexical = [], grammatical = [] } = contact.featuresTransferred ?? {};
        const taken = [lexical.length > 0 && 'words', phonological.length > 0 && 'sounds', grammatical.length > 0 && 'grammar'].filter(Boolean);

        return (
          <Polyline
            key={contact.id}
            positions={positions}
            pathOptions={{
              color: isSelected ? INTERACTION_COLORS.selectedBorder : color,
              weight: isSelected ? weight + 2 : weight,
              opacity: isSelected ? 1 : opacity,
              dashArray: contact.contactType === 'substrate' ? '8, 4' : undefined,
            }}
            eventHandlers={{
              click: () => onContactClick?.(contact.id),
              mouseover: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({ weight: weight + 2, opacity: 1 });
                }
              },
              mouseout: function (this: Path) {
                if (!isSelected) {
                  this.setStyle({ weight, opacity });
                }
              },
            }}
          >
            <Popup>
              <div className="p-2 min-w-[240px]">
                <h3 className="font-bold text-base mb-1">
                  {src.name} → {tgt.name}
                </h3>
                <div className="space-y-1.5 text-sm">
                  <p className="!my-0 font-medium">{CONTACTS[contact.contactType] ?? 'Borrowed'}</p>
                  <p className="!my-0 text-muted-foreground">{[INTENSITY[contact.intensity], contact.region, plainPeriod(contact.timePeriod)].filter(Boolean).join('. ')}</p>
                  {taken.length > 0 && <p className="!my-0"><span className="text-muted-foreground">What it took: </span>{taken.join('; ')}</p>}
                  {contact.exampleFeatures && <p className="!my-0"><span className="text-muted-foreground">For example: </span>{contact.exampleFeatures}</p>}
                </div>
              </div>
            </Popup>
          </Polyline>
        );
      })}

      {/* Language nodes as circle markers */}
      {Array.from(languageNodes.values()).map((lang) => (
        <CircleMarker
          key={`contact-node-${lang.id}`}
          center={[lang.lat, lang.lng]}
          radius={6}
          pathOptions={{
            color: INTERACTION_COLORS.selectedBorder,
            fillColor: INTERACTION_COLORS.selected,
            fillOpacity: 0.8,
            weight: 2,
          }}
          eventHandlers={{ click: () => onLanguageClick?.(lang.id) }}
        >
          <Tooltip>{lang.name}</Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}

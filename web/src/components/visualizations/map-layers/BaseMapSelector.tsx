import React from 'react';
import { Map } from 'lucide-react';
import { MapPopover } from './MapPopover';
import type { BaseMapId, BaseMapTile } from '../../../lib/visualization/geospatial-types';

interface BaseMapSelectorProps {
  currentBaseMapId: BaseMapId;
  availableMaps: BaseMapTile[];
  onSelect: (id: BaseMapId) => void;
}

export function BaseMapSelector({ currentBaseMapId, availableMaps, onSelect }: BaseMapSelectorProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <MapPopover open={isOpen} onOpenChange={setIsOpen} title="Base Map" button={<><Map className="h-4 w-4 mr-2" />Base Map</>}>
          <div className="space-y-1">
            {availableMaps.map((tile) => (
              <button
                key={tile.id}
                onClick={() => {
                  onSelect(tile.id);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors ${
                  currentBaseMapId === tile.id
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'hover:bg-accent'
                }`}
              >
                <div className="font-medium">{tile.name}</div>
                <div className="text-xs text-muted-foreground">{tile.description}</div>
              </button>
            ))}
          </div>
    </MapPopover>
  );
}

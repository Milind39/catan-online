import type { ResourceType, TerrainType } from '@shared/types';
import { RESOURCE_LABELS } from '@shared/constants';
import { BrickWall, Mountain, ShieldAlert, Trees, Wheat, Wind } from 'lucide-react';

export const RESOURCE_META: Record<
  ResourceType,
  { color: string; bg: string; short: string; label: string }
> = {
  lumber: { color: '#4ade80', bg: '#14532d', short: 'LUM', label: RESOURCE_LABELS.lumber },
  brick: { color: '#fb923c', bg: '#7c2d12', short: 'BRK', label: RESOURCE_LABELS.brick },
  wool: { color: '#bef264', bg: '#365314', short: 'WOL', label: RESOURCE_LABELS.wool },
  grain: { color: '#facc15', bg: '#713f12', short: 'GRN', label: RESOURCE_LABELS.grain },
  ore: { color: '#cbd5e1', bg: '#334155', short: 'ORE', label: RESOURCE_LABELS.ore },
};

export function ResourceIcon({
  type,
  size = 16,
}: {
  type: TerrainType;
  size?: number;
}) {
  switch (type) {
    case 'lumber':
      return <Trees size={size} color="#4ade80" aria-hidden="true" />;
    case 'brick':
      return <BrickWall size={size} color="#fb923c" aria-hidden="true" />;
    case 'wool':
      return <Wind size={size} color="#bef264" aria-hidden="true" />;
    case 'grain':
      return <Wheat size={size} color="#facc15" aria-hidden="true" />;
    case 'ore':
      return <Mountain size={size} color="#cbd5e1" aria-hidden="true" />;
    case 'desert':
      return <ShieldAlert size={size} color="#fcd34d" aria-hidden="true" />;
  }
}

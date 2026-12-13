import type { DevCardType, PlayerColor, PortType, ResourceMap, ResourceType, TerrainType } from './types.js';

export const RESOURCES: readonly ResourceType[] = [
  'lumber',
  'brick',
  'wool',
  'grain',
  'ore',
] as const;

export const RESOURCE_LABELS: Record<ResourceType, string> = {
  lumber: 'Lumber',
  brick: 'Brick',
  wool: 'Wool',
  grain: 'Grain',
  ore: 'Ore',
};

export const TERRAIN_LABELS: Record<TerrainType, string> = {
  lumber: 'Forest',
  brick: 'Hills',
  wool: 'Pasture',
  grain: 'Fields',
  ore: 'Mountains',
  desert: 'Desert',
};

export const PLAYER_COLORS: readonly PlayerColor[] = ['red', 'blue', 'orange', 'white'] as const;

export const PLAYER_COLOR_HEX: Record<PlayerColor, { fill: string; stroke: string; text: string; name: string }> = {
  red: { fill: '#d63a35', stroke: '#7f1d1d', text: '#ffffff', name: 'Crimson' },
  blue: { fill: '#2563eb', stroke: '#1e3a8a', text: '#ffffff', name: 'Cobalt' },
  orange: { fill: '#ea580c', stroke: '#7c2d12', text: '#ffffff', name: 'Amber' },
  white: { fill: '#f8fafc', stroke: '#334155', text: '#0f172a', name: 'Ivory' },
};

export const TERRAIN_POOL: readonly TerrainType[] = [
  'lumber', 'lumber', 'lumber', 'lumber',
  'wool', 'wool', 'wool', 'wool',
  'grain', 'grain', 'grain', 'grain',
  'brick', 'brick', 'brick',
  'ore', 'ore', 'ore',
  'desert',
];

export const NUMBER_TOKENS: readonly number[] = [
  2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12,
];

export const PORT_TYPES_POOL: readonly PortType[] = [
  'generic', 'generic', 'generic', 'generic',
  'lumber', 'brick', 'wool', 'grain', 'ore',
];

export const DEV_CARD_DECK_COUNTS: Record<DevCardType, number> = {
  knight: 14,
  victoryPoint: 5,
  roadBuilding: 2,
  yearOfPlenty: 2,
  monopoly: 2,
};

export const DEV_CARD_LABELS: Record<DevCardType, { name: string; description: string }> = {
  knight: {
    name: 'Knight',
    description: 'Move the Robber to a new hex and steal 1 random resource from an adjacent opponent.',
  },
  victoryPoint: {
    name: 'Victory Point',
    description: 'Grants +1 hidden Victory Point toward winning on your turn.',
  },
  roadBuilding: {
    name: 'Road Building',
    description: 'Place 2 roads for free (subject to legal placement and piece limits).',
  },
  yearOfPlenty: {
    name: 'Year of Plenty',
    description: 'Take any 2 resource cards of your choice from the bank.',
  },
  monopoly: {
    name: 'Monopoly',
    description: 'Choose 1 resource type; every opponent must give you all of theirs.',
  },
};

export const BUILD_COSTS = {
  road: { lumber: 1, brick: 1, wool: 0, grain: 0, ore: 0 },
  settlement: { lumber: 1, brick: 1, wool: 1, grain: 1, ore: 0 },
  city: { lumber: 0, brick: 0, wool: 0, grain: 2, ore: 3 },
  devCard: { lumber: 0, brick: 0, wool: 1, grain: 1, ore: 1 },
} as const satisfies Record<string, ResourceMap>;

export const MAX_PIECES = {
  settlements: 5,
  cities: 4,
  roads: 15,
} as const;

export const INITIAL_BANK_COUNT = 19;

export function emptyResourceMap(): ResourceMap {
  return { lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0 };
}

export function fullBankResourceMap(): ResourceMap {
  return {
    lumber: INITIAL_BANK_COUNT,
    brick: INITIAL_BANK_COUNT,
    wool: INITIAL_BANK_COUNT,
    grain: INITIAL_BANK_COUNT,
    ore: INITIAL_BANK_COUNT,
  };
}

export function totalResources(map: ResourceMap): number {
  return map.lumber + map.brick + map.wool + map.grain + map.ore;
}

export function hasResources(hand: ResourceMap, cost: ResourceMap): boolean {
  return RESOURCES.every((r) => hand[r] >= cost[r]);
}

export function addResources(target: ResourceMap, delta: Partial<ResourceMap>): ResourceMap {
  return {
    lumber: target.lumber + (delta.lumber ?? 0),
    brick: target.brick + (delta.brick ?? 0),
    wool: target.wool + (delta.wool ?? 0),
    grain: target.grain + (delta.grain ?? 0),
    ore: target.ore + (delta.ore ?? 0),
  };
}

export function subtractResources(target: ResourceMap, cost: Partial<ResourceMap>): ResourceMap {
  return {
    lumber: target.lumber - (cost.lumber ?? 0),
    brick: target.brick - (cost.brick ?? 0),
    wool: target.wool - (cost.wool ?? 0),
    grain: target.grain - (cost.grain ?? 0),
    ore: target.ore - (cost.ore ?? 0),
  };
}

export function pipCount(token: number | null): number {
  if (token === null) return 0;
  return 6 - Math.abs(7 - token);
}

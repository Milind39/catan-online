import type { BoardState, Building, ResourceType } from './types.js';

export function getLegalSetupSettlementVertices(
  board: BoardState,
  vertexBuildings: Record<number, Building>
): number[] {
  const legal: number[] = [];
  for (const v of board.vertices) {
    if (vertexBuildings[v.id]) continue;
    const hasAdjacentBuilding = v.neighborVertexIds.some((nid) => Boolean(vertexBuildings[nid]));
    if (!hasAdjacentBuilding) {
      legal.push(v.id);
    }
  }
  return legal;
}

export function getLegalSetupRoadEdges(
  board: BoardState,
  edgeRoads: Record<number, string>,
  settlementVertexId: number
): number[] {
  const vertex = board.vertices[settlementVertexId];
  if (!vertex) return [];
  return vertex.edgeIds.filter((eid) => !edgeRoads[eid]);
}

export function getLegalRoadEdges(
  board: BoardState,
  vertexBuildings: Record<number, Building>,
  edgeRoads: Record<number, string>,
  playerId: string
): number[] {
  const legal: number[] = [];
  for (const edge of board.edges) {
    if (edgeRoads[edge.id]) continue;
    const endpoints = [edge.v1, edge.v2];
    const connected = endpoints.some((vid) => {
      const building = vertexBuildings[vid];
      if (building) {
        return building.playerId === playerId;
      }
      // Open vertex: connected if player owns another edge touching this vertex
      return board.vertices[vid].edgeIds.some((eid) => edgeRoads[eid] === playerId);
    });
    if (connected) {
      legal.push(edge.id);
    }
  }
  return legal;
}

export function getLegalSettlementVertices(
  board: BoardState,
  vertexBuildings: Record<number, Building>,
  edgeRoads: Record<number, string>,
  playerId: string
): number[] {
  const legal: number[] = [];
  for (const v of board.vertices) {
    if (vertexBuildings[v.id]) continue;
    if (v.neighborVertexIds.some((nid) => Boolean(vertexBuildings[nid]))) continue;
    const touchesOwnRoad = v.edgeIds.some((eid) => edgeRoads[eid] === playerId);
    if (touchesOwnRoad) {
      legal.push(v.id);
    }
  }
  return legal;
}

export function getLegalCityVertices(
  vertexBuildings: Record<number, Building>,
  playerId: string
): number[] {
  const legal: number[] = [];
  for (const [vidStr, building] of Object.entries(vertexBuildings)) {
    if (building.playerId === playerId && building.type === 'settlement') {
      legal.push(Number(vidStr));
    }
  }
  return legal;
}

export function computeLongestRoadForPlayer(
  board: BoardState,
  vertexBuildings: Record<number, Building>,
  edgeRoads: Record<number, string>,
  playerId: string
): number {
  const playerEdgeIds = new Set<number>();
  const activeVertices = new Set<number>();

  for (const [eidStr, owner] of Object.entries(edgeRoads)) {
    if (owner !== playerId) continue;
    const eid = Number(eidStr);
    playerEdgeIds.add(eid);
    const edge = board.edges[eid];
    activeVertices.add(edge.v1);
    activeVertices.add(edge.v2);
  }

  if (playerEdgeIds.size === 0) return 0;

  let best = 0;
  const usedEdges = new Set<number>();

  function dfs(vertexId: number, length: number, isStart: boolean): void {
    if (length > best) best = length;

    // If we arrived at a vertex occupied by an opponent, we cannot continue past it
    const building = vertexBuildings[vertexId];
    if (!isStart && building && building.playerId !== playerId) {
      return;
    }

    const vertex = board.vertices[vertexId];
    for (const eid of vertex.edgeIds) {
      if (!playerEdgeIds.has(eid) || usedEdges.has(eid)) continue;
      const edge = board.edges[eid];
      const nextVertex = edge.v1 === vertexId ? edge.v2 : edge.v1;
      usedEdges.add(eid);
      dfs(nextVertex, length + 1, false);
      usedEdges.delete(eid);
    }
  }

  for (const startVertex of activeVertices) {
    dfs(startVertex, 0, true);
  }

  return best;
}

export function getBestMaritimeRatio(
  board: BoardState,
  vertexBuildings: Record<number, Building>,
  playerId: string,
  resource: ResourceType
): 2 | 3 | 4 {
  let best: 2 | 3 | 4 = 4;
  for (const [vidStr, building] of Object.entries(vertexBuildings)) {
    if (building.playerId !== playerId) continue;
    const vertex = board.vertices[Number(vidStr)];
    if (!vertex?.port) continue;
    if (vertex.port === resource) return 2;
    if (vertex.port === 'generic') best = 3;
  }
  return best;
}

export function getStealCandidateIds(
  board: BoardState,
  vertexBuildings: Record<number, Building>,
  playerResourceCounts: Record<string, number>,
  hexId: number,
  thiefPlayerId: string
): string[] {
  const candidates = new Set<string>();
  for (const v of board.vertices) {
    if (!v.hexIds.includes(hexId)) continue;
    const building = vertexBuildings[v.id];
    if (!building) continue;
    if (building.playerId === thiefPlayerId) continue;
    if ((playerResourceCounts[building.playerId] ?? 0) > 0) {
      candidates.add(building.playerId);
    }
  }
  return Array.from(candidates);
}

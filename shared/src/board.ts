import { NUMBER_TOKENS, PORT_TYPES_POOL, TERRAIN_POOL } from './constants.js';
import type { BoardState, Edge, HexTile, Port, PortType, TerrainType, Vertex } from './types.js';

export const HEX_SIZE = 60;
const SQRT3 = Math.sqrt(3);

export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function axialCoordsRadius2(): Array<{ q: number; r: number }> {
  const coords: Array<{ q: number; r: number }> = [];
  for (let r = -2; r <= 2; r++) {
    const q1 = Math.max(-2, -r - 2);
    const q2 = Math.min(2, -r + 2);
    for (let q = q1; q <= q2; q++) {
      coords.push({ q, r });
    }
  }
  return coords;
}

function hexCenter(q: number, r: number): { x: number; y: number } {
  return {
    x: Number((HEX_SIZE * SQRT3 * (q + r / 2)).toFixed(3)),
    y: Number((HEX_SIZE * 1.5 * r).toFixed(3)),
  };
}

function hexCorners(cx: number, cy: number): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({
      x: Number((cx + HEX_SIZE * Math.cos(angle)).toFixed(3)),
      y: Number((cy + HEX_SIZE * Math.sin(angle)).toFixed(3)),
    });
  }
  return pts;
}

function vertexKey(x: number, y: number): string {
  return `${Math.round(x * 10)}:${Math.round(y * 10)}`;
}

function areHexesAdjacent(a: { q: number; r: number }, b: { q: number; r: number }): boolean {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2 === 1;
}

function assignBalancedTokens(
  hexCoords: Array<{ q: number; r: number }>,
  terrains: TerrainType[],
  rng: () => number
): Array<number | null> {
  const nonDesertIndices = terrains
    .map((t, idx) => (t !== 'desert' ? idx : -1))
    .filter((idx) => idx !== -1);

  for (let attempt = 0; attempt < 400; attempt++) {
    const shuffledTokens = shuffle(NUMBER_TOKENS, rng);
    const result: Array<number | null> = new Array(hexCoords.length).fill(null);
    nonDesertIndices.forEach((hexIdx, pos) => {
      result[hexIdx] = shuffledTokens[pos];
    });

    // Enforce Catan rule: 6 and 8 cannot be adjacent to each other
    let valid = true;
    for (let i = 0; i < hexCoords.length && valid; i++) {
      const ti = result[i];
      if (ti !== 6 && ti !== 8) continue;
      for (let j = i + 1; j < hexCoords.length; j++) {
        const tj = result[j];
        if ((tj === 6 || tj === 8) && areHexesAdjacent(hexCoords[i], hexCoords[j])) {
          valid = false;
          break;
        }
      }
    }
    if (valid) return result;
  }

  // Fallback (guaranteed reachable within 400 attempts in practice)
  const fallbackTokens = shuffle(NUMBER_TOKENS, rng);
  const result: Array<number | null> = new Array(hexCoords.length).fill(null);
  nonDesertIndices.forEach((hexIdx, pos) => {
    result[hexIdx] = fallbackTokens[pos];
  });
  return result;
}

export function generateBoard(rng: () => number = Math.random): BoardState {
  const coords = axialCoordsRadius2();
  const terrains = shuffle(TERRAIN_POOL, rng);
  const tokens = assignBalancedTokens(coords, terrains, rng);

  const hexes: HexTile[] = coords.map((c, id) => {
    const { x, y } = hexCenter(c.q, c.r);
    return {
      id,
      q: c.q,
      r: c.r,
      x,
      y,
      terrain: terrains[id],
      numberToken: tokens[id],
    };
  });

  const vertexMap = new Map<string, Vertex>();
  const vertices: Vertex[] = [];
  const edgeMap = new Map<string, Edge>();
  const edges: Edge[] = [];

  for (const hex of hexes) {
    const corners = hexCorners(hex.x, hex.y);
    const hexVertexIds: number[] = [];

    for (const pt of corners) {
      const key = vertexKey(pt.x, pt.y);
      let v = vertexMap.get(key);
      if (!v) {
        v = {
          id: vertices.length,
          x: pt.x,
          y: pt.y,
          hexIds: [],
          neighborVertexIds: [],
          edgeIds: [],
          port: null,
        };
        vertexMap.set(key, v);
        vertices.push(v);
      }
      if (!v.hexIds.includes(hex.id)) {
        v.hexIds.push(hex.id);
      }
      hexVertexIds.push(v.id);
    }

    for (let i = 0; i < 6; i++) {
      const a = hexVertexIds[i];
      const b = hexVertexIds[(i + 1) % 6];
      const v1 = Math.min(a, b);
      const v2 = Math.max(a, b);
      const eKey = `${v1}-${v2}`;
      let edge = edgeMap.get(eKey);
      if (!edge) {
        const va = vertices[v1];
        const vb = vertices[v2];
        edge = {
          id: edges.length,
          v1,
          v2,
          hexIds: [],
          x1: va.x,
          y1: va.y,
          x2: vb.x,
          y2: vb.y,
          isCoastal: false,
        };
        edgeMap.set(eKey, edge);
        edges.push(edge);

        va.neighborVertexIds.push(v2);
        vb.neighborVertexIds.push(v1);
        va.edgeIds.push(edge.id);
        vb.edgeIds.push(edge.id);
      }
      if (!edge.hexIds.includes(hex.id)) {
        edge.hexIds.push(hex.id);
      }
    }
  }

  const coastalEdges: Edge[] = [];
  for (const edge of edges) {
    edge.isCoastal = edge.hexIds.length === 1;
    if (edge.isCoastal) {
      coastalEdges.push(edge);
    }
  }

  // Sort coastal edges clockwise around board center (0, 0)
  coastalEdges.sort((a, b) => {
    const angA = Math.atan2((a.y1 + a.y2) / 2, (a.x1 + a.x2) / 2);
    const angB = Math.atan2((b.y1 + b.y2) / 2, (b.x1 + b.x2) / 2);
    return angA - angB;
  });

  // 9 ports spaced evenly around the 30 coastal edges (no shared vertices)
  const portSlotIndices = [0, 3, 6, 10, 13, 16, 20, 23, 26];
  const shuffledPorts: PortType[] = shuffle(PORT_TYPES_POOL, rng);
  const ports: Port[] = portSlotIndices.map((slotIdx, idx) => {
    const edge = coastalEdges[slotIdx % coastalEdges.length];
    const type = shuffledPorts[idx];
    const mx = (edge.x1 + edge.x2) / 2;
    const my = (edge.y1 + edge.y2) / 2;
    const len = Math.hypot(mx, my) || 1;
    const push = 42;
    const px = Number((mx + (mx / len) * push).toFixed(2));
    const py = Number((my + (my / len) * push).toFixed(2));

    vertices[edge.v1].port = type;
    vertices[edge.v2].port = type;

    return {
      id: idx,
      type,
      edgeId: edge.id,
      vertexIds: [edge.v1, edge.v2],
      x: px,
      y: py,
      mx: Number(mx.toFixed(2)),
      my: Number(my.toFixed(2)),
    };
  });

  const desertHex = hexes.find((h) => h.terrain === 'desert') ?? hexes[0];

  return {
    hexes,
    vertices,
    edges,
    ports,
    robberHexId: desertHex.id,
  };
}

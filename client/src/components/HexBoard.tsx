import type { KeyboardEvent } from 'react';
import { HEX_SIZE } from '@shared/board';
import { PLAYER_COLOR_HEX, TERRAIN_LABELS, pipCount } from '@shared/constants';
import {
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getLegalSettlementVertices,
} from '@shared/rules';
import type { ClientGameView, TerrainType } from '@shared/types';
import { RESOURCE_META } from './ResourceIcon';

export type BuildTool = 'none' | 'road' | 'settlement' | 'city';

interface HexBoardProps {
  game: ClientGameView;
  buildTool: BuildTool;
  onPlaceSetupSettlement: (vertexId: number) => void;
  onPlaceSetupRoad: (edgeId: number) => void;
  onBuildRoad: (edgeId: number) => void;
  onBuildSettlement: (vertexId: number) => void;
  onBuildCity: (vertexId: number) => void;
  onMoveRobber: (hexId: number) => void;
}

const TERRAIN_PALETTE: Record<TerrainType, { fill: string; accent: string; stroke: string }> = {
  lumber: { fill: '#1f5438', accent: '#2c754d', stroke: '#133523' },
  brick: { fill: '#9f4726', accent: '#c05b34', stroke: '#642a14' },
  wool: { fill: '#578734', accent: '#71a847', stroke: '#375820' },
  grain: { fill: '#b88b23', accent: '#d9a734', stroke: '#765712' },
  ore: { fill: '#505e6f', accent: '#6b7c90', stroke: '#313a46' },
  desert: { fill: '#c4a26a', accent: '#d8b780', stroke: '#876d43' },
};

function hexPolygonPoints(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

function handleSvgKey(e: KeyboardEvent<SVGGElement>, action: () => void): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

export function HexBoard({
  game,
  buildTool,
  onPlaceSetupSettlement,
  onPlaceSetupRoad,
  onBuildRoad,
  onBuildSettlement,
  onBuildCity,
  onMoveRobber,
}: HexBoardProps) {
  const activePlayer = game.players[game.currentTurnIndex];
  const isMyTurn = activePlayer?.id === game.myPlayerId;
  const playerMap = new Map(game.players.map((p) => [p.id, p]));

  const isSetupSettlement = isMyTurn && game.phase === 'setup_settlement';
  const isSetupRoad = isMyTurn && game.phase === 'setup_road';
  const isRoadBuilding = isMyTurn && game.phase === 'road_building';
  const isMoveRobber = isMyTurn && game.phase === 'move_robber';
  const isMain = isMyTurn && game.phase === 'main';

  const legalVertexIds = new Set<number>();
  const legalEdgeIds = new Set<number>();

  if (isSetupSettlement) {
    getLegalSetupSettlementVertices(game.board, game.vertexBuildings).forEach((id) =>
      legalVertexIds.add(id)
    );
  } else if (isSetupRoad && game.lastSetupSettlementVertexId !== null) {
    getLegalSetupRoadEdges(game.board, game.edgeRoads, game.lastSetupSettlementVertexId).forEach((id) =>
      legalEdgeIds.add(id)
    );
  } else if (isRoadBuilding) {
    getLegalRoadEdges(game.board, game.vertexBuildings, game.edgeRoads, game.myPlayerId).forEach((id) =>
      legalEdgeIds.add(id)
    );
  } else if (isMain) {
    if (buildTool === 'road') {
      getLegalRoadEdges(game.board, game.vertexBuildings, game.edgeRoads, game.myPlayerId).forEach((id) =>
        legalEdgeIds.add(id)
      );
    } else if (buildTool === 'settlement') {
      getLegalSettlementVertices(
        game.board,
        game.vertexBuildings,
        game.edgeRoads,
        game.myPlayerId
      ).forEach((id) => legalVertexIds.add(id));
    } else if (buildTool === 'city') {
      getLegalCityVertices(game.vertexBuildings, game.myPlayerId).forEach((id) =>
        legalVertexIds.add(id)
      );
    }
  }

  function handleVertexClick(vid: number): void {
    if (isSetupSettlement) onPlaceSetupSettlement(vid);
    else if (isMain && buildTool === 'settlement') onBuildSettlement(vid);
    else if (isMain && buildTool === 'city') onBuildCity(vid);
  }

  function handleEdgeClick(eid: number): void {
    if (isSetupRoad) onPlaceSetupRoad(eid);
    else if (isRoadBuilding || (isMain && buildTool === 'road')) onBuildRoad(eid);
  }

  return (
    <div className="board-frame">
      <svg
        className="board-svg"
        viewBox="-345 -305 690 610"
        role="img"
        aria-label="Catan island game board"
      >
        <defs>
          <radialGradient id="island-glow" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#081c2b" stopOpacity="0" />
          </radialGradient>
          <filter id="piece-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#000000" floodOpacity="0.65" />
          </filter>
        </defs>

        {/* Subtle sea aura behind the island */}
        <circle cx="0" cy="0" r="295" fill="url(#island-glow)" />

        {/* Coastal frame ring */}
        <polygon
          points={hexPolygonPoints(0, 0, 266)}
          fill="#d2b47c"
          fillOpacity="0.16"
          stroke="#e5c88e"
          strokeOpacity="0.28"
          strokeWidth="2"
        />

        {/* Ports (drawn under vertices) */}
        <g aria-label="Coastal harbors">
          {game.board.ports.map((port) => {
            const v1 = game.board.vertices[port.vertexIds[0]];
            const v2 = game.board.vertices[port.vertexIds[1]];
            const badgeBg = port.type === 'generic' ? '#1e293b' : RESOURCE_META[port.type].bg;
            const badgeBorder = port.type === 'generic' ? '#e2e8f0' : RESOURCE_META[port.type].color;
            const label = port.type === 'generic' ? '3:1' : '2:1';
            const sub = port.type === 'generic' ? 'ANY' : RESOURCE_META[port.type].short;

            return (
              <g key={port.id}>
                <line
                  x1={v1.x}
                  y1={v1.y}
                  x2={port.x}
                  y2={port.y}
                  stroke="#d9b37c"
                  strokeWidth="3.5"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
                <line
                  x1={v2.x}
                  y1={v2.y}
                  x2={port.x}
                  y2={port.y}
                  stroke="#d9b37c"
                  strokeWidth="3.5"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
                <circle
                  cx={port.x}
                  cy={port.y}
                  r="19"
                  fill={badgeBg}
                  stroke={badgeBorder}
                  strokeWidth="2.2"
                  filter="url(#piece-shadow)"
                />
                <text
                  x={port.x}
                  y={port.y - 2}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10.5"
                  fontWeight="800"
                >
                  {label}
                </text>
                <text
                  x={port.x}
                  y={port.y + 9}
                  textAnchor="middle"
                  fill={badgeBorder}
                  fontSize="8.5"
                  fontWeight="700"
                >
                  {sub}
                </text>
              </g>
            );
          })}
        </g>

        {/* Hex Terrain Tiles */}
        <g aria-label="Terrain hexes">
          {game.board.hexes.map((hex) => {
            const pal = TERRAIN_PALETTE[hex.terrain];
            const isRobberHere = game.board.robberHexId === hex.id;
            const canMoveRobberHere = isMoveRobber && !isRobberHere;
            const pips = pipCount(hex.numberToken);
            const isHot = hex.numberToken === 6 || hex.numberToken === 8;

            return (
              <g
                key={hex.id}
                className={canMoveRobberHere ? 'svg-hit-target' : undefined}
                role={canMoveRobberHere ? 'button' : undefined}
                tabIndex={canMoveRobberHere ? 0 : undefined}
                aria-label={
                  canMoveRobberHere
                    ? `Move robber to ${TERRAIN_LABELS[hex.terrain]} ${hex.numberToken ?? ''}`
                    : undefined
                }
                onClick={canMoveRobberHere ? () => onMoveRobber(hex.id) : undefined}
                onKeyDown={
                  canMoveRobberHere
                    ? (e) => handleSvgKey(e, () => onMoveRobber(hex.id))
                    : undefined
                }
              >
                <polygon
                  points={hexPolygonPoints(hex.x, hex.y, HEX_SIZE - 1)}
                  fill={pal.fill}
                  stroke={canMoveRobberHere ? '#f87171' : pal.stroke}
                  strokeWidth={canMoveRobberHere ? 3 : 2.5}
                />
                <polygon
                  points={hexPolygonPoints(hex.x, hex.y, HEX_SIZE - 7)}
                  fill="none"
                  stroke={pal.accent}
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                />

                {/* Terrain Label */}
                <text
                  x={hex.x}
                  y={hex.y - 25}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fillOpacity="0.88"
                  fontSize="9.5"
                  fontWeight="700"
                  letterSpacing="0.06em"
                >
                  {TERRAIN_LABELS[hex.terrain].toUpperCase()}
                </text>

                {/* Number Token */}
                {hex.numberToken !== null && (
                  <g opacity={isRobberHere ? 0.38 : 1}>
                    <circle
                      cx={hex.x}
                      cy={hex.y + 4}
                      r="17"
                      fill="#fbf4e4"
                      stroke="#785e36"
                      strokeWidth="1.8"
                      filter="url(#piece-shadow)"
                    />
                    <text
                      x={hex.x}
                      y={hex.y + 7}
                      textAnchor="middle"
                      fill={isHot ? '#b91c1c' : '#1e293b'}
                      fontSize="14.5"
                      fontWeight="800"
                    >
                      {hex.numberToken}
                    </text>
                    <text
                      x={hex.x}
                      y={hex.y + 16.5}
                      textAnchor="middle"
                      fill={isHot ? '#b91c1c' : '#475569'}
                      fontSize="7.5"
                      letterSpacing="0.5"
                    >
                      {'•'.repeat(pips)}
                    </text>
                  </g>
                )}

                {/* Robber Pawn */}
                {isRobberHere && (
                  <g transform={`translate(${hex.x}, ${hex.y + 6})`} filter="url(#piece-shadow)">
                    <ellipse cx="0" cy="14" rx="12" ry="5" fill="#0f172a" stroke="#f87171" strokeWidth="1.5" />
                    <path
                      d="M -8 12 L -5 -4 Q 0 -10 5 -4 L 8 12 Z"
                      fill="#1e293b"
                      stroke="#f87171"
                      strokeWidth="1.5"
                    />
                    <circle cx="0" cy="-10" r="6.5" fill="#1e293b" stroke="#f87171" strokeWidth="1.5" />
                    <text x="0" y="-7.5" textAnchor="middle" fill="#fca5a5" fontSize="8" fontWeight="800">
                      R
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>

        {/* Roads & Legal Road Targets */}
        <g aria-label="Roads">
          {game.board.edges.map((edge) => {
            const ownerId = game.edgeRoads[edge.id];
            const owner = ownerId ? playerMap.get(ownerId) : undefined;
            const isLegal = legalEdgeIds.has(edge.id);

            if (owner) {
              const colors = PLAYER_COLOR_HEX[owner.color];
              return (
                <g key={edge.id} filter="url(#piece-shadow)">
                  <line
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    stroke={colors.stroke}
                    strokeWidth="10"
                    strokeLinecap="round"
                  />
                  <line
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    stroke={colors.fill}
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                </g>
              );
            }

            if (!isLegal) return null;

            return (
              <g
                key={edge.id}
                className="svg-hit-target"
                role="button"
                tabIndex={0}
                aria-label={`Build road on edge ${edge.id}`}
                onClick={() => handleEdgeClick(edge.id)}
                onKeyDown={(e) => handleSvgKey(e, () => handleEdgeClick(edge.id))}
              >
                <line
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke="transparent"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
                <line
                  className="legal-pulse"
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke="#fde047"
                  strokeWidth="6"
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </g>

        {/* Settlements, Cities & Legal Vertex Targets */}
        <g aria-label="Settlements and cities">
          {game.board.vertices.map((vertex) => {
            const building = game.vertexBuildings[vertex.id];
            const isLegal = legalVertexIds.has(vertex.id);

            if (building) {
              const owner = playerMap.get(building.playerId);
              const colors = owner
                ? PLAYER_COLOR_HEX[owner.color]
                : { fill: '#94a3b8', stroke: '#0f172a', text: '#000', name: 'Unknown' };

              if (building.type === 'settlement') {
                return (
                  <g
                    key={vertex.id}
                    transform={`translate(${vertex.x}, ${vertex.y})`}
                    className={isLegal ? 'svg-hit-target' : undefined}
                    role={isLegal ? 'button' : undefined}
                    tabIndex={isLegal ? 0 : undefined}
                    aria-label={isLegal ? `Upgrade settlement at vertex ${vertex.id} to city` : undefined}
                    onClick={isLegal ? () => handleVertexClick(vertex.id) : undefined}
                    onKeyDown={
                      isLegal ? (e) => handleSvgKey(e, () => handleVertexClick(vertex.id)) : undefined
                    }
                    filter="url(#piece-shadow)"
                  >
                    {isLegal && (
                      <circle className="legal-pulse" cx="0" cy="0" r="15" fill="rgba(250, 204, 21, 0.35)" stroke="#fde047" strokeWidth="2.5" />
                    )}
                    <polygon
                      points="0,-10 9,-2 9,9 -9,9 -9,-2"
                      fill={colors.fill}
                      stroke={colors.stroke}
                      strokeWidth="2.2"
                    />
                  </g>
                );
              }

              // City shape
              return (
                <g
                  key={vertex.id}
                  transform={`translate(${vertex.x}, ${vertex.y})`}
                  filter="url(#piece-shadow)"
                >
                  <polygon
                    points="-12,10 -12,-2 -5,-2 -5,-11 3,-11 3,-4 12,-4 12,10"
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth="2.4"
                  />
                </g>
              );
            }

            if (!isLegal) return null;

            return (
              <g
                key={vertex.id}
                transform={`translate(${vertex.x}, ${vertex.y})`}
                className="svg-hit-target"
                role="button"
                tabIndex={0}
                aria-label={`Place settlement at intersection ${vertex.id}`}
                onClick={() => handleVertexClick(vertex.id)}
                onKeyDown={(e) => handleSvgKey(e, () => handleVertexClick(vertex.id))}
              >
                <circle cx="0" cy="0" r="15" fill="transparent" />
                <circle
                  className="legal-pulse"
                  cx="0"
                  cy="0"
                  r="8.5"
                  fill="rgba(250, 204, 21, 0.45)"
                  stroke="#fef08a"
                  strokeWidth="2.5"
                />
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

import {
  BUILD_COSTS,
  RESOURCES,
  emptyResourceMap,
  hasResources,
  pipCount,
  totalResources,
} from '../../shared/src/constants.js';
import {
  getBestMaritimeRatio,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalSettlementVertices,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
} from '../../shared/src/rules.js';
import type { ResourceMap, ResourceType } from '../../shared/src/types.js';
import {
  type InternalGameState,
  type InternalPlayer,
  buildCity,
  buildRoad,
  buildSettlement,
  buyDevCard,
  calculatePlayerPoints,
  discardResources,
  endTurn,
  getActivePlayer,
  maritimeTrade,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playKnight,
  playMonopoly,
  playRoadBuilding,
  playYearOfPlenty,
  respondToTrade,
  rollDice,
  stealResource,
} from './engine.js';

function scoreVertex(state: InternalGameState, vertexId: number): number {
  const vertex = state.board.vertices[vertexId];
  let score = 0;
  const seenTerrains = new Set<string>();
  for (const hexId of vertex.hexIds) {
    const hex = state.board.hexes[hexId];
    score += pipCount(hex.numberToken);
    if (hex.terrain !== 'desert') {
      seenTerrains.add(hex.terrain);
      if (hex.terrain === 'ore' || hex.terrain === 'grain') score += 0.6;
      if (hex.terrain === 'brick' || hex.terrain === 'lumber') score += 0.4;
    }
  }
  score += seenTerrains.size * 1.5;
  if (vertex.port) score += 1.5;
  return score;
}

function chooseBestSetupSettlement(state: InternalGameState): number {
  const legal = getLegalSetupSettlementVertices(state.board, state.vertexBuildings);
  let bestId = legal[0];
  let bestScore = -Infinity;
  for (const vid of legal) {
    const s = scoreVertex(state, vid);
    if (s > bestScore) {
      bestScore = s;
      bestId = vid;
    }
  }
  return bestId;
}

function chooseBestSetupRoad(state: InternalGameState, settlementVertexId: number): number {
  const legal = getLegalSetupRoadEdges(state.board, state.edgeRoads, settlementVertexId);
  let bestEdge = legal[0];
  let bestScore = -Infinity;
  for (const eid of legal) {
    const edge = state.board.edges[eid];
    const otherV = edge.v1 === settlementVertexId ? edge.v2 : edge.v1;
    const neighborVertices = state.board.vertices[otherV].neighborVertexIds;
    let s = 0;
    for (const nv of neighborVertices) {
      if (
        !state.vertexBuildings[nv] &&
        !state.board.vertices[nv].neighborVertexIds.some((nnv) => Boolean(state.vertexBuildings[nnv]))
      ) {
        s = Math.max(s, scoreVertex(state, nv));
      }
    }
    if (s > bestScore) {
      bestScore = s;
      bestEdge = eid;
    }
  }
  return bestEdge;
}

function chooseBestRobberHex(state: InternalGameState, bot: InternalPlayer): number {
  let bestHexId = state.board.hexes.find((h) => h.id !== state.board.robberHexId)?.id ?? 0;
  let bestScore = -Infinity;

  for (const hex of state.board.hexes) {
    if (hex.id === state.board.robberHexId) continue;
    let score = pipCount(hex.numberToken);
    let touchesSelf = false;
    let enemyWeight = 0;

    for (const v of state.board.vertices) {
      if (!v.hexIds.includes(hex.id)) continue;
      const b = state.vertexBuildings[v.id];
      if (!b) continue;
      if (b.playerId === bot.id) {
        touchesSelf = true;
      } else {
        const enemy = state.players.find((p) => p.id === b.playerId);
        const vp = enemy ? calculatePlayerPoints(state, enemy).publicVP : 2;
        const mult = b.type === 'city' ? 2 : 1;
        enemyWeight += mult * (1 + vp * 0.4) + (enemy && totalResources(enemy.resources) > 0 ? 2 : 0);
      }
    }

    if (touchesSelf) score -= 25;
    score += enemyWeight;
    if (score > bestScore) {
      bestScore = score;
      bestHexId = hex.id;
    }
  }

  return bestHexId;
}

function chooseDiscardMap(player: InternalPlayer): ResourceMap {
  const discard = emptyResourceMap();
  let remaining = player.mustDiscardCount;
  // Discard from largest resource stacks first
  while (remaining > 0) {
    let maxRes: ResourceType = 'lumber';
    let maxVal = -1;
    for (const r of RESOURCES) {
      const available = player.resources[r] - discard[r];
      if (available > maxVal) {
        maxVal = available;
        maxRes = r;
      }
    }
    if (maxVal <= 0) break;
    discard[maxRes] += 1;
    remaining -= 1;
  }
  return discard;
}

function isRobberHurtingBot(state: InternalGameState, botId: string): boolean {
  const hexId = state.board.robberHexId;
  return state.board.vertices.some(
    (v) => v.hexIds.includes(hexId) && state.vertexBuildings[v.id]?.playerId === botId
  );
}

function tryBotMaritimeTrade(state: InternalGameState, bot: InternalPlayer): boolean {
  // Check if trading 1 excess resource completes City, Settlement, or Road
  const goals = [BUILD_COSTS.city, BUILD_COSTS.settlement, BUILD_COSTS.road];
  for (const goal of goals) {
    const missing: ResourceType[] = [];
    for (const r of RESOURCES) {
      if (bot.resources[r] < goal[r]) missing.push(r);
    }
    if (missing.length !== 1) continue;
    const needed = missing[0];
    if (goal[needed] - bot.resources[needed] !== 1 || state.bank[needed] < 1) continue;

    for (const give of RESOURCES) {
      if (give === needed) continue;
      const ratio = getBestMaritimeRatio(state.board, state.vertexBuildings, bot.id, give);
      if (bot.resources[give] - goal[give] >= ratio) {
        maritimeTrade(state, bot.id, give, needed, ratio);
        return true;
      }
    }
  }

  // Also avoid sitting on >7 cards if we can trade down
  if (totalResources(bot.resources) >= 8) {
    for (const give of RESOURCES) {
      const ratio = getBestMaritimeRatio(state.board, state.vertexBuildings, bot.id, give);
      if (bot.resources[give] >= ratio) {
        const lowest = [...RESOURCES]
          .filter((r) => r !== give && state.bank[r] > 0)
          .sort((a, b) => bot.resources[a] - bot.resources[b])[0];
        if (lowest) {
          maritimeTrade(state, bot.id, give, lowest, ratio);
          return true;
        }
      }
    }
  }
  return false;
}

export function handleBotTradeResponses(state: InternalGameState): boolean {
  const offer = state.activeTrade;
  if (!offer) return false;
  let changed = false;
  for (const p of state.players) {
    if (!p.isBot || p.id === offer.fromPlayerId) continue;
    if (offer.toPlayerId !== null && offer.toPlayerId !== p.id) continue;
    if (offer.acceptedBy.includes(p.id) || offer.declinedBy.includes(p.id)) continue;

    const canAfford = hasResources(p.resources, offer.requesting);
    const giveTotal = totalResources(offer.requesting);
    const getTotal = totalResources(offer.offering);
    const accepts = canAfford && getTotal >= giveTotal;
    respondToTrade(state, p.id, offer.id, accepts);
    changed = true;
  }
  return changed;
}

/**
 * Executes a single step for a bot if a bot currently needs to act.
 * Returns true if an action was taken.
 */
export function stepBotAction(state: InternalGameState, rng: () => number = Math.random): boolean {
  if (state.phase === 'lobby' || state.phase === 'game_over') return false;

  if (state.phase === 'discard') {
    const discardingBot = state.players.find((p) => p.isBot && p.mustDiscardCount > 0);
    if (!discardingBot) return false;
    discardResources(state, discardingBot.id, chooseDiscardMap(discardingBot));
    return true;
  }

  const active = getActivePlayer(state);
  if (!active || !active.isBot) {
    return handleBotTradeResponses(state);
  }

  switch (state.phase) {
    case 'setup_settlement': {
      const vid = chooseBestSetupSettlement(state);
      placeSetupSettlement(state, active.id, vid);
      return true;
    }
    case 'setup_road': {
      if (state.lastSetupSettlementVertexId === null) return false;
      const eid = chooseBestSetupRoad(state, state.lastSetupSettlementVertexId);
      placeSetupRoad(state, active.id, eid);
      return true;
    }
    case 'pre_roll': {
      const hasKnight = active.devCards.some(
        (c) => c.type === 'knight' && c.boughtTurn < state.turnNumber
      );
      if (hasKnight && !state.playedDevCardThisTurn && isRobberHurtingBot(state, active.id)) {
        playKnight(state, active.id);
        return true;
      }
      rollDice(state, active.id, rng);
      return true;
    }
    case 'move_robber': {
      const hexId = chooseBestRobberHex(state, active);
      moveRobber(state, active.id, hexId, rng);
      return true;
    }
    case 'steal': {
      const sorted = [...state.stealCandidateIds].sort((a, b) => {
        const pa = state.players.find((p) => p.id === a);
        const pb = state.players.find((p) => p.id === b);
        const vpa = pa ? calculatePlayerPoints(state, pa).publicVP : 0;
        const vpb = pb ? calculatePlayerPoints(state, pb).publicVP : 0;
        return vpb - vpa;
      });
      if (sorted[0]) {
        stealResource(state, active.id, sorted[0], rng);
        return true;
      }
      return false;
    }
    case 'road_building': {
      const legal = getLegalRoadEdges(state.board, state.vertexBuildings, state.edgeRoads, active.id);
      if (legal.length > 0) {
        buildRoad(state, active.id, legal[0]);
        return true;
      }
      return false;
    }
    case 'main': {
      // 1. Play playable dev cards opportunistically
      if (!state.playedDevCardThisTurn) {
        const playable = active.devCards.filter((c) => c.boughtTurn < state.turnNumber);
        const yop = playable.find((c) => c.type === 'yearOfPlenty');
        if (yop) {
          const avail = RESOURCES.filter((r) => state.bank[r] > 0);
          if (avail.length > 0) {
            const r1 = avail[0];
            const r2 = state.bank[r1] >= 2 ? r1 : avail[1] ?? r1;
            if (state.bank[r2] >= (r1 === r2 ? 2 : 1)) {
              playYearOfPlenty(state, active.id, r1, r2);
              return true;
            }
          }
        }
        const mono = playable.find((c) => c.type === 'monopoly');
        if (mono) {
          const bestRes = [...RESOURCES].sort((a, b) => {
            const sumA = state.players
              .filter((p) => p.id !== active.id)
              .reduce((acc, p) => acc + p.resources[a], 0);
            const sumB = state.players
              .filter((p) => p.id !== active.id)
              .reduce((acc, p) => acc + p.resources[b], 0);
            return sumB - sumA;
          })[0];
          playMonopoly(state, active.id, bestRes);
          return true;
        }
        const rb = playable.find((c) => c.type === 'roadBuilding');
        const legalRoads = getLegalRoadEdges(
          state.board,
          state.vertexBuildings,
          state.edgeRoads,
          active.id
        );
        if (rb && active.roadsRemaining > 0 && legalRoads.length > 0) {
          playRoadBuilding(state, active.id);
          return true;
        }
        const knight = playable.find((c) => c.type === 'knight');
        if (knight && isRobberHurtingBot(state, active.id)) {
          playKnight(state, active.id);
          return true;
        }
      }

      // 2. Build city
      if (active.citiesRemaining > 0 && hasResources(active.resources, BUILD_COSTS.city)) {
        const legalCities = getLegalCityVertices(state.vertexBuildings, active.id);
        if (legalCities.length > 0) {
          buildCity(state, active.id, legalCities[0]);
          return true;
        }
      }

      // 3. Build settlement
      if (active.settlementsRemaining > 0 && hasResources(active.resources, BUILD_COSTS.settlement)) {
        const legalSettlements = getLegalSettlementVertices(
          state.board,
          state.vertexBuildings,
          state.edgeRoads,
          active.id
        );
        if (legalSettlements.length > 0) {
          const best = [...legalSettlements].sort(
            (a, b) => scoreVertex(state, b) - scoreVertex(state, a)
          )[0];
          buildSettlement(state, active.id, best);
          return true;
        }
      }

      // 4. Build road if it helps reach a settlement spot or compete for longest road
      if (active.roadsRemaining > 0 && hasResources(active.resources, BUILD_COSTS.road)) {
        const legalRoads = getLegalRoadEdges(
          state.board,
          state.vertexBuildings,
          state.edgeRoads,
          active.id
        );
        const existingLegalSettlements = getLegalSettlementVertices(
          state.board,
          state.vertexBuildings,
          state.edgeRoads,
          active.id
        );
        if (legalRoads.length > 0 && (existingLegalSettlements.length === 0 || active.roadsRemaining > 10)) {
          buildRoad(state, active.id, legalRoads[0]);
          return true;
        }
      }

      // 5. Maritime trade to unlock a build
      if (tryBotMaritimeTrade(state, active)) {
        return true;
      }

      // 6. Buy dev card
      if (state.devDeck.length > 0 && hasResources(active.resources, BUILD_COSTS.devCard)) {
        buyDevCard(state, active.id);
        return true;
      }

      // 7. End turn
      endTurn(state, active.id);
      return true;
    }
    default:
      return false;
  }
}

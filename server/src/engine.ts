import { randomUUID } from 'node:crypto';
import { generateBoard, shuffle } from '../../shared/src/board.js';
import {
  BUILD_COSTS,
  DEV_CARD_DECK_COUNTS,
  MAX_PIECES,
  PLAYER_COLORS,
  RESOURCE_LABELS,
  RESOURCES,
  addResources,
  emptyResourceMap,
  fullBankResourceMap,
  hasResources,
  subtractResources,
  totalResources,
} from '../../shared/src/constants.js';
import {
  computeLongestRoadForPlayer,
  getBestMaritimeRatio,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getLegalSettlementVertices,
  getStealCandidateIds,
} from '../../shared/src/rules.js';
import type {
  BoardState,
  Building,
  ChatMessage,
  ClientGameView,
  DevCardInstance,
  DevCardType,
  GameLogEntry,
  GamePhase,
  PlayerColor,
  PlayerPublicState,
  ResourceMap,
  ResourceType,
  RoomSettings,
  TradeOffer,
} from '../../shared/src/types.js';

export interface InternalPlayer {
  id: string;
  token: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
  resources: ResourceMap;
  devCards: DevCardInstance[];
  playedKnights: number;
  playedProgressCards: DevCardType[];
  settlementsRemaining: number;
  citiesRemaining: number;
  roadsRemaining: number;
  mustDiscardCount: number;
}

export interface InternalGameState {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  board: BoardState;
  vertexBuildings: Record<number, Building>;
  edgeRoads: Record<number, string>;
  players: InternalPlayer[];
  currentTurnIndex: number;
  turnNumber: number;
  setupRound: 1 | 2;
  setupStepIndex: number;
  lastSetupSettlementVertexId: number | null;
  lastDice: [number, number] | null;
  bank: ResourceMap;
  devDeck: DevCardType[];
  playedDevCardThisTurn: boolean;
  roadBuildingRemaining: number;
  returnPhaseAfterRobber: 'pre_roll' | 'main';
  longestRoadOwnerId: string | null;
  longestRoadLength: number;
  largestArmyOwnerId: string | null;
  largestArmySize: number;
  stealCandidateIds: string[];
  activeTrade: TradeOffer | null;
  winnerId: string | null;
  logs: GameLogEntry[];
  chat: ChatMessage[];
}

export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

const BOT_NAMES = ['Alden (Bot)', 'Bryn (Bot)', 'Cora (Bot)', 'Dorian (Bot)'];

function createDevDeck(rng: () => number = Math.random): DevCardType[] {
  const deck: DevCardType[] = [];
  (Object.entries(DEV_CARD_DECK_COUNTS) as Array<[DevCardType, number]>).forEach(([type, count]) => {
    for (let i = 0; i < count; i++) deck.push(type);
  });
  return shuffle(deck, rng);
}

function addLog(
  state: InternalGameState,
  text: string,
  kind: GameLogEntry['kind'] = 'info',
  playerId?: string
): void {
  state.logs.push({
    id: randomUUID(),
    timestamp: Date.now(),
    text,
    kind,
    playerId,
  });
  if (state.logs.length > 150) {
    state.logs.shift();
  }
}

export function createRoomState(
  roomCode: string,
  hostName: string,
  settings?: Partial<RoomSettings>
): { state: InternalGameState; host: InternalPlayer } {
  const cleanName = hostName.trim().slice(0, 20) || 'Player 1';
  const host: InternalPlayer = {
    id: randomUUID(),
    token: randomUUID(),
    name: cleanName,
    color: 'red',
    isBot: false,
    connected: true,
    ready: true,
    isHost: true,
    resources: emptyResourceMap(),
    devCards: [],
    playedKnights: 0,
    playedProgressCards: [],
    settlementsRemaining: MAX_PIECES.settlements,
    citiesRemaining: MAX_PIECES.cities,
    roadsRemaining: MAX_PIECES.roads,
    mustDiscardCount: 0,
  };

  const state: InternalGameState = {
    roomCode,
    phase: 'lobby',
    settings: {
      maxPlayers: Math.min(4, Math.max(2, settings?.maxPlayers ?? 4)),
      victoryPointsToWin: Math.min(15, Math.max(5, settings?.victoryPointsToWin ?? 10)),
    },
    board: generateBoard(),
    vertexBuildings: {},
    edgeRoads: {},
    players: [host],
    currentTurnIndex: 0,
    turnNumber: 0,
    setupRound: 1,
    setupStepIndex: 0,
    lastSetupSettlementVertexId: null,
    lastDice: null,
    bank: fullBankResourceMap(),
    devDeck: createDevDeck(),
    playedDevCardThisTurn: false,
    roadBuildingRemaining: 0,
    returnPhaseAfterRobber: 'main',
    longestRoadOwnerId: null,
    longestRoadLength: 0,
    largestArmyOwnerId: null,
    largestArmySize: 0,
    stealCandidateIds: [],
    activeTrade: null,
    winnerId: null,
    logs: [],
    chat: [],
  };

  addLog(state, `${host.name} created room ${roomCode}.`, 'info', host.id);
  return { state, host };
}

function nextAvailableColor(players: InternalPlayer[]): PlayerColor {
  const used = new Set(players.map((p) => p.color));
  return PLAYER_COLORS.find((c) => !used.has(c)) ?? 'red';
}

export function addHumanPlayer(state: InternalGameState, name: string): InternalPlayer {
  if (state.phase !== 'lobby') {
    throw new GameRuleError('Game has already started.');
  }
  if (state.players.length >= state.settings.maxPlayers) {
    throw new GameRuleError('Room is full.');
  }
  const cleanName = name.trim().slice(0, 20) || `Player ${state.players.length + 1}`;
  const player: InternalPlayer = {
    id: randomUUID(),
    token: randomUUID(),
    name: cleanName,
    color: nextAvailableColor(state.players),
    isBot: false,
    connected: true,
    ready: false,
    isHost: false,
    resources: emptyResourceMap(),
    devCards: [],
    playedKnights: 0,
    playedProgressCards: [],
    settlementsRemaining: MAX_PIECES.settlements,
    citiesRemaining: MAX_PIECES.cities,
    roadsRemaining: MAX_PIECES.roads,
    mustDiscardCount: 0,
  };
  state.players.push(player);
  addLog(state, `${player.name} joined the room.`, 'info', player.id);
  return player;
}

export function addBotPlayer(state: InternalGameState, requesterId: string): InternalPlayer {
  const requester = requirePlayer(state, requesterId);
  if (!requester.isHost) throw new GameRuleError('Only the host can add bots.');
  if (state.phase !== 'lobby') throw new GameRuleError('Cannot add bots after game start.');
  if (state.players.length >= state.settings.maxPlayers) {
    throw new GameRuleError('Room is already at max players.');
  }

  const usedNames = new Set(state.players.map((p) => p.name));
  const botName = BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Bot ${state.players.length + 1}`;
  const bot: InternalPlayer = {
    id: randomUUID(),
    token: randomUUID(),
    name: botName,
    color: nextAvailableColor(state.players),
    isBot: true,
    connected: true,
    ready: true,
    isHost: false,
    resources: emptyResourceMap(),
    devCards: [],
    playedKnights: 0,
    playedProgressCards: [],
    settlementsRemaining: MAX_PIECES.settlements,
    citiesRemaining: MAX_PIECES.cities,
    roadsRemaining: MAX_PIECES.roads,
    mustDiscardCount: 0,
  };
  state.players.push(bot);
  addLog(state, `${bot.name} joined as an AI player.`, 'info', bot.id);
  return bot;
}

export function removeBotPlayer(state: InternalGameState, requesterId: string, botId: string): void {
  const requester = requirePlayer(state, requesterId);
  if (!requester.isHost) throw new GameRuleError('Only the host can remove bots.');
  if (state.phase !== 'lobby') throw new GameRuleError('Cannot remove bots after game start.');
  const idx = state.players.findIndex((p) => p.id === botId && p.isBot);
  if (idx === -1) throw new GameRuleError('Bot not found.');
  const [removed] = state.players.splice(idx, 1);
  addLog(state, `${removed.name} was removed from the room.`, 'info');
}

export function setPlayerColor(state: InternalGameState, playerId: string, color: PlayerColor): void {
  if (state.phase !== 'lobby') throw new GameRuleError('Cannot change color after game start.');
  const player = requirePlayer(state, playerId);
  if (!PLAYER_COLORS.includes(color)) throw new GameRuleError('Invalid color.');
  const taken = state.players.find((p) => p.color === color && p.id !== playerId);
  if (taken) {
    // Swap if it's a bot, otherwise reject
    if (taken.isBot) {
      taken.color = player.color;
    } else {
      throw new GameRuleError('That color is already taken.');
    }
  }
  player.color = color;
}

export function setPlayerReady(state: InternalGameState, playerId: string, ready: boolean): void {
  if (state.phase !== 'lobby') throw new GameRuleError('Game already started.');
  const player = requirePlayer(state, playerId);
  player.ready = player.isHost ? true : ready;
}

export function updateRoomSettings(
  state: InternalGameState,
  requesterId: string,
  settings: Partial<RoomSettings>
): void {
  const requester = requirePlayer(state, requesterId);
  if (!requester.isHost) throw new GameRuleError('Only the host can update settings.');
  if (state.phase !== 'lobby') throw new GameRuleError('Cannot change settings after start.');
  if (settings.maxPlayers !== undefined) {
    const clamped = Math.min(4, Math.max(2, settings.maxPlayers));
    if (clamped < state.players.length) {
      throw new GameRuleError('Max players cannot be less than current player count.');
    }
    state.settings.maxPlayers = clamped;
  }
  if (settings.victoryPointsToWin !== undefined) {
    state.settings.victoryPointsToWin = Math.min(15, Math.max(5, settings.victoryPointsToWin));
  }
}

export function startGame(state: InternalGameState, requesterId: string, rng: () => number = Math.random): void {
  const requester = requirePlayer(state, requesterId);
  if (!requester.isHost) throw new GameRuleError('Only the host can start the game.');
  if (state.phase !== 'lobby') throw new GameRuleError('Game has already started.');
  if (state.players.length < 2) {
    throw new GameRuleError('At least 2 players (human or bot) are required to start.');
  }
  const unready = state.players.find((p) => !p.ready && !p.isHost && !p.isBot);
  if (unready) {
    throw new GameRuleError(`${unready.name} is not ready yet.`);
  }

  resetBoardForMatch(state, rng);
  state.players = shuffle(state.players, rng);
  state.phase = 'setup_settlement';
  state.setupRound = 1;
  state.setupStepIndex = 0;
  state.currentTurnIndex = 0;
  state.turnNumber = 0;
  addLog(state, `The match begins! ${state.players[0].name} places the first settlement.`, 'info');
}

export function rematchGame(state: InternalGameState, requesterId: string, rng: () => number = Math.random): void {
  const requester = requirePlayer(state, requesterId);
  if (!requester.isHost) throw new GameRuleError('Only the host can start a rematch.');
  if (state.phase !== 'game_over') throw new GameRuleError('Match is not over yet.');

  resetBoardForMatch(state, rng);
  state.players = shuffle(state.players, rng);
  state.phase = 'setup_settlement';
  state.setupRound = 1;
  state.setupStepIndex = 0;
  state.currentTurnIndex = 0;
  state.turnNumber = 0;
  addLog(state, `Rematch started! ${state.players[0].name} places first.`, 'info');
}

function resetBoardForMatch(state: InternalGameState, rng: () => number): void {
  state.board = generateBoard(rng);
  state.vertexBuildings = {};
  state.edgeRoads = {};
  state.bank = fullBankResourceMap();
  state.devDeck = createDevDeck(rng);
  state.playedDevCardThisTurn = false;
  state.roadBuildingRemaining = 0;
  state.returnPhaseAfterRobber = 'main';
  state.longestRoadOwnerId = null;
  state.longestRoadLength = 0;
  state.largestArmyOwnerId = null;
  state.largestArmySize = 0;
  state.stealCandidateIds = [];
  state.activeTrade = null;
  state.winnerId = null;
  state.lastDice = null;
  state.lastSetupSettlementVertexId = null;

  for (const p of state.players) {
    p.resources = emptyResourceMap();
    p.devCards = [];
    p.playedKnights = 0;
    p.playedProgressCards = [];
    p.settlementsRemaining = MAX_PIECES.settlements;
    p.citiesRemaining = MAX_PIECES.cities;
    p.roadsRemaining = MAX_PIECES.roads;
    p.mustDiscardCount = 0;
  }
}

export function getActivePlayer(state: InternalGameState): InternalPlayer {
  return state.players[state.currentTurnIndex];
}

function requirePlayer(state: InternalGameState, playerId: string): InternalPlayer {
  const p = state.players.find((pl) => pl.id === playerId);
  if (!p) throw new GameRuleError('Player not found in room.');
  return p;
}

function requireActivePlayer(state: InternalGameState, playerId: string): InternalPlayer {
  const active = getActivePlayer(state);
  if (!active || active.id !== playerId) {
    throw new GameRuleError('It is not your turn.');
  }
  return active;
}

export function calculatePlayerPoints(
  state: InternalGameState,
  player: InternalPlayer
): { publicVP: number; hiddenVP: number; totalVP: number } {
  let publicVP = 0;
  for (const b of Object.values(state.vertexBuildings)) {
    if (b.playerId === player.id) {
      publicVP += b.type === 'city' ? 2 : 1;
    }
  }
  if (state.longestRoadOwnerId === player.id) publicVP += 2;
  if (state.largestArmyOwnerId === player.id) publicVP += 2;

  const hiddenVP = player.devCards.filter((c) => c.type === 'victoryPoint').length;
  return {
    publicVP,
    hiddenVP,
    totalVP: publicVP + hiddenVP,
  };
}

function checkWinner(state: InternalGameState): boolean {
  if (state.phase === 'lobby' || state.phase === 'game_over') return false;
  const active = getActivePlayer(state);
  const { totalVP } = calculatePlayerPoints(state, active);
  if (totalVP >= state.settings.victoryPointsToWin) {
    state.winnerId = active.id;
    state.phase = 'game_over';
    state.activeTrade = null;
    addLog(state, `${active.name} reached ${totalVP} Victory Points and won the game!`, 'win', active.id);
    return true;
  }
  return false;
}

function updateLongestRoad(state: InternalGameState): void {
  const lengths = new Map<string, number>();
  let maxLen = 0;
  for (const p of state.players) {
    const len = computeLongestRoadForPlayer(state.board, state.vertexBuildings, state.edgeRoads, p.id);
    lengths.set(p.id, len);
    if (len > maxLen) maxLen = len;
  }

  const prevOwner = state.longestRoadOwnerId;

  if (maxLen < 5) {
    if (prevOwner !== null) {
      const prevPlayer = state.players.find((p) => p.id === prevOwner);
      addLog(state, `${prevPlayer?.name ?? 'A player'} lost Longest Road (length below 5).`, 'award');
    }
    state.longestRoadOwnerId = null;
    state.longestRoadLength = 0;
    return;
  }

  const leaders = state.players.filter((p) => (lengths.get(p.id) ?? 0) === maxLen);

  // If previous owner is tied at maxLen >= 5, they retain Longest Road
  if (prevOwner && leaders.some((p) => p.id === prevOwner)) {
    state.longestRoadLength = maxLen;
    return;
  }

  if (leaders.length === 1) {
    const newOwner = leaders[0];
    if (newOwner.id !== prevOwner) {
      addLog(state, `${newOwner.name} claimed Longest Road (${maxLen} roads)!`, 'award', newOwner.id);
    }
    state.longestRoadOwnerId = newOwner.id;
    state.longestRoadLength = maxLen;
  } else {
    // Multiple tied and previous owner is NOT among them -> unassigned until tie is broken
    if (prevOwner !== null) {
      addLog(state, `Longest Road is tied at ${maxLen} and currently unclaimed.`, 'award');
    }
    state.longestRoadOwnerId = null;
    state.longestRoadLength = maxLen;
  }
}

function updateLargestArmy(state: InternalGameState, player: InternalPlayer): void {
  if (player.playedKnights < 3) return;
  if (state.largestArmyOwnerId === null || player.playedKnights > state.largestArmySize) {
    if (state.largestArmyOwnerId !== player.id) {
      addLog(
        state,
        `${player.name} claimed Largest Army (${player.playedKnights} Knights)!`,
        'award',
        player.id
      );
    }
    state.largestArmyOwnerId = player.id;
    state.largestArmySize = player.playedKnights;
  }
}

export function placeSetupSettlement(
  state: InternalGameState,
  playerId: string,
  vertexId: number
): void {
  if (state.phase !== 'setup_settlement') {
    throw new GameRuleError('Not currently placing a setup settlement.');
  }
  const player = requireActivePlayer(state, playerId);
  const legal = getLegalSetupSettlementVertices(state.board, state.vertexBuildings);
  if (!legal.includes(vertexId)) {
    throw new GameRuleError('Invalid settlement location (violates Distance Rule or occupied).');
  }

  state.vertexBuildings[vertexId] = { playerId: player.id, type: 'settlement' };
  player.settlementsRemaining -= 1;
  state.lastSetupSettlementVertexId = vertexId;
  state.phase = 'setup_road';

  // Second setup settlement grants initial resources from adjacent hexes
  if (state.setupRound === 2) {
    const vertex = state.board.vertices[vertexId];
    const gained: ResourceType[] = [];
    for (const hexId of vertex.hexIds) {
      const hex = state.board.hexes[hexId];
      if (hex.terrain !== 'desert' && state.bank[hex.terrain] > 0) {
        state.bank[hex.terrain] -= 1;
        player.resources[hex.terrain] += 1;
        gained.push(hex.terrain);
      }
    }
    const summary = gained.map((r) => RESOURCE_LABELS[r]).join(', ');
    addLog(
      state,
      `${player.name} placed their 2nd settlement${summary ? ` and received ${summary}` : ''}.`,
      'build',
      player.id
    );
  } else {
    addLog(state, `${player.name} placed their 1st settlement.`, 'build', player.id);
  }
}

export function placeSetupRoad(state: InternalGameState, playerId: string, edgeId: number): void {
  if (state.phase !== 'setup_road') {
    throw new GameRuleError('Not currently placing a setup road.');
  }
  const player = requireActivePlayer(state, playerId);
  if (state.lastSetupSettlementVertexId === null) {
    throw new GameRuleError('No setup settlement reference.');
  }
  const legal = getLegalSetupRoadEdges(
    state.board,
    state.edgeRoads,
    state.lastSetupSettlementVertexId
  );
  if (!legal.includes(edgeId)) {
    throw new GameRuleError('Setup road must connect directly to your just-placed settlement.');
  }

  state.edgeRoads[edgeId] = player.id;
  player.roadsRemaining -= 1;
  state.lastSetupSettlementVertexId = null;

  const n = state.players.length;
  if (state.setupRound === 1) {
    if (state.setupStepIndex < n - 1) {
      state.setupStepIndex += 1;
      state.currentTurnIndex = state.setupStepIndex;
      state.phase = 'setup_settlement';
    } else {
      // Snake draft reversal: last player goes again
      state.setupRound = 2;
      state.setupStepIndex = n - 1;
      state.currentTurnIndex = state.setupStepIndex;
      state.phase = 'setup_settlement';
    }
  } else {
    if (state.setupStepIndex > 0) {
      state.setupStepIndex -= 1;
      state.currentTurnIndex = state.setupStepIndex;
      state.phase = 'setup_settlement';
    } else {
      // Setup complete! Player 0 begins Turn 1
      state.currentTurnIndex = 0;
      state.turnNumber = 1;
      state.phase = 'pre_roll';
      addLog(
        state,
        `Setup complete! Turn 1 begins — ${state.players[0].name} to roll.`,
        'info',
        state.players[0].id
      );
    }
  }
}

export function rollDice(
  state: InternalGameState,
  playerId: string,
  rng: () => number = Math.random
): [number, number] {
  if (state.phase !== 'pre_roll') {
    throw new GameRuleError('Dice can only be rolled at the start of your turn.');
  }
  const player = requireActivePlayer(state, playerId);

  const d1 = Math.floor(rng() * 6) + 1;
  const d2 = Math.floor(rng() * 6) + 1;
  const total = d1 + d2;
  state.lastDice = [d1, d2];

  addLog(state, `${player.name} rolled ${d1} + ${d2} = ${total}.`, 'dice', player.id);

  if (total === 7) {
    let anyoneDiscarding = false;
    for (const p of state.players) {
      const count = totalResources(p.resources);
      if (count > 7) {
        p.mustDiscardCount = Math.floor(count / 2);
        anyoneDiscarding = true;
      } else {
        p.mustDiscardCount = 0;
      }
    }
    state.returnPhaseAfterRobber = 'main';
    if (anyoneDiscarding) {
      state.phase = 'discard';
      addLog(state, 'A 7 was rolled! Players with more than 7 cards must discard half.', 'robber');
    } else {
      state.phase = 'move_robber';
      addLog(state, `${player.name} must move the Robber.`, 'robber', player.id);
    }
    return [d1, d2];
  }

  // Distribute resources with bank scarcity check per resource type
  const owedByPlayer = new Map<string, ResourceMap>();
  for (const p of state.players) {
    owedByPlayer.set(p.id, emptyResourceMap());
  }

  for (const hex of state.board.hexes) {
    if (hex.id === state.board.robberHexId) continue;
    if (hex.numberToken !== total || hex.terrain === 'desert') continue;

    for (const v of state.board.vertices) {
      if (!v.hexIds.includes(hex.id)) continue;
      const b = state.vertexBuildings[v.id];
      if (!b) continue;
      const map = owedByPlayer.get(b.playerId)!;
      map[hex.terrain] += b.type === 'city' ? 2 : 1;
    }
  }

  const payouts: string[] = [];
  for (const res of RESOURCES) {
    let totalNeeded = 0;
    const claimants: InternalPlayer[] = [];
    for (const p of state.players) {
      const amt = owedByPlayer.get(p.id)![res];
      if (amt > 0) {
        totalNeeded += amt;
        claimants.push(p);
      }
    }
    if (totalNeeded === 0) continue;

    if (state.bank[res] >= totalNeeded) {
      for (const p of claimants) {
        const amt = owedByPlayer.get(p.id)![res];
        p.resources[res] += amt;
        state.bank[res] -= amt;
        payouts.push(`${p.name} +${amt} ${RESOURCE_LABELS[res]}`);
      }
    } else if (claimants.length === 1 && state.bank[res] > 0) {
      // Official rule: if only 1 player is owed, give whatever remains in the bank
      const given = state.bank[res];
      claimants[0].resources[res] += given;
      state.bank[res] = 0;
      payouts.push(`${claimants[0].name} +${given} ${RESOURCE_LABELS[res]} (bank depleted)`);
    } else {
      addLog(state, `Bank lacks enough ${RESOURCE_LABELS[res]} for all players — none distributed.`, 'info');
    }
  }

  if (payouts.length > 0) {
    addLog(state, `Production: ${payouts.join(', ')}.`, 'dice');
  } else {
    addLog(state, 'No resources produced on this roll.', 'dice');
  }

  state.phase = 'main';
  return [d1, d2];
}

export function discardResources(
  state: InternalGameState,
  playerId: string,
  resources: ResourceMap
): void {
  if (state.phase !== 'discard') {
    throw new GameRuleError('Not currently in discard phase.');
  }
  const player = requirePlayer(state, playerId);
  if (player.mustDiscardCount <= 0) {
    throw new GameRuleError('You do not need to discard.');
  }

  for (const res of RESOURCES) {
    if (!Number.isInteger(resources[res]) || resources[res] < 0) {
      throw new GameRuleError('Invalid discard amounts.');
    }
  }
  const sum = totalResources(resources);
  if (sum !== player.mustDiscardCount) {
    throw new GameRuleError(`You must discard exactly ${player.mustDiscardCount} cards.`);
  }
  if (!hasResources(player.resources, resources)) {
    throw new GameRuleError('You cannot discard cards you do not have.');
  }

  player.resources = subtractResources(player.resources, resources);
  state.bank = addResources(state.bank, resources);
  player.mustDiscardCount = 0;
  addLog(state, `${player.name} discarded ${sum} cards.`, 'robber', player.id);

  if (state.players.every((p) => p.mustDiscardCount === 0)) {
    state.phase = 'move_robber';
    const active = getActivePlayer(state);
    addLog(state, `All discards complete. ${active.name} must move the Robber.`, 'robber', active.id);
  }
}

export function moveRobber(
  state: InternalGameState,
  playerId: string,
  hexId: number,
  rng: () => number = Math.random
): void {
  if (state.phase !== 'move_robber') {
    throw new GameRuleError('Not currently moving the Robber.');
  }
  const player = requireActivePlayer(state, playerId);
  const hex = state.board.hexes[hexId];
  if (!hex) throw new GameRuleError('Invalid hex.');
  if (hexId === state.board.robberHexId) {
    throw new GameRuleError('The Robber must be moved to a different hex.');
  }

  state.board.robberHexId = hexId;
  const counts: Record<string, number> = {};
  for (const p of state.players) {
    counts[p.id] = totalResources(p.resources);
  }
  const candidates = getStealCandidateIds(state.board, state.vertexBuildings, counts, hexId, player.id);

  if (candidates.length === 0) {
    state.stealCandidateIds = [];
    state.phase = state.returnPhaseAfterRobber;
    addLog(state, `${player.name} moved the Robber (no opponents to steal from).`, 'robber', player.id);
    return;
  }

  if (candidates.length === 1) {
    state.stealCandidateIds = candidates;
    performSteal(state, player, candidates[0], rng);
    state.stealCandidateIds = [];
    state.phase = state.returnPhaseAfterRobber;
    return;
  }

  state.stealCandidateIds = candidates;
  state.phase = 'steal';
  addLog(state, `${player.name} moved the Robber and must choose a player to rob.`, 'robber', player.id);
}

export function stealResource(
  state: InternalGameState,
  playerId: string,
  targetPlayerId: string,
  rng: () => number = Math.random
): void {
  if (state.phase !== 'steal') {
    throw new GameRuleError('Not currently choosing a steal target.');
  }
  const player = requireActivePlayer(state, playerId);
  if (!state.stealCandidateIds.includes(targetPlayerId)) {
    throw new GameRuleError('Invalid steal target.');
  }

  performSteal(state, player, targetPlayerId, rng);
  state.stealCandidateIds = [];
  state.phase = state.returnPhaseAfterRobber;
}

function performSteal(
  state: InternalGameState,
  thief: InternalPlayer,
  victimId: string,
  rng: () => number
): void {
  const victim = requirePlayer(state, victimId);
  const pool: ResourceType[] = [];
  for (const res of RESOURCES) {
    for (let i = 0; i < victim.resources[res]; i++) pool.push(res);
  }
  if (pool.length === 0) return;

  const stolen = pool[Math.floor(rng() * pool.length)];
  victim.resources[stolen] -= 1;
  thief.resources[stolen] += 1;
  addLog(state, `${thief.name} stole 1 resource card from ${victim.name}.`, 'robber', thief.id);
}

export function buildRoad(state: InternalGameState, playerId: string, edgeId: number): void {
  const isFree = state.phase === 'road_building';
  if (state.phase !== 'main' && !isFree) {
    throw new GameRuleError('You can only build roads during your main phase or Road Building.');
  }
  const player = requireActivePlayer(state, playerId);
  if (player.roadsRemaining <= 0) {
    throw new GameRuleError('You have no roads remaining.');
  }
  if (!isFree && !hasResources(player.resources, BUILD_COSTS.road)) {
    throw new GameRuleError('Not enough resources to build a road (1 Lumber, 1 Brick).');
  }
  const legal = getLegalRoadEdges(state.board, state.vertexBuildings, state.edgeRoads, player.id);
  if (!legal.includes(edgeId)) {
    throw new GameRuleError('Illegal road placement.');
  }

  if (!isFree) {
    player.resources = subtractResources(player.resources, BUILD_COSTS.road);
    state.bank = addResources(state.bank, BUILD_COSTS.road);
  }
  state.edgeRoads[edgeId] = player.id;
  player.roadsRemaining -= 1;
  state.activeTrade = null;

  addLog(state, `${player.name} built a road.`, 'build', player.id);
  updateLongestRoad(state);

  if (isFree) {
    state.roadBuildingRemaining -= 1;
    const moreLegal = getLegalRoadEdges(state.board, state.vertexBuildings, state.edgeRoads, player.id);
    if (state.roadBuildingRemaining <= 0 || player.roadsRemaining <= 0 || moreLegal.length === 0) {
      state.roadBuildingRemaining = 0;
      state.phase = 'main';
    }
  }

  checkWinner(state);
}

export function buildSettlement(state: InternalGameState, playerId: string, vertexId: number): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('You can only build settlements during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  if (player.settlementsRemaining <= 0) {
    throw new GameRuleError('You have no settlements remaining.');
  }
  if (!hasResources(player.resources, BUILD_COSTS.settlement)) {
    throw new GameRuleError('Not enough resources for a settlement.');
  }
  const legal = getLegalSettlementVertices(state.board, state.vertexBuildings, state.edgeRoads, player.id);
  if (!legal.includes(vertexId)) {
    throw new GameRuleError('Illegal settlement placement.');
  }

  player.resources = subtractResources(player.resources, BUILD_COSTS.settlement);
  state.bank = addResources(state.bank, BUILD_COSTS.settlement);
  state.vertexBuildings[vertexId] = { playerId: player.id, type: 'settlement' };
  player.settlementsRemaining -= 1;
  state.activeTrade = null;

  addLog(state, `${player.name} built a settlement.`, 'build', player.id);
  // Building a settlement can split an opponent's road
  updateLongestRoad(state);
  checkWinner(state);
}

export function buildCity(state: InternalGameState, playerId: string, vertexId: number): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('You can only upgrade cities during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  if (player.citiesRemaining <= 0) {
    throw new GameRuleError('You have no cities remaining.');
  }
  if (!hasResources(player.resources, BUILD_COSTS.city)) {
    throw new GameRuleError('Not enough resources for a city (2 Grain, 3 Ore).');
  }
  const legal = getLegalCityVertices(state.vertexBuildings, player.id);
  if (!legal.includes(vertexId)) {
    throw new GameRuleError('You can only upgrade one of your existing settlements.');
  }

  player.resources = subtractResources(player.resources, BUILD_COSTS.city);
  state.bank = addResources(state.bank, BUILD_COSTS.city);
  state.vertexBuildings[vertexId] = { playerId: player.id, type: 'city' };
  player.citiesRemaining -= 1;
  player.settlementsRemaining += 1;
  state.activeTrade = null;

  addLog(state, `${player.name} upgraded a settlement to a city!`, 'build', player.id);
  checkWinner(state);
}

export function buyDevCard(state: InternalGameState, playerId: string): DevCardType {
  if (state.phase !== 'main') {
    throw new GameRuleError('You can only buy Development Cards during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  if (state.devDeck.length === 0) {
    throw new GameRuleError('The Development Card deck is empty.');
  }
  if (!hasResources(player.resources, BUILD_COSTS.devCard)) {
    throw new GameRuleError('Not enough resources to buy a Development Card (1 Wool, 1 Grain, 1 Ore).');
  }

  player.resources = subtractResources(player.resources, BUILD_COSTS.devCard);
  state.bank = addResources(state.bank, BUILD_COSTS.devCard);

  const cardType = state.devDeck.pop()!;
  player.devCards.push({
    id: randomUUID(),
    type: cardType,
    boughtTurn: state.turnNumber,
  });
  state.activeTrade = null;

  addLog(state, `${player.name} bought a Development Card.`, 'dev', player.id);
  // Buying a VP card can immediately win the game on your turn
  checkWinner(state);
  return cardType;
}

function consumePlayableDevCard(
  state: InternalGameState,
  player: InternalPlayer,
  type: Exclude<DevCardType, 'victoryPoint'>
): void {
  if (state.phase !== 'pre_roll' && state.phase !== 'main') {
    throw new GameRuleError('You cannot play a Development Card right now.');
  }
  if (state.playedDevCardThisTurn) {
    throw new GameRuleError('You may only play 1 Development Card per turn.');
  }
  const idx = player.devCards.findIndex((c) => c.type === type && c.boughtTurn < state.turnNumber);
  if (idx === -1) {
    const boughtThisTurn = player.devCards.some((c) => c.type === type);
    if (boughtThisTurn) {
      throw new GameRuleError('You cannot play a Development Card on the same turn you bought it.');
    }
    throw new GameRuleError('You do not have that Development Card available to play.');
  }
  player.devCards.splice(idx, 1);
  state.playedDevCardThisTurn = true;
  state.activeTrade = null;
}

export function playKnight(state: InternalGameState, playerId: string): void {
  const player = requireActivePlayer(state, playerId);
  consumePlayableDevCard(state, player, 'knight');

  player.playedKnights += 1;
  state.returnPhaseAfterRobber = state.phase === 'pre_roll' ? 'pre_roll' : 'main';
  state.phase = 'move_robber';

  addLog(state, `${player.name} played a Knight!`, 'dev', player.id);
  updateLargestArmy(state, player);
  if (!checkWinner(state)) {
    addLog(state, `${player.name} must move the Robber.`, 'robber', player.id);
  }
}

export function playRoadBuilding(state: InternalGameState, playerId: string): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('Road Building can only be played during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  if (player.roadsRemaining <= 0) {
    throw new GameRuleError('You have no roads left to place.');
  }
  const legal = getLegalRoadEdges(state.board, state.vertexBuildings, state.edgeRoads, player.id);
  if (legal.length === 0) {
    throw new GameRuleError('You have no legal road placements available.');
  }

  consumePlayableDevCard(state, player, 'roadBuilding');
  player.playedProgressCards.push('roadBuilding');
  state.roadBuildingRemaining = Math.min(2, player.roadsRemaining);
  state.phase = 'road_building';
  addLog(state, `${player.name} played Road Building!`, 'dev', player.id);
}

export function playYearOfPlenty(
  state: InternalGameState,
  playerId: string,
  resource1: ResourceType,
  resource2: ResourceType
): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('Year of Plenty can only be played during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  const needed = emptyResourceMap();
  needed[resource1] += 1;
  needed[resource2] += 1;
  for (const r of RESOURCES) {
    if (state.bank[r] < needed[r]) {
      throw new GameRuleError(`Bank does not have enough ${RESOURCE_LABELS[r]}.`);
    }
  }

  consumePlayableDevCard(state, player, 'yearOfPlenty');
  player.playedProgressCards.push('yearOfPlenty');
  state.bank = subtractResources(state.bank, needed);
  player.resources = addResources(player.resources, needed);
  addLog(
    state,
    `${player.name} played Year of Plenty (${RESOURCE_LABELS[resource1]} & ${RESOURCE_LABELS[resource2]}).`,
    'dev',
    player.id
  );
}

export function playMonopoly(state: InternalGameState, playerId: string, resource: ResourceType): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('Monopoly can only be played during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  consumePlayableDevCard(state, player, 'monopoly');
  player.playedProgressCards.push('monopoly');

  let totalTaken = 0;
  for (const other of state.players) {
    if (other.id === player.id) continue;
    const amt = other.resources[resource];
    if (amt > 0) {
      other.resources[resource] = 0;
      totalTaken += amt;
    }
  }
  player.resources[resource] += totalTaken;
  addLog(
    state,
    `${player.name} played Monopoly on ${RESOURCE_LABELS[resource]} and collected ${totalTaken} cards!`,
    'dev',
    player.id
  );
}

export function maritimeTrade(
  state: InternalGameState,
  playerId: string,
  give: ResourceType,
  receive: ResourceType,
  ratio: 2 | 3 | 4
): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('Trading is only allowed during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);
  if (give === receive) throw new GameRuleError('Cannot trade a resource for itself.');
  const allowedRatio = getBestMaritimeRatio(state.board, state.vertexBuildings, player.id, give);
  if (ratio < allowedRatio) {
    throw new GameRuleError(`Your best trade rate for ${RESOURCE_LABELS[give]} is ${allowedRatio}:1.`);
  }
  if (player.resources[give] < ratio) {
    throw new GameRuleError(`You need ${ratio} ${RESOURCE_LABELS[give]} for this trade.`);
  }
  if (state.bank[receive] < 1) {
    throw new GameRuleError(`Bank is out of ${RESOURCE_LABELS[receive]}.`);
  }

  player.resources[give] -= ratio;
  state.bank[give] += ratio;
  state.bank[receive] -= 1;
  player.resources[receive] += 1;
  state.activeTrade = null;

  addLog(
    state,
    `${player.name} traded ${ratio} ${RESOURCE_LABELS[give]} for 1 ${RESOURCE_LABELS[receive]} (${ratio}:1).`,
    'trade',
    player.id
  );
}

export function proposeTrade(
  state: InternalGameState,
  playerId: string,
  offering: ResourceMap,
  requesting: ResourceMap,
  toPlayerId: string | null
): TradeOffer {
  if (state.phase !== 'main') {
    throw new GameRuleError('Player trades can only be proposed during your main phase.');
  }
  const player = requireActivePlayer(state, playerId);

  for (const r of RESOURCES) {
    if (!Number.isInteger(offering[r]) || offering[r] < 0 || !Number.isInteger(requesting[r]) || requesting[r] < 0) {
      throw new GameRuleError('Invalid trade quantities.');
    }
    if (offering[r] > 0 && requesting[r] > 0) {
      throw new GameRuleError('Cannot offer and request the same resource.');
    }
  }
  if (totalResources(offering) === 0 || totalResources(requesting) === 0) {
    throw new GameRuleError('Both offer and request must include at least 1 card.');
  }
  if (!hasResources(player.resources, offering)) {
    throw new GameRuleError('You do not have the resources you are offering.');
  }
  if (toPlayerId !== null) {
    if (toPlayerId === player.id) throw new GameRuleError('Cannot trade with yourself.');
    requirePlayer(state, toPlayerId);
  }

  const offer: TradeOffer = {
    id: randomUUID(),
    fromPlayerId: player.id,
    toPlayerId,
    offering: { ...offering },
    requesting: { ...requesting },
    acceptedBy: [],
    declinedBy: [],
  };
  state.activeTrade = offer;
  addLog(state, `${player.name} proposed a trade.`, 'trade', player.id);
  return offer;
}

export function respondToTrade(
  state: InternalGameState,
  playerId: string,
  tradeId: string,
  accept: boolean
): void {
  const offer = state.activeTrade;
  if (!offer || offer.id !== tradeId) {
    throw new GameRuleError('Trade offer is no longer active.');
  }
  const responder = requirePlayer(state, playerId);
  if (responder.id === offer.fromPlayerId) {
    throw new GameRuleError('Proposer cannot respond to their own trade.');
  }
  if (offer.toPlayerId !== null && offer.toPlayerId !== responder.id) {
    throw new GameRuleError('This trade offer is directed to another player.');
  }
  if (accept && !hasResources(responder.resources, offer.requesting)) {
    throw new GameRuleError('You do not have the requested resources to accept.');
  }

  offer.acceptedBy = offer.acceptedBy.filter((id) => id !== responder.id);
  offer.declinedBy = offer.declinedBy.filter((id) => id !== responder.id);
  if (accept) {
    offer.acceptedBy.push(responder.id);
  } else {
    offer.declinedBy.push(responder.id);
  }
}

export function executeTrade(
  state: InternalGameState,
  playerId: string,
  tradeId: string,
  withPlayerId: string
): void {
  const player = requireActivePlayer(state, playerId);
  const offer = state.activeTrade;
  if (!offer || offer.id !== tradeId || offer.fromPlayerId !== player.id) {
    throw new GameRuleError('Trade offer is no longer active.');
  }
  if (!offer.acceptedBy.includes(withPlayerId)) {
    throw new GameRuleError('That player has not accepted the trade.');
  }
  const partner = requirePlayer(state, withPlayerId);
  if (!hasResources(player.resources, offer.offering)) {
    throw new GameRuleError('You no longer have the offered resources.');
  }
  if (!hasResources(partner.resources, offer.requesting)) {
    throw new GameRuleError(`${partner.name} no longer has the requested resources.`);
  }

  player.resources = subtractResources(player.resources, offer.offering);
  player.resources = addResources(player.resources, offer.requesting);
  partner.resources = subtractResources(partner.resources, offer.requesting);
  partner.resources = addResources(partner.resources, offer.offering);

  state.activeTrade = null;
  addLog(state, `${player.name} completed a trade with ${partner.name}.`, 'trade', player.id);
}

export function cancelTrade(state: InternalGameState, playerId: string, tradeId: string): void {
  const player = requireActivePlayer(state, playerId);
  if (!state.activeTrade || state.activeTrade.id !== tradeId || state.activeTrade.fromPlayerId !== player.id) {
    return;
  }
  state.activeTrade = null;
}

export function endTurn(state: InternalGameState, playerId: string): void {
  if (state.phase !== 'main') {
    throw new GameRuleError('You can only end your turn after rolling and resolving actions.');
  }
  const player = requireActivePlayer(state, playerId);
  state.activeTrade = null;
  state.playedDevCardThisTurn = false;
  state.currentTurnIndex = (state.currentTurnIndex + 1) % state.players.length;
  state.turnNumber += 1;
  state.phase = 'pre_roll';

  const next = getActivePlayer(state);
  addLog(state, `${player.name} ended their turn. Now ${next.name}'s turn.`, 'info', next.id);
}

export function addChatMessage(state: InternalGameState, playerId: string, text: string): void {
  const player = requirePlayer(state, playerId);
  const clean = text.trim().slice(0, 240);
  if (!clean) return;
  state.chat.push({
    id: randomUUID(),
    playerId: player.id,
    playerName: player.name,
    color: player.color,
    text: clean,
    timestamp: Date.now(),
  });
  if (state.chat.length > 80) state.chat.shift();
}

export function toClientGameView(state: InternalGameState, viewerId: string): ClientGameView {
  const revealAllVP = state.phase === 'game_over';
  const players: PlayerPublicState[] = state.players.map((p) => {
    const pts = calculatePlayerPoints(state, p);
    const roadLen = computeLongestRoadForPlayer(
      state.board,
      state.vertexBuildings,
      state.edgeRoads,
      p.id
    );
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      connected: p.connected,
      ready: p.ready,
      isHost: p.isHost,
      resourceCount: totalResources(p.resources),
      devCardCount: p.devCards.length,
      playedKnights: p.playedKnights,
      playedProgressCards: [...p.playedProgressCards],
      settlementsRemaining: p.settlementsRemaining,
      citiesRemaining: p.citiesRemaining,
      roadsRemaining: p.roadsRemaining,
      publicVP: pts.publicVP,
      totalVP: p.id === viewerId || revealAllVP ? pts.totalVP : null,
      hasLongestRoad: state.longestRoadOwnerId === p.id,
      hasLargestArmy: state.largestArmyOwnerId === p.id,
      longestRoadLength: roadLen,
      mustDiscardCount: p.mustDiscardCount,
    };
  });

  const viewer = state.players.find((p) => p.id === viewerId);
  const hiddenVP = viewer ? viewer.devCards.filter((c) => c.type === 'victoryPoint').length : 0;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    settings: { ...state.settings },
    board: state.board,
    vertexBuildings: { ...state.vertexBuildings },
    edgeRoads: { ...state.edgeRoads },
    players,
    myPlayerId: viewerId,
    me: viewer
      ? {
          resources: { ...viewer.resources },
          devCards: viewer.devCards.map((c) => ({ ...c })),
          hiddenVP,
        }
      : null,
    currentTurnIndex: state.currentTurnIndex,
    turnNumber: state.turnNumber,
    setupRound: state.setupRound,
    setupStepIndex: state.setupStepIndex,
    lastSetupSettlementVertexId: state.lastSetupSettlementVertexId,
    lastDice: state.lastDice ? [state.lastDice[0], state.lastDice[1]] : null,
    bank: { ...state.bank },
    devDeckCount: state.devDeck.length,
    playedDevCardThisTurn: state.playedDevCardThisTurn,
    roadBuildingRemaining: state.roadBuildingRemaining,
    longestRoadOwnerId: state.longestRoadOwnerId,
    longestRoadLength: state.longestRoadLength,
    largestArmyOwnerId: state.largestArmyOwnerId,
    largestArmySize: state.largestArmySize,
    stealCandidateIds: [...state.stealCandidateIds],
    activeTrade: state.activeTrade
      ? {
          ...state.activeTrade,
          offering: { ...state.activeTrade.offering },
          requesting: { ...state.activeTrade.requesting },
          acceptedBy: [...state.activeTrade.acceptedBy],
          declinedBy: [...state.activeTrade.declinedBy],
        }
      : null,
    winnerId: state.winnerId,
    logs: [...state.logs],
    chat: [...state.chat],
  };
}

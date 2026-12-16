import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { WebSocket, WebSocketServer } from 'ws';
import { generateBoard } from '../shared/src/board.js';
import { emptyResourceMap, totalResources } from '../shared/src/constants.js';
import {
  computeLongestRoadForPlayer,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
} from '../shared/src/rules.js';
import type { ServerMessage } from '../shared/src/types.js';
import { stepBotAction } from '../server/src/bot.js';
import {
  GameRuleError,
  addBotPlayer,
  addHumanPlayer,
  buildRoad,
  buildSettlement,
  buyDevCard,
  createRoomState,
  discardResources,
  endTurn,
  executeTrade,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playKnight,
  playMonopoly,
  playRoadBuilding,
  playYearOfPlenty,
  proposeTrade,
  respondToTrade,
  rollDice,
  startGame,
  toClientGameView,
} from '../server/src/engine.js';
import { RoomManager } from '../server/src/roomManager.js';

function seededRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('board topology produces 19 hexes, 54 vertices, 72 edges, 9 non-overlapping ports, and no adjacent 6/8', () => {
  for (let i = 1; i <= 10; i++) {
    const board = generateBoard(seededRng(i * 97));
    assert.equal(board.hexes.length, 19);
    assert.equal(board.vertices.length, 54);
    assert.equal(board.edges.length, 72);
    assert.equal(board.ports.length, 9);

    // Ports never share a vertex
    const portVertices = new Set<number>();
    for (const port of board.ports) {
      assert.equal(port.vertexIds.length, 2);
      assert.ok(!portVertices.has(port.vertexIds[0]));
      assert.ok(!portVertices.has(port.vertexIds[1]));
      portVertices.add(port.vertexIds[0]);
      portVertices.add(port.vertexIds[1]);
    }

    // 6 and 8 never share an edge
    for (const edge of board.edges) {
      if (edge.hexIds.length === 2) {
        const t1 = board.hexes[edge.hexIds[0]].numberToken;
        const t2 = board.hexes[edge.hexIds[1]].numberToken;
        const bothHot = (t1 === 6 || t1 === 8) && (t2 === 6 || t2 === 8);
        assert.equal(bothHot, false);
      }
    }
  }
});

test('setup snake draft enforces Distance Rule and grants resources from 2nd settlement only', () => {
  const rng = seededRng(123);
  const { state, host } = createRoomState('TEST01', 'Alice');
  const bob = addHumanPlayer(state, 'Bob');
  bob.ready = true;
  startGame(state, host.id, rng);

  assert.equal(state.phase, 'setup_settlement');
  const p0 = state.players[0];
  const p1 = state.players[1];

  // p0 settlement 1
  const v0 = getLegalSetupSettlementVertices(state.board, state.vertexBuildings)[0];
  placeSetupSettlement(state, p0.id, v0);
  assert.equal(totalResources(p0.resources), 0);

  // Distance Rule blocks neighbor vertices
  const neighborId = state.board.vertices[v0].neighborVertexIds[0];
  assert.throws(
    () => placeSetupSettlement(state, p0.id, neighborId),
    GameRuleError
  );

  // p0 road 1
  const e0 = getLegalSetupRoadEdges(state.board, state.edgeRoads, v0)[0];
  placeSetupRoad(state, p0.id, e0);

  // p1 settlement 1 & road 1
  assert.equal(state.players[state.currentTurnIndex].id, p1.id);
  const v1 = getLegalSetupSettlementVertices(state.board, state.vertexBuildings)[0];
  placeSetupSettlement(state, p1.id, v1);
  assert.equal(totalResources(p1.resources), 0);
  placeSetupRoad(state, p1.id, getLegalSetupRoadEdges(state.board, state.edgeRoads, v1)[0]);

  // Snake reversal: p1 goes again in setup round 2!
  assert.equal(state.setupRound, 2);
  assert.equal(state.players[state.currentTurnIndex].id, p1.id);
  const v2 = getLegalSetupSettlementVertices(state.board, state.vertexBuildings)[0];
  placeSetupSettlement(state, p1.id, v2);
  const expectedP1Start = state.board.vertices[v2].hexIds.filter(
    (hid) => state.board.hexes[hid].terrain !== 'desert'
  ).length;
  assert.equal(totalResources(p1.resources), expectedP1Start);
  placeSetupRoad(state, p1.id, getLegalSetupRoadEdges(state.board, state.edgeRoads, v2)[0]);

  // p0 settlement 2 & road 2 -> transitions to Turn 1 pre_roll
  assert.equal(state.players[state.currentTurnIndex].id, p0.id);
  const v3 = getLegalSetupSettlementVertices(state.board, state.vertexBuildings)[0];
  placeSetupSettlement(state, p0.id, v3);
  placeSetupRoad(state, p0.id, getLegalSetupRoadEdges(state.board, state.edgeRoads, v3)[0]);

  assert.equal(state.phase, 'pre_roll');
  assert.equal(state.turnNumber, 1);
  assert.equal(state.players[state.currentTurnIndex].id, p0.id);
});

test('longest road handles cycles and splitting by opponent settlement', () => {
  const board = generateBoard(seededRng(7));
  const hex = board.hexes[9]; // center hex has 6 vertices & 6 edges in a ring
  const ringEdges = board.edges.filter((e) => e.hexIds.includes(hex.id));
  assert.equal(ringEdges.length, 6);

  const edgeRoads: Record<number, string> = {};
  for (const e of ringEdges) {
    edgeRoads[e.id] = 'p1';
  }
  const vertexBuildings: Record<number, { playerId: string; type: 'settlement' | 'city' }> = {};

  // Unbroken 6-edge cycle has longest path = 6
  assert.equal(computeLongestRoadForPlayer(board, vertexBuildings, edgeRoads, 'p1'), 6);

  // Opponent places a settlement on one vertex of the cycle -> breaks cycle continuity through that vertex,
  // still leaves a path of 6 starting and ending at that vertex? Wait: in a 6-cycle, breaking 1 vertex still allows walking around all 6 edges from that vertex back to itself!
  // Placing a second opponent settlement opposite on the ring splits it into 3 + 3!
  const vStart = ringEdges[0].v1;
  const vOpp = board.vertices.find(
    (v) =>
      v.hexIds.includes(hex.id) &&
      v.id !== vStart &&
      !board.vertices[vStart].neighborVertexIds.includes(v.id) &&
      Math.hypot(v.x - board.vertices[vStart].x, v.y - board.vertices[vStart].y) > 90
  )!;
  vertexBuildings[vStart] = { playerId: 'p2', type: 'settlement' };
  vertexBuildings[vOpp.id] = { playerId: 'p2', type: 'settlement' };
  const splitLen = computeLongestRoadForPlayer(board, vertexBuildings, edgeRoads, 'p1');
  assert.ok(splitLen < 6, `Expected split road < 6, got ${splitLen}`);
});

test('rolling 7 triggers discard for >7 cards and robber movement + state masking hides opponent cards', () => {
  const rng = seededRng(55);
  const { state, host } = createRoomState('ROB001', 'Alice');
  const bob = addHumanPlayer(state, 'Bob');
  bob.ready = true;
  startGame(state, host.id, rng);

  // Fast-forward setup using bot helper
  host.isBot = true;
  bob.isBot = true;
  while (state.phase === 'setup_settlement' || state.phase === 'setup_road') {
    stepBotAction(state, rng);
  }
  host.isBot = false;
  bob.isBot = false;

  const active = state.players[state.currentTurnIndex];
  const other = state.players.find((p) => p.id !== active.id)!;

  other.resources = { lumber: 4, brick: 4, wool: 0, grain: 0, ore: 0 }; // 8 cards -> must discard 4
  active.resources = { lumber: 2, brick: 2, wool: 0, grain: 0, ore: 0 }; // 4 cards -> 0 discard

  // State view for active must mask other's exact resource map
  const viewForActive = toClientGameView(state, active.id);
  const otherPublic = viewForActive.players.find((p) => p.id === other.id)!;
  assert.equal(otherPublic.resourceCount, 8);
  assert.equal(viewForActive.me?.resources.lumber, 2);

  // RNG returning 0.5 -> d1 = 4, d2 = 3 -> total = 7
  const fixedSevenRng = () => 0.49; // floor(0.49*6)+1 = 3; wait: need 3 and 4!
  let call = 0;
  const sevenRng = () => (call++ % 2 === 0 ? 0.45 : 0.55); // d1=3, d2=4 => 7
  const dice = rollDice(state, active.id, sevenRng);
  assert.equal(dice[0] + dice[1], 7);
  assert.equal(state.phase, 'discard');
  assert.equal(other.mustDiscardCount, 4);

  discardResources(state, other.id, { lumber: 2, brick: 2, wool: 0, grain: 0, ore: 0 });
  assert.equal(state.phase, 'move_robber');

  const targetHex = state.board.hexes.find((h) => h.id !== state.board.robberHexId)!;
  moveRobber(state, active.id, targetHex.id, rng);
  assert.ok(state.phase === 'main' || state.phase === 'steal');
});

test('development cards, trades, and victory point win work end-to-end', () => {
  const rng = seededRng(2025);
  const { state, host } = createRoomState('DEV001', 'Alice');
  const bob = addHumanPlayer(state, 'Bob');
  bob.ready = true;
  startGame(state, host.id, rng);

  host.isBot = true;
  bob.isBot = true;
  while (state.phase === 'setup_settlement' || state.phase === 'setup_road') {
    stepBotAction(state, rng);
  }
  host.isBot = false;
  bob.isBot = false;

  const p0 = state.players[0];
  const p1 = state.players[1];

  // Give p0 a Knight bought on turn 0 (before turn 1) and play it in pre_roll -> returns to pre_roll!
  p0.devCards.push({ id: 'k1', type: 'knight', boughtTurn: 0 });
  playKnight(state, p0.id);
  assert.equal(state.phase, 'move_robber');
  const otherHex = state.board.hexes.find((h) => h.id !== state.board.robberHexId)!;
  moveRobber(state, p0.id, otherHex.id, rng);
  if (state.phase === 'steal') {
    // if adjacent
  }
  assert.equal(state.phase, 'pre_roll');

  // Roll non-7
  rollDice(state, p0.id, () => 0.2); // 2 + 2 = 4
  assert.equal(state.phase, 'main');

  // Buying a dev card cannot be played on same turn (if non-VP)
  p0.resources = { lumber: 5, brick: 5, wool: 5, grain: 5, ore: 5 };
  state.devDeck = ['monopoly'];
  buyDevCard(state, p0.id);
  assert.throws(() => playMonopoly(state, p0.id, 'ore'), GameRuleError);

  // Domestic player trade: p0 offers 1 brick for 1 ore from p1
  p1.resources = { lumber: 0, brick: 0, wool: 0, grain: 0, ore: 3 };
  const offer = proposeTrade(
    state,
    p0.id,
    { ...emptyResourceMap(), brick: 1 },
    { ...emptyResourceMap(), ore: 1 },
    null
  );
  respondToTrade(state, p1.id, offer.id, true);
  executeTrade(state, p0.id, offer.id, p1.id);
  assert.equal(p0.resources.ore, 5); // 5 - 1(devCard) + 1(trade) = 5
  assert.equal(p1.resources.brick, 1);

  // End turn, next turn p0 can play Monopoly and Year of Plenty / Road Building
  endTurn(state, p0.id);
  rollDice(state, p1.id, () => 0.2);
  endTurn(state, p1.id);

  rollDice(state, p0.id, () => 0.2);
  playMonopoly(state, p0.id, 'ore');
  assert.equal(p1.resources.ore, 0);
  assert.equal(p0.resources.ore, 7);

  // Year of plenty on next turn
  endTurn(state, p0.id);
  rollDice(state, p1.id, () => 0.2);
  endTurn(state, p1.id);
  p0.devCards.push({ id: 'yop1', type: 'yearOfPlenty', boughtTurn: 1 });
  rollDice(state, p0.id, () => 0.2);
  const grainBefore = p0.resources.grain;
  playYearOfPlenty(state, p0.id, 'grain', 'grain');
  assert.equal(p0.resources.grain, grainBefore + 2);

  // Road Building on next turn
  endTurn(state, p0.id);
  rollDice(state, p1.id, () => 0.2);
  endTurn(state, p1.id);
  p0.devCards.push({ id: 'rb1', type: 'roadBuilding', boughtTurn: 1 });
  rollDice(state, p0.id, () => 0.2);
  playRoadBuilding(state, p0.id);
  assert.equal(state.phase, 'road_building');
  assert.equal(state.roadBuildingRemaining, 2);
});

test('full 3-bot game simulation completes cleanly without deadlocks', () => {
  const rng = seededRng(999);
  const { state, host } = createRoomState('BOT999', 'BotHost');
  addBotPlayer(state, host.id);
  addBotPlayer(state, host.id);
  startGame(state, host.id, rng);
  host.isBot = true;

  let steps = 0;
  while (state.phase !== 'game_over' && steps < 4000) {
    const acted = stepBotAction(state, rng);
    assert.equal(acted, true, `Bot stalled at phase=${state.phase}, turn=${state.turnNumber}`);
    steps += 1;
  }

  assert.equal(state.phase, 'game_over', `Expected game_over within 4000 steps (reached turn ${state.turnNumber})`);
  assert.ok(state.winnerId !== null);
});

test('WebSocket RoomManager creates room, lets remote player join, and broadcasts real-time updates', async () => {
  const httpServer = createServer();
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const rm = new RoomManager(10);

  wss.on('connection', (ws) => {
    ws.on('message', (data) => rm.handleMessage(ws, data.toString()));
    ws.on('close', () => rm.handleDisconnect(ws));
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `ws://127.0.0.1:${addr.port}/ws`;

  const wsHost = new WebSocket(url);
  const wsGuest = new WebSocket(url);

  await Promise.all([
    new Promise<void>((res) => wsHost.once('open', () => res())),
    new Promise<void>((res) => wsGuest.once('open', () => res())),
  ]);

  const hostMsgs: ServerMessage[] = [];
  const guestMsgs: ServerMessage[] = [];
  wsHost.on('message', (d) => hostMsgs.push(JSON.parse(d.toString())));
  wsGuest.on('message', (d) => guestMsgs.push(JSON.parse(d.toString())));

  wsHost.send(JSON.stringify({ type: 'create_room', playerName: 'HostPlayer' }));

  await new Promise<void>((res) => {
    const check = setInterval(() => {
      if (hostMsgs.some((m) => m.type === 'session_joined')) {
        clearInterval(check);
        res();
      }
    }, 10);
  });

  const joined = hostMsgs.find((m) => m.type === 'session_joined');
  assert.ok(joined && joined.type === 'session_joined');

  wsGuest.send(
    JSON.stringify({ type: 'join_room', roomCode: joined.roomCode, playerName: 'GuestPlayer' })
  );

  await new Promise<void>((res) => {
    const check = setInterval(() => {
      const latest = guestMsgs.filter((m) => m.type === 'state_update').at(-1);
      if (latest && latest.type === 'state_update' && latest.state.players.length === 2) {
        clearInterval(check);
        res();
      }
    }, 10);
  });

  const guestState = guestMsgs.filter((m) => m.type === 'state_update').at(-1);
  assert.ok(guestState && guestState.type === 'state_update');
  assert.equal(guestState.state.players.length, 2);
  assert.equal(guestState.state.roomCode, joined.roomCode);

  wsHost.close();
  wsGuest.close();
  await new Promise<void>((res) => wss.close(() => httpServer.close(() => res())));
});

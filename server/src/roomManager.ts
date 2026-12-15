import type { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '../../shared/src/types.js';
import { handleBotTradeResponses, stepBotAction } from './bot.js';
import {
  GameRuleError,
  type InternalGameState,
  addBotPlayer,
  addChatMessage,
  addHumanPlayer,
  buildCity,
  buildRoad,
  buildSettlement,
  buyDevCard,
  cancelTrade,
  createRoomState,
  discardResources,
  endTurn,
  executeTrade,
  maritimeTrade,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playKnight,
  playMonopoly,
  playRoadBuilding,
  playYearOfPlenty,
  proposeTrade,
  rematchGame,
  removeBotPlayer,
  respondToTrade,
  rollDice,
  setPlayerColor,
  setPlayerReady,
  startGame,
  stealResource,
  toClientGameView,
  updateRoomSettings,
} from './engine.js';

interface RoomEntry {
  state: InternalGameState;
  sockets: Map<string, WebSocket>; // playerId -> ws
  botTimer: ReturnType<typeof setTimeout> | null;
  lastActivityAt: number;
}

interface SocketSession {
  roomCode: string;
  playerId: string;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, RoomEntry>();
  private sessions = new WeakMap<WebSocket, SocketSession>();
  private botDelayMs: number;

  constructor(botDelayMs = 450) {
    this.botDelayMs = botDelayMs;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Failed to generate unique room code.');
  }

  public getRoomSummary(code: string) {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return null;
    return {
      roomCode: room.state.roomCode,
      phase: room.state.phase,
      playerCount: room.state.players.length,
      maxPlayers: room.state.settings.maxPlayers,
    };
  }

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcastState(room: RoomEntry): void {
    room.lastActivityAt = Date.now();
    for (const [playerId, ws] of room.sockets.entries()) {
      this.send(ws, {
        type: 'state_update',
        state: toClientGameView(room.state, playerId),
      });
    }
  }

  private scheduleBotsIfNeeded(room: RoomEntry): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    const { state } = room;
    if (state.phase === 'lobby' || state.phase === 'game_over') return;

    const needsDiscardBot =
      state.phase === 'discard' && state.players.some((p) => p.isBot && p.mustDiscardCount > 0);
    const active = state.players[state.currentTurnIndex];
    const activeIsBot = Boolean(active?.isBot);
    const needsTradeResponse =
      state.activeTrade !== null &&
      state.players.some(
        (p) =>
          p.isBot &&
          p.id !== state.activeTrade!.fromPlayerId &&
          (state.activeTrade!.toPlayerId === null || state.activeTrade!.toPlayerId === p.id) &&
          !state.activeTrade!.acceptedBy.includes(p.id) &&
          !state.activeTrade!.declinedBy.includes(p.id)
      );

    if (!needsDiscardBot && !activeIsBot && !needsTradeResponse) return;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      try {
        const acted = needsTradeResponse
          ? handleBotTradeResponses(room.state)
          : stepBotAction(room.state);
        if (acted) {
          this.broadcastState(room);
          this.scheduleBotsIfNeeded(room);
        }
      } catch (err) {
        console.error('Bot action error:', err);
      }
    }, this.botDelayMs);
  }

  public handleDisconnect(ws: WebSocket): void {
    const session = this.sessions.get(ws);
    if (!session) return;
    const room = this.rooms.get(session.roomCode);
    if (!room) return;

    const currentWs = room.sockets.get(session.playerId);
    if (currentWs === ws) {
      room.sockets.delete(session.playerId);
      const player = room.state.players.find((p) => p.id === session.playerId);
      if (player) {
        player.connected = false;
      }
      this.broadcastState(room);
    }
  }

  public cleanupStaleRooms(maxIdleMs = 30 * 60 * 1000): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const anyConnectedHuman = room.state.players.some((p) => !p.isBot && p.connected);
      if (!anyConnectedHuman && now - room.lastActivityAt > maxIdleMs) {
        if (room.botTimer) clearTimeout(room.botTimer);
        this.rooms.delete(code);
      }
    }
  }

  public handleMessage(ws: WebSocket, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Invalid JSON payload.' });
      return;
    }

    try {
      if (msg.type === 'create_room') {
        const code = this.generateRoomCode();
        const { state, host } = createRoomState(code, msg.playerName, msg.settings);
        const room: RoomEntry = {
          state,
          sockets: new Map([[host.id, ws]]),
          botTimer: null,
          lastActivityAt: Date.now(),
        };
        this.rooms.set(code, room);
        this.sessions.set(ws, { roomCode: code, playerId: host.id });
        this.send(ws, {
          type: 'session_joined',
          roomCode: code,
          playerId: host.id,
          playerToken: host.token,
        });
        this.broadcastState(room);
        return;
      }

      if (msg.type === 'join_room' || msg.type === 'reconnect') {
        const code = msg.roomCode.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          throw new GameRuleError(`Room "${code}" was not found.`);
        }

        // Check reconnect token first
        if (msg.playerToken) {
          const existing = room.state.players.find((p) => p.token === msg.playerToken && !p.isBot);
          if (existing) {
            existing.connected = true;
            room.sockets.set(existing.id, ws);
            this.sessions.set(ws, { roomCode: code, playerId: existing.id });
            this.send(ws, {
              type: 'session_joined',
              roomCode: code,
              playerId: existing.id,
              playerToken: existing.token,
            });
            this.broadcastState(room);
            this.scheduleBotsIfNeeded(room);
            return;
          }
          if (msg.type === 'reconnect') {
            throw new GameRuleError('Your previous session token is no longer valid.');
          }
        }

        if (msg.type === 'join_room') {
          const player = addHumanPlayer(room.state, msg.playerName);
          room.sockets.set(player.id, ws);
          this.sessions.set(ws, { roomCode: code, playerId: player.id });
          this.send(ws, {
            type: 'session_joined',
            roomCode: code,
            playerId: player.id,
            playerToken: player.token,
          });
          this.broadcastState(room);
          return;
        }
      }

      const session = this.sessions.get(ws);
      if (!session) {
        throw new GameRuleError('You are not connected to a room.');
      }
      const room = this.rooms.get(session.roomCode);
      if (!room) {
        throw new GameRuleError('Room no longer exists.');
      }

      const { state } = room;
      const pid = session.playerId;

      switch (msg.type) {
        case 'set_color':
          setPlayerColor(state, pid, msg.color);
          break;
        case 'set_ready':
          setPlayerReady(state, pid, msg.ready);
          break;
        case 'update_settings':
          updateRoomSettings(state, pid, msg.settings);
          break;
        case 'add_bot':
          addBotPlayer(state, pid);
          break;
        case 'remove_bot':
          removeBotPlayer(state, pid, msg.botId);
          break;
        case 'start_game':
          startGame(state, pid);
          break;
        case 'place_setup_settlement':
          placeSetupSettlement(state, pid, msg.vertexId);
          break;
        case 'place_setup_road':
          placeSetupRoad(state, pid, msg.edgeId);
          break;
        case 'roll_dice':
          rollDice(state, pid);
          break;
        case 'discard_resources':
          discardResources(state, pid, msg.resources);
          break;
        case 'move_robber':
          moveRobber(state, pid, msg.hexId);
          break;
        case 'steal_resource':
          stealResource(state, pid, msg.targetPlayerId);
          break;
        case 'build_road':
          buildRoad(state, pid, msg.edgeId);
          break;
        case 'build_settlement':
          buildSettlement(state, pid, msg.vertexId);
          break;
        case 'build_city':
          buildCity(state, pid, msg.vertexId);
          break;
        case 'buy_dev_card':
          buyDevCard(state, pid);
          break;
        case 'play_knight':
          playKnight(state, pid);
          break;
        case 'play_road_building':
          playRoadBuilding(state, pid);
          break;
        case 'play_year_of_plenty':
          playYearOfPlenty(state, pid, msg.resource1, msg.resource2);
          break;
        case 'play_monopoly':
          playMonopoly(state, pid, msg.resource);
          break;
        case 'maritime_trade':
          maritimeTrade(state, pid, msg.give, msg.receive, msg.ratio);
          break;
        case 'propose_trade':
          proposeTrade(state, pid, msg.offering, msg.requesting, msg.toPlayerId);
          break;
        case 'respond_trade':
          respondToTrade(state, pid, msg.tradeId, msg.accept);
          break;
        case 'execute_trade':
          executeTrade(state, pid, msg.tradeId, msg.withPlayerId);
          break;
        case 'cancel_trade':
          cancelTrade(state, pid, msg.tradeId);
          break;
        case 'end_turn':
          endTurn(state, pid);
          break;
        case 'send_chat':
          addChatMessage(state, pid, msg.text);
          break;
        case 'rematch':
          rematchGame(state, pid);
          break;
        default:
          throw new GameRuleError('Unsupported action.');
      }

      this.broadcastState(room);
      this.scheduleBotsIfNeeded(room);
    } catch (err) {
      if (err instanceof GameRuleError) {
        this.send(ws, { type: 'error', message: err.message });
      } else {
        console.error('Unhandled message error:', err);
        this.send(ws, { type: 'error', message: 'Internal server error.' });
      }
    }
  }
}

export type ResourceType = 'lumber' | 'brick' | 'wool' | 'grain' | 'ore';
export type TerrainType = ResourceType | 'desert';
export type PortType = 'generic' | ResourceType;

export type DevCardType =
  | 'knight'
  | 'victoryPoint'
  | 'roadBuilding'
  | 'yearOfPlenty'
  | 'monopoly';

export type PlayerColor = 'red' | 'blue' | 'orange' | 'white';

export type ResourceMap = Record<ResourceType, number>;

export interface HexTile {
  id: number;
  q: number;
  r: number;
  x: number;
  y: number;
  terrain: TerrainType;
  numberToken: number | null;
}

export interface Vertex {
  id: number;
  x: number;
  y: number;
  hexIds: number[];
  neighborVertexIds: number[];
  edgeIds: number[];
  port: PortType | null;
}

export interface Edge {
  id: number;
  v1: number;
  v2: number;
  hexIds: number[];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isCoastal: boolean;
}

export interface Port {
  id: number;
  type: PortType;
  edgeId: number;
  vertexIds: [number, number];
  x: number;
  y: number;
  mx: number;
  my: number;
}

export interface BoardState {
  hexes: HexTile[];
  vertices: Vertex[];
  edges: Edge[];
  ports: Port[];
  robberHexId: number;
}

export type BuildingType = 'settlement' | 'city';

export interface Building {
  playerId: string;
  type: BuildingType;
}

export interface DevCardInstance {
  id: string;
  type: DevCardType;
  boughtTurn: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string | null; // null = open to all other players
  offering: ResourceMap;
  requesting: ResourceMap;
  acceptedBy: string[];
  declinedBy: string[];
}

export type GamePhase =
  | 'lobby'
  | 'setup_settlement'
  | 'setup_road'
  | 'pre_roll'
  | 'discard'
  | 'move_robber'
  | 'steal'
  | 'road_building'
  | 'main'
  | 'game_over';

export interface PlayerPublicState {
  id: string;
  name: string;
  color: PlayerColor;
  isBot: boolean;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
  resourceCount: number;
  devCardCount: number;
  playedKnights: number;
  playedProgressCards: DevCardType[];
  settlementsRemaining: number;
  citiesRemaining: number;
  roadsRemaining: number;
  publicVP: number;
  totalVP: number | null; // Revealed only to self or on game_over
  hasLongestRoad: boolean;
  hasLargestArmy: boolean;
  longestRoadLength: number;
  mustDiscardCount: number;
}

export interface SelfPrivateState {
  resources: ResourceMap;
  devCards: DevCardInstance[];
  hiddenVP: number;
}

export interface GameLogEntry {
  id: string;
  timestamp: number;
  text: string;
  playerId?: string;
  kind: 'info' | 'dice' | 'build' | 'trade' | 'robber' | 'dev' | 'award' | 'win';
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: PlayerColor;
  text: string;
  timestamp: number;
}

export interface RoomSettings {
  maxPlayers: number;
  victoryPointsToWin: number;
}

export interface ClientGameView {
  roomCode: string;
  phase: GamePhase;
  settings: RoomSettings;
  board: BoardState;
  vertexBuildings: Record<number, Building>;
  edgeRoads: Record<number, string>; // edgeId -> playerId
  players: PlayerPublicState[];
  myPlayerId: string;
  me: SelfPrivateState | null;
  currentTurnIndex: number;
  turnNumber: number;
  setupRound: 1 | 2;
  setupStepIndex: number;
  lastSetupSettlementVertexId: number | null;
  lastDice: [number, number] | null;
  bank: ResourceMap;
  devDeckCount: number;
  playedDevCardThisTurn: boolean;
  roadBuildingRemaining: number;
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

// Client -> Server WebSocket actions
export type ClientMessage =
  | { type: 'create_room'; playerName: string; settings?: Partial<RoomSettings> }
  | { type: 'join_room'; roomCode: string; playerName: string; playerToken?: string }
  | { type: 'reconnect'; roomCode: string; playerToken: string }
  | { type: 'set_color'; color: PlayerColor }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'add_bot' }
  | { type: 'remove_bot'; botId: string }
  | { type: 'start_game' }
  | { type: 'place_setup_settlement'; vertexId: number }
  | { type: 'place_setup_road'; edgeId: number }
  | { type: 'roll_dice' }
  | { type: 'discard_resources'; resources: ResourceMap }
  | { type: 'move_robber'; hexId: number }
  | { type: 'steal_resource'; targetPlayerId: string }
  | { type: 'build_road'; edgeId: number }
  | { type: 'build_settlement'; vertexId: number }
  | { type: 'build_city'; vertexId: number }
  | { type: 'buy_dev_card' }
  | { type: 'play_knight' }
  | { type: 'play_road_building' }
  | { type: 'play_year_of_plenty'; resource1: ResourceType; resource2: ResourceType }
  | { type: 'play_monopoly'; resource: ResourceType }
  | { type: 'maritime_trade'; give: ResourceType; receive: ResourceType; ratio: 2 | 3 | 4 }
  | { type: 'propose_trade'; offering: ResourceMap; requesting: ResourceMap; toPlayerId: string | null }
  | { type: 'respond_trade'; tradeId: string; accept: boolean }
  | { type: 'execute_trade'; tradeId: string; withPlayerId: string }
  | { type: 'cancel_trade'; tradeId: string }
  | { type: 'end_turn' }
  | { type: 'send_chat'; text: string }
  | { type: 'rematch' };

// Server -> Client WebSocket messages
export type ServerMessage =
  | { type: 'session_joined'; roomCode: string; playerId: string; playerToken: string }
  | { type: 'state_update'; state: ClientGameView }
  | { type: 'error'; message: string };

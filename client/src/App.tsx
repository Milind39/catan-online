import { useEffect, useState } from 'react';
import { Compass, LogOut } from 'lucide-react';
import { ActionDock } from './components/ActionDock';
import {
  DiscardDialog,
  ProgressCardDialog,
  RulesDialog,
  StealDialog,
  TradeDialog,
  VictoryDialog,
} from './components/GameModals';
import { HexBoard, type BuildTool } from './components/HexBoard';
import { HomeConnect, RoomLobby } from './components/LobbyView';
import { PlayersColumn, TurnBanner } from './components/PlayerHUD';
import { SidePanel } from './components/SidePanel';
import { useGameSocket } from './hooks/useGameSocket';

export function App() {
  const { connected, gameState, error, clearError, send, leaveRoom } = useGameSocket();
  const [buildTool, setBuildTool] = useState<BuildTool>('none');
  const [tradeOpen, setTradeOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [progressMode, setProgressMode] = useState<'yearOfPlenty' | 'monopoly' | null>(null);

  const initialRoomCode = (() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').toUpperCase().slice(0, 6);
  })();

  useEffect(() => {
    if (!gameState || gameState.phase !== 'main') {
      setBuildTool('none');
    }
  }, [gameState?.phase, gameState?.currentTurnIndex]);

  const activePlayerId = gameState?.players[gameState.currentTurnIndex]?.id;
  useEffect(() => {
    if (gameState && activePlayerId !== gameState.myPlayerId) {
      setBuildTool('none');
      setTradeOpen(false);
    }
  }, [activePlayerId, gameState]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Compass size={22} color="#f5b942" aria-hidden="true" />
          <span className="brand-title">CATAN ONLINE</span>
          {gameState && <span className="room-badge">Room {gameState.roomCode}</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span className="status-pill" aria-live="polite">
            <span className={`status-dot ${connected ? '' : 'offline'}`} aria-hidden="true" />
            {connected ? 'Connected' : 'Reconnecting...'}
          </span>
          {gameState && gameState.phase !== 'lobby' && (
            <button type="button" className="btn btn-sm" onClick={leaveRoom}>
              <LogOut size={14} aria-hidden="true" />
              Leave Table
            </button>
          )}
        </div>
      </header>

      {!gameState && (
        <HomeConnect
          initialRoomCode={initialRoomCode}
          connected={connected}
          onSend={send}
        />
      )}

      {gameState && gameState.phase === 'lobby' && (
        <RoomLobby game={gameState} onSend={send} onLeave={leaveRoom} />
      )}

      {gameState && gameState.phase !== 'lobby' && (
        <main className="game-layout">
          <PlayersColumn game={gameState} />

          <section className="area-board" aria-label="Game board and turn controls">
            <TurnBanner
              game={gameState}
              buildTool={buildTool}
              onRollDice={() => send({ type: 'roll_dice' })}
            />
            <HexBoard
              game={gameState}
              buildTool={buildTool}
              onPlaceSetupSettlement={(vertexId) =>
                send({ type: 'place_setup_settlement', vertexId })
              }
              onPlaceSetupRoad={(edgeId) => send({ type: 'place_setup_road', edgeId })}
              onBuildRoad={(edgeId) => {
                send({ type: 'build_road', edgeId });
                setBuildTool('none');
              }}
              onBuildSettlement={(vertexId) => {
                send({ type: 'build_settlement', vertexId });
                setBuildTool('none');
              }}
              onBuildCity={(vertexId) => {
                send({ type: 'build_city', vertexId });
                setBuildTool('none');
              }}
              onMoveRobber={(hexId) => send({ type: 'move_robber', hexId })}
            />
          </section>

          <ActionDock
            game={gameState}
            buildTool={buildTool}
            onSelectBuildTool={setBuildTool}
            onBuyDevCard={() => send({ type: 'buy_dev_card' })}
            onPlayKnight={() => send({ type: 'play_knight' })}
            onPlayRoadBuilding={() => send({ type: 'play_road_building' })}
            onOpenYearOfPlenty={() => setProgressMode('yearOfPlenty')}
            onOpenMonopoly={() => setProgressMode('monopoly')}
            onOpenTrade={() => setTradeOpen(true)}
            onOpenRules={() => setRulesOpen(true)}
            onEndTurn={() => {
              setBuildTool('none');
              send({ type: 'end_turn' });
            }}
            onRespondTrade={(tradeId, accept) =>
              send({ type: 'respond_trade', tradeId, accept })
            }
            onExecuteTrade={(tradeId, withPlayerId) =>
              send({ type: 'execute_trade', tradeId, withPlayerId })
            }
            onCancelTrade={(tradeId) => send({ type: 'cancel_trade', tradeId })}
          />

          <SidePanel
            game={gameState}
            onSendChat={(text) => send({ type: 'send_chat', text })}
          />

          <DiscardDialog
            game={gameState}
            onDiscard={(resources) => send({ type: 'discard_resources', resources })}
          />
          <StealDialog
            game={gameState}
            onSteal={(targetPlayerId) => send({ type: 'steal_resource', targetPlayerId })}
          />
          <TradeDialog
            open={tradeOpen}
            game={gameState}
            onClose={() => setTradeOpen(false)}
            onMaritimeTrade={(give, receive, ratio) =>
              send({ type: 'maritime_trade', give, receive, ratio })
            }
            onProposeTrade={(offering, requesting, toPlayerId) =>
              send({ type: 'propose_trade', offering, requesting, toPlayerId })
            }
          />
          <ProgressCardDialog
            mode={progressMode}
            game={gameState}
            onClose={() => setProgressMode(null)}
            onConfirmYearOfPlenty={(resource1, resource2) =>
              send({ type: 'play_year_of_plenty', resource1, resource2 })
            }
            onConfirmMonopoly={(resource) => send({ type: 'play_monopoly', resource })}
          />
          <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
          <VictoryDialog game={gameState} onRematch={() => send({ type: 'rematch' })} />
        </main>
      )}

      {error && (
        <div className="toast-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={clearError}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

import { PLAYER_COLOR_HEX } from '@shared/constants';
import type { ClientGameView } from '@shared/types';
import { Dices, Shield, Trophy } from 'lucide-react';
import type { BuildTool } from './HexBoard';

interface PlayerHUDProps {
  game: ClientGameView;
  buildTool: BuildTool;
  onRollDice: () => void;
}

export function TurnBanner({ game, buildTool, onRollDice }: PlayerHUDProps) {
  const active = game.players[game.currentTurnIndex];
  const isMyTurn = active?.id === game.myPlayerId;
  const activeColor = active ? PLAYER_COLOR_HEX[active.color] : null;
  const diceTotal = game.lastDice ? game.lastDice[0] + game.lastDice[1] : null;

  function describePhase(): string {
    if (!active) return '';
    switch (game.phase) {
      case 'setup_settlement':
        return isMyTurn
          ? `Setup Round ${game.setupRound}: Click a glowing intersection to place your settlement.`
          : `Setup Round ${game.setupRound}: Waiting for ${active.name} to place a settlement.`;
      case 'setup_road':
        return isMyTurn
          ? `Setup Round ${game.setupRound}: Click a glowing edge next to your settlement to place a road.`
          : `Setup Round ${game.setupRound}: Waiting for ${active.name} to place a road.`;
      case 'pre_roll':
        return isMyTurn
          ? 'Your turn — roll the dice (or play a Knight first).'
          : `Waiting for ${active.name} to roll the dice.`;
      case 'discard': {
        const myDiscard = game.players.find((p) => p.id === game.myPlayerId)?.mustDiscardCount ?? 0;
        return myDiscard > 0
          ? `A 7 was rolled! Discard ${myDiscard} resource cards.`
          : 'A 7 was rolled — waiting for players with >7 cards to discard.';
      }
      case 'move_robber':
        return isMyTurn
          ? 'Click any other hex tile on the board to move the Robber.'
          : `${active.name} is moving the Robber...`;
      case 'steal':
        return isMyTurn
          ? 'Choose an adjacent opponent to steal 1 random card from.'
          : `${active.name} is choosing who to rob...`;
      case 'road_building':
        return isMyTurn
          ? `Road Building: Place ${game.roadBuildingRemaining} more free road${game.roadBuildingRemaining > 1 ? 's' : ''}.`
          : `${active.name} is placing free roads...`;
      case 'main':
        if (!isMyTurn) return `${active.name}'s main phase (trading & building).`;
        if (buildTool === 'road') return 'Build Road mode: Click a glowing road edge (or click Road again to cancel).';
        if (buildTool === 'settlement') return 'Build Settlement mode: Click a glowing intersection.';
        if (buildTool === 'city') return 'Upgrade City mode: Click one of your glowing settlements.';
        return 'Your main phase — trade, build, buy cards, or end your turn.';
      case 'game_over': {
        const winner = game.players.find((p) => p.id === game.winnerId);
        return `Match Complete! ${winner?.name ?? 'Winner'} won the game!`;
      }
      default:
        return '';
    }
  }

  return (
    <div className="turn-banner" role="status" aria-live="polite">
      <div className="turn-banner-main">
        {activeColor && (
          <span
            className="color-swatch"
            style={{ background: activeColor.fill, border: `2px solid ${activeColor.stroke}` }}
            aria-hidden="true"
          />
        )}
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
            {game.turnNumber > 0 ? `Turn ${game.turnNumber}` : `Setup Round ${game.setupRound}`} ·{' '}
            Target {game.settings.victoryPointsToWin} VP
          </div>
          <div>{describePhase()}</div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
        {game.lastDice && (
          <div className="dice-pair" aria-label={`Last dice roll: ${game.lastDice[0]} and ${game.lastDice[1]}, total ${diceTotal}`}>
            <span className={`die-face ${diceTotal === 7 ? 'seven' : ''}`}>{game.lastDice[0]}</span>
            <span className={`die-face ${diceTotal === 7 ? 'seven' : ''}`}>{game.lastDice[1]}</span>
            <span style={{ fontWeight: 800, fontSize: '0.95rem', marginLeft: '0.15rem' }}>
              = {diceTotal}
            </span>
          </div>
        )}
        {isMyTurn && game.phase === 'pre_roll' && (
          <button type="button" className="btn btn-primary" onClick={onRollDice}>
            <Dices size={18} aria-hidden="true" />
            Roll Dice
          </button>
        )}
      </div>
    </div>
  );
}

export function PlayersColumn({ game }: { game: ClientGameView }) {
  const activeId = game.players[game.currentTurnIndex]?.id;

  return (
    <aside className="area-players" aria-label="Players scoreboard">
      {game.players.map((p) => {
        const meta = PLAYER_COLOR_HEX[p.color];
        const isMe = p.id === game.myPlayerId;
        const isActive = p.id === activeId && game.phase !== 'game_over';

        return (
          <div
            key={p.id}
            className={`player-card ${isActive ? 'active-turn' : ''}`}
          >
            <div className="player-header">
              <div className="player-identity">
                <span
                  className="color-swatch"
                  style={{ background: meta.fill, border: `2px solid ${meta.stroke}` }}
                  aria-hidden="true"
                />
                <span className="player-name">
                  {p.name} {isMe ? '(You)' : ''}
                </span>
              </div>
              <span className="vp-pill" title="Victory Points">
                <Trophy size={12} style={{ verticalAlign: '-1px', marginRight: '3px' }} aria-hidden="true" />
                {p.totalVP !== null ? `${p.totalVP} VP` : `${p.publicVP} VP`}
              </span>
            </div>

            <div className="player-stats">
              <span>Cards: <strong>{p.resourceCount}</strong></span>
              <span>Dev: <strong>{p.devCardCount}</strong></span>
              <span>
                <Shield size={12} style={{ verticalAlign: '-1px', marginRight: '2px' }} aria-hidden="true" />
                Knights: <strong>{p.playedKnights}</strong>
              </span>
              <span>Road Len: <strong>{p.longestRoadLength}</strong></span>
            </div>

            <div className="player-stats" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
              <span>Left: {p.settlementsRemaining}S · {p.citiesRemaining}C · {p.roadsRemaining}R</span>
              {!p.connected && !p.isBot && (
                <span style={{ color: 'var(--accent-danger)', fontWeight: 700 }}>Offline</span>
              )}
            </div>

            {(p.hasLongestRoad || p.hasLargestArmy || p.mustDiscardCount > 0) && (
              <div className="award-row">
                {p.hasLongestRoad && <span className="award-badge">Longest Road (+2)</span>}
                {p.hasLargestArmy && <span className="award-badge">Largest Army (+2)</span>}
                {p.mustDiscardCount > 0 && (
                  <span
                    className="award-badge"
                    style={{
                      background: 'rgba(248, 113, 113, 0.2)',
                      borderColor: '#f87171',
                      color: '#fecaca',
                    }}
                  >
                    Must discard {p.mustDiscardCount}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}

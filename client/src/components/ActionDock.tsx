import {
  BUILD_COSTS,
  DEV_CARD_LABELS,
  RESOURCE_LABELS,
  RESOURCES,
  hasResources,
} from '@shared/constants';
import {
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalSettlementVertices,
} from '@shared/rules';
import type { ClientGameView, DevCardType } from '@shared/types';
import { ArrowLeftRight, Building2, Castle, Check, HelpCircle, Route, SkipForward, Sparkles, X } from 'lucide-react';
import type { BuildTool } from './HexBoard';
import { RESOURCE_META, ResourceIcon } from './ResourceIcon';

interface ActionDockProps {
  game: ClientGameView;
  buildTool: BuildTool;
  onSelectBuildTool: (tool: BuildTool) => void;
  onBuyDevCard: () => void;
  onPlayKnight: () => void;
  onPlayRoadBuilding: () => void;
  onOpenYearOfPlenty: () => void;
  onOpenMonopoly: () => void;
  onOpenTrade: () => void;
  onOpenRules: () => void;
  onEndTurn: () => void;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
  onExecuteTrade: (tradeId: string, withPlayerId: string) => void;
  onCancelTrade: (tradeId: string) => void;
}

export function ActionDock({
  game,
  buildTool,
  onSelectBuildTool,
  onBuyDevCard,
  onPlayKnight,
  onPlayRoadBuilding,
  onOpenYearOfPlenty,
  onOpenMonopoly,
  onOpenTrade,
  onOpenRules,
  onEndTurn,
  onRespondTrade,
  onExecuteTrade,
  onCancelTrade,
}: ActionDockProps) {
  const mePublic = game.players.find((p) => p.id === game.myPlayerId);
  const myHand = game.me?.resources;
  const active = game.players[game.currentTurnIndex];
  const isMyTurn = active?.id === game.myPlayerId;
  const isMain = isMyTurn && game.phase === 'main';
  const canPlayDevPhase = isMyTurn && (game.phase === 'pre_roll' || game.phase === 'main');

  if (!myHand || !mePublic) return null;

  const canBuildRoad =
    isMain &&
    mePublic.roadsRemaining > 0 &&
    hasResources(myHand, BUILD_COSTS.road) &&
    getLegalRoadEdges(game.board, game.vertexBuildings, game.edgeRoads, game.myPlayerId).length > 0;

  const canBuildSettlement =
    isMain &&
    mePublic.settlementsRemaining > 0 &&
    hasResources(myHand, BUILD_COSTS.settlement) &&
    getLegalSettlementVertices(game.board, game.vertexBuildings, game.edgeRoads, game.myPlayerId)
      .length > 0;

  const canBuildCity =
    isMain &&
    mePublic.citiesRemaining > 0 &&
    hasResources(myHand, BUILD_COSTS.city) &&
    getLegalCityVertices(game.vertexBuildings, game.myPlayerId).length > 0;

  const canBuyDev =
    isMain && game.devDeckCount > 0 && hasResources(myHand, BUILD_COSTS.devCard);

  const trade = game.activeTrade;
  const tradeProposer = trade ? game.players.find((p) => p.id === trade.fromPlayerId) : null;
  const isProposer = trade?.fromPlayerId === game.myPlayerId;
  const isTargetedToMe =
    trade && !isProposer && (trade.toPlayerId === null || trade.toPlayerId === game.myPlayerId);
  const canAffordTrade = trade ? hasResources(myHand, trade.requesting) : false;

  const formatResourceList = (map: Record<string, number>) =>
    RESOURCES.filter((r) => map[r] > 0)
      .map((r) => `${map[r]} ${RESOURCE_LABELS[r]}`)
      .join(', ');

  // Group dev cards for cleaner display
  const devCards = game.me?.devCards ?? [];

  function handlePlayDev(type: DevCardType) {
    if (type === 'knight') onPlayKnight();
    else if (type === 'roadBuilding') onPlayRoadBuilding();
    else if (type === 'yearOfPlenty') onOpenYearOfPlenty();
    else if (type === 'monopoly') onOpenMonopoly();
  }

  return (
    <section className="area-dock panel dock-panel" aria-label="Player hand and actions">
      {/* Live Player-to-Player Trade Offer Banner */}
      {trade && tradeProposer && (
        <div className="trade-banner" role="region" aria-label="Active trade offer">
          <div className="trade-summary">
            <strong>{tradeProposer.name}</strong>
            <span>offers</span>
            <strong style={{ color: '#86efac' }}>{formatResourceList(trade.offering)}</strong>
            <span>for</span>
            <strong style={{ color: '#fde047' }}>{formatResourceList(trade.requesting)}</strong>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
            {isProposer && (
              <>
                {trade.acceptedBy.map((pid) => {
                  const acceptor = game.players.find((p) => p.id === pid);
                  if (!acceptor) return null;
                  return (
                    <button
                      key={pid}
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onExecuteTrade(trade.id, pid)}
                    >
                      <Check size={14} aria-hidden="true" />
                      Trade with {acceptor.name}
                    </button>
                  );
                })}
                {trade.acceptedBy.length === 0 && (
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Waiting for responses...
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => onCancelTrade(trade.id)}
                >
                  <X size={14} aria-hidden="true" />
                  Cancel
                </button>
              </>
            )}

            {isTargetedToMe && (
              <>
                {trade.acceptedBy.includes(game.myPlayerId) ? (
                  <span style={{ fontSize: '0.82rem', color: 'var(--accent-success)', fontWeight: 700 }}>
                    Accepted — waiting on {tradeProposer.name}
                  </span>
                ) : trade.declinedBy.includes(game.myPlayerId) ? (
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Declined</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!canAffordTrade}
                      onClick={() => onRespondTrade(trade.id, true)}
                    >
                      <Check size={14} aria-hidden="true" />
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onRespondTrade(trade.id, false)}
                    >
                      <X size={14} aria-hidden="true" />
                      Decline
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Hand + Action Buttons */}
      <div className="dock-row">
        <div className="resource-hand" aria-label="Your resources">
          {RESOURCES.map((res) => (
            <div key={res} className="resource-chip" title={`${RESOURCE_LABELS[res]} (Bank: ${game.bank[res]})`}>
              <ResourceIcon type={res} size={16} />
              <span>{RESOURCE_META[res].label}</span>
              <span className="resource-count">{myHand[res]}</span>
            </div>
          ))}
        </div>

        <div className="build-bar" role="group" aria-label="Turn actions">
          <button
            type="button"
            className={`btn btn-sm ${buildTool === 'road' ? 'btn-active' : ''}`}
            disabled={!canBuildRoad && buildTool !== 'road'}
            onClick={() => onSelectBuildTool(buildTool === 'road' ? 'none' : 'road')}
            title="Cost: 1 Lumber + 1 Brick"
          >
            <Route size={15} aria-hidden="true" />
            Road (L+B)
          </button>

          <button
            type="button"
            className={`btn btn-sm ${buildTool === 'settlement' ? 'btn-active' : ''}`}
            disabled={!canBuildSettlement && buildTool !== 'settlement'}
            onClick={() => onSelectBuildTool(buildTool === 'settlement' ? 'none' : 'settlement')}
            title="Cost: 1 Lumber + 1 Brick + 1 Wool + 1 Grain"
          >
            <Building2 size={15} aria-hidden="true" />
            Settlement
          </button>

          <button
            type="button"
            className={`btn btn-sm ${buildTool === 'city' ? 'btn-active' : ''}`}
            disabled={!canBuildCity && buildTool !== 'city'}
            onClick={() => onSelectBuildTool(buildTool === 'city' ? 'none' : 'city')}
            title="Cost: 2 Grain + 3 Ore"
          >
            <Castle size={15} aria-hidden="true" />
            City (2G+3O)
          </button>

          <button
            type="button"
            className="btn btn-sm"
            disabled={!canBuyDev}
            onClick={onBuyDevCard}
            title={`Cost: 1 Wool + 1 Grain + 1 Ore (${game.devDeckCount} left in deck)`}
          >
            <Sparkles size={15} aria-hidden="true" />
            Dev Card ({game.devDeckCount})
          </button>

          <button
            type="button"
            className="btn btn-sm"
            disabled={!isMain}
            onClick={onOpenTrade}
          >
            <ArrowLeftRight size={15} aria-hidden="true" />
            Trade
          </button>

          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!isMain}
            onClick={onEndTurn}
          >
            <SkipForward size={15} aria-hidden="true" />
            End Turn
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onOpenRules}
            aria-label="Open rules and building costs"
          >
            <HelpCircle size={15} aria-hidden="true" />
            Costs
          </button>
        </div>
      </div>

      {/* Development Cards Hand */}
      {devCards.length > 0 && (
        <div className="dev-cards-row" aria-label="Your development cards">
          {devCards.map((card) => {
            const meta = DEV_CARD_LABELS[card.type];
            const isVP = card.type === 'victoryPoint';
            const boughtThisTurn = card.boughtTurn === game.turnNumber;
            const playable =
              !isVP &&
              canPlayDevPhase &&
              !game.playedDevCardThisTurn &&
              !boughtThisTurn &&
              (card.type === 'knight' || game.phase === 'main');

            return (
              <button
                key={card.id}
                type="button"
                className="btn btn-sm"
                disabled={!playable}
                title={meta.description}
                onClick={() => handlePlayDev(card.type)}
              >
                <Sparkles size={13} aria-hidden="true" />
                <span>{meta.name}</span>
                {isVP && <span style={{ color: 'var(--accent-gold)' }}>(+1 VP)</span>}
                {!isVP && boughtThisTurn && (
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>(New)</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

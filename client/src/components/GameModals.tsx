import { useEffect, useRef, useState } from 'react';
import {
  DEV_CARD_LABELS,
  PLAYER_COLOR_HEX,
  RESOURCE_LABELS,
  RESOURCES,
  emptyResourceMap,
  totalResources,
} from '@shared/constants';
import { getBestMaritimeRatio } from '@shared/rules';
import type { ClientGameView, ResourceMap, ResourceType } from '@shared/types';
import { ResourceIcon } from './ResourceIcon';

function useModalSync(open: boolean, dialogRef: React.RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, dialogRef]);
}

/* 1. Mandatory Discard Dialog (Roll 7) */
export function DiscardDialog({
  game,
  onDiscard,
}: {
  game: ClientGameView;
  onDiscard: (resources: ResourceMap) => void;
}) {
  const mePublic = game.players.find((p) => p.id === game.myPlayerId);
  const myHand = game.me?.resources;
  const required = game.phase === 'discard' ? (mePublic?.mustDiscardCount ?? 0) : 0;
  const isOpen = required > 0 && Boolean(myHand);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [selection, setSelection] = useState<ResourceMap>(emptyResourceMap());

  useEffect(() => {
    if (isOpen) setSelection(emptyResourceMap());
  }, [isOpen, required]);

  useModalSync(isOpen, dialogRef);

  const selectedTotal = totalResources(selection);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="discard-title"
      onCancel={(e) => e.preventDefault()}
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="discard-title">Robber Activated — Discard {required} Cards</h1>
        </div>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          A 7 was rolled while you held more than 7 resources. Choose {required} cards to return
          to the bank ({selectedTotal} / {required} selected).
        </p>

        {myHand && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {RESOURCES.map((res) => (
              <div
                key={res}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.45rem 0.7rem',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ResourceIcon type={res} size={18} />
                  <strong>{RESOURCE_LABELS[res]}</strong>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    (Have {myHand[res]})
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={selection[res] <= 0}
                    onClick={() => setSelection((s) => ({ ...s, [res]: s[res] - 1 }))}
                    aria-label={`Remove 1 ${RESOURCE_LABELS[res]} from discard`}
                  >
                    −
                  </button>
                  <strong style={{ minInlineSize: '20px', textAlign: 'center' }}>{selection[res]}</strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={selection[res] >= myHand[res] || selectedTotal >= required}
                    onClick={() => setSelection((s) => ({ ...s, [res]: s[res] + 1 }))}
                    aria-label={`Add 1 ${RESOURCE_LABELS[res]} to discard`}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary"
          disabled={selectedTotal !== required}
          onClick={() => onDiscard(selection)}
        >
          Confirm Discard ({selectedTotal}/{required})
        </button>
      </div>
    </dialog>
  );
}

/* 2. Steal Target Picker Dialog */
export function StealDialog({
  game,
  onSteal,
}: {
  game: ClientGameView;
  onSteal: (targetId: string) => void;
}) {
  const active = game.players[game.currentTurnIndex];
  const isOpen =
    active?.id === game.myPlayerId && game.phase === 'steal' && game.stealCandidateIds.length > 0;
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useModalSync(isOpen, dialogRef);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="steal-title"
      onCancel={(e) => e.preventDefault()}
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="steal-title">Choose a Player to Rob</h1>
        </div>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Select an adjacent opponent to steal 1 random resource card from:
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {game.stealCandidateIds.map((pid) => {
            const target = game.players.find((p) => p.id === pid);
            if (!target) return null;
            const meta = PLAYER_COLOR_HEX[target.color];
            return (
              <button
                key={pid}
                type="button"
                className="btn"
                style={{ justifyContent: 'space-between' }}
                onClick={() => onSteal(pid)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    className="color-swatch"
                    style={{ background: meta.fill, border: `2px solid ${meta.stroke}` }}
                  />
                  {target.name}
                </span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  {target.resourceCount} cards
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}

/* 3. Trade Dialog (Maritime + Domestic) */
export function TradeDialog({
  open,
  game,
  onClose,
  onMaritimeTrade,
  onProposeTrade,
}: {
  open: boolean;
  game: ClientGameView;
  onClose: () => void;
  onMaritimeTrade: (give: ResourceType, receive: ResourceType, ratio: 2 | 3 | 4) => void;
  onProposeTrade: (offering: ResourceMap, requesting: ResourceMap, toPlayerId: string | null) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [tab, setTab] = useState<'maritime' | 'player'>('maritime');
  const [giveRes, setGiveRes] = useState<ResourceType>('lumber');
  const [receiveRes, setReceiveRes] = useState<ResourceType>('ore');
  const [offering, setOffering] = useState<ResourceMap>(emptyResourceMap());
  const [requesting, setRequesting] = useState<ResourceMap>(emptyResourceMap());
  const [targetPlayerId, setTargetPlayerId] = useState<string>('all');

  useEffect(() => {
    if (open) {
      setOffering(emptyResourceMap());
      setRequesting(emptyResourceMap());
    }
  }, [open]);

  useModalSync(open, dialogRef);

  const myHand = game.me?.resources ?? emptyResourceMap();
  const bestRatio = getBestMaritimeRatio(game.board, game.vertexBuildings, game.myPlayerId, giveRes);
  const canMaritime =
    giveRes !== receiveRes && myHand[giveRes] >= bestRatio && game.bank[receiveRes] >= 1;

  const canPropose =
    totalResources(offering) > 0 &&
    totalResources(requesting) > 0 &&
    RESOURCES.every((r) => !(offering[r] > 0 && requesting[r] > 0)) &&
    RESOURCES.every((r) => myHand[r] >= offering[r]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="trade-dialog-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="trade-dialog-title">Trade Resources</h1>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'maritime'}
            className={`btn btn-sm ${tab === 'maritime' ? 'btn-active' : ''}`}
            onClick={() => setTab('maritime')}
            style={{ flex: 1 }}
          >
            Bank / Harbors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'player'}
            className={`btn btn-sm ${tab === 'player' ? 'btn-active' : ''}`}
            onClick={() => setTab('player')}
            style={{ flex: 1 }}
          >
            Player Offer
          </button>
        </div>

        {tab === 'maritime' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="field-group">
              <label htmlFor="maritime-give">Give (Your best rate: {bestRatio}:1)</label>
              <select
                id="maritime-give"
                className="input"
                value={giveRes}
                onChange={(e) => setGiveRes(e.target.value as ResourceType)}
              >
                {RESOURCES.map((r) => {
                  const ratio = getBestMaritimeRatio(game.board, game.vertexBuildings, game.myPlayerId, r);
                  return (
                    <option key={r} value={r}>
                      {RESOURCE_LABELS[r]} — Have {myHand[r]} (Rate {ratio}:1)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="maritime-receive">Receive 1 from Bank</label>
              <select
                id="maritime-receive"
                className="input"
                value={receiveRes}
                onChange={(e) => setReceiveRes(e.target.value as ResourceType)}
              >
                {RESOURCES.map((r) => (
                  <option key={r} value={r}>
                    {RESOURCE_LABELS[r]} (Bank has {game.bank[r]})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!canMaritime}
              onClick={() => {
                onMaritimeTrade(giveRes, receiveRes, bestRatio);
                onClose();
              }}
            >
              Trade {bestRatio} {RESOURCE_LABELS[giveRes]} for 1 {RESOURCE_LABELS[receiveRes]}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="field-group">
              <label htmlFor="trade-target-player">Send Offer To</label>
              <select
                id="trade-target-player"
                className="input"
                value={targetPlayerId}
                onChange={(e) => setTargetPlayerId(e.target.value)}
              >
                <option value="all">All Opponents</option>
                {game.players
                  .filter((p) => p.id !== game.myPlayerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <h2 style={{ margin: '0 0 0.4rem', fontSize: '0.9rem' }}>You Give</h2>
                {RESOURCES.map((r) => (
                  <div
                    key={r}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '0.35rem',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem' }}>
                      {RESOURCE_LABELS[r]} ({myHand[r]})
                    </span>
                    <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={offering[r] <= 0}
                        onClick={() => setOffering((o) => ({ ...o, [r]: o[r] - 1 }))}
                      >
                        −
                      </button>
                      <span>{offering[r]}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={offering[r] >= myHand[r] || requesting[r] > 0}
                        onClick={() => setOffering((o) => ({ ...o, [r]: o[r] + 1 }))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <h2 style={{ margin: '0 0 0.4rem', fontSize: '0.9rem' }}>You Want</h2>
                {RESOURCES.map((r) => (
                  <div
                    key={r}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '0.35rem',
                    }}
                  >
                    <span style={{ fontSize: '0.85rem' }}>{RESOURCE_LABELS[r]}</span>
                    <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={requesting[r] <= 0}
                        onClick={() => setRequesting((q) => ({ ...q, [r]: q[r] - 1 }))}
                      >
                        −
                      </button>
                      <span>{requesting[r]}</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={offering[r] > 0}
                        onClick={() => setRequesting((q) => ({ ...q, [r]: q[r] + 1 }))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={!canPropose}
              onClick={() => {
                onProposeTrade(offering, requesting, targetPlayerId === 'all' ? null : targetPlayerId);
                onClose();
              }}
            >
              Propose Trade
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

/* 4. Year of Plenty / Monopoly Modal */
export function ProgressCardDialog({
  mode,
  game,
  onClose,
  onConfirmYearOfPlenty,
  onConfirmMonopoly,
}: {
  mode: 'yearOfPlenty' | 'monopoly' | null;
  game: ClientGameView;
  onClose: () => void;
  onConfirmYearOfPlenty: (r1: ResourceType, r2: ResourceType) => void;
  onConfirmMonopoly: (r: ResourceType) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [r1, setR1] = useState<ResourceType>('ore');
  const [r2, setR2] = useState<ResourceType>('grain');
  const [monoRes, setMonoRes] = useState<ResourceType>('ore');

  useModalSync(mode !== null, dialogRef);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="progress-card-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="progress-card-title">
            {mode === 'yearOfPlenty' ? DEV_CARD_LABELS.yearOfPlenty.name : DEV_CARD_LABELS.monopoly.name}
          </h1>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>

        {mode === 'yearOfPlenty' && (
          <>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {DEV_CARD_LABELS.yearOfPlenty.description}
            </p>
            <div className="field-group">
              <label htmlFor="yop-r1">First Resource</label>
              <select
                id="yop-r1"
                className="input"
                value={r1}
                onChange={(e) => setR1(e.target.value as ResourceType)}
              >
                {RESOURCES.map((r) => (
                  <option key={r} value={r} disabled={game.bank[r] < 1}>
                    {RESOURCE_LABELS[r]} (Bank: {game.bank[r]})
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="yop-r2">Second Resource</label>
              <select
                id="yop-r2"
                className="input"
                value={r2}
                onChange={(e) => setR2(e.target.value as ResourceType)}
              >
                {RESOURCES.map((r) => (
                  <option key={r} value={r} disabled={game.bank[r] < (r === r1 ? 2 : 1)}>
                    {RESOURCE_LABELS[r]} (Bank: {game.bank[r]})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onConfirmYearOfPlenty(r1, r2);
                onClose();
              }}
            >
              Take Resources
            </button>
          </>
        )}

        {mode === 'monopoly' && (
          <>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {DEV_CARD_LABELS.monopoly.description}
            </p>
            <div className="field-group">
              <label htmlFor="mono-res">Resource to Claim</label>
              <select
                id="mono-res"
                className="input"
                value={monoRes}
                onChange={(e) => setMonoRes(e.target.value as ResourceType)}
              >
                {RESOURCES.map((r) => (
                  <option key={r} value={r}>
                    {RESOURCE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onConfirmMonopoly(monoRes);
                onClose();
              }}
            >
              Claim All {RESOURCE_LABELS[monoRes]}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

/* 5. Building Costs & Rules Reference */
export function RulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useModalSync(open, dialogRef);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rules-dialog-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="rules-dialog-title">Building Costs &amp; Quick Rules</h1>
          <button type="button" className="btn btn-sm" onClick={onClose} autoFocus>
            Close
          </button>
        </div>

        <table style={{ inlineSize: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <caption className="visually-hidden">Catan building costs and victory points</caption>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-strong)' }}>
              <th scope="col" style={{ padding: '0.4rem 0' }}>Item</th>
              <th scope="col">Cost</th>
              <th scope="col">Points</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th scope="row" style={{ textAlign: 'left', padding: '0.45rem 0' }}>Road</th>
              <td>1 Lumber, 1 Brick</td>
              <td>Longest Road (+2 at 5+)</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th scope="row" style={{ textAlign: 'left', padding: '0.45rem 0' }}>Settlement</th>
              <td>1 Lumber, 1 Brick, 1 Wool, 1 Grain</td>
              <td>1 VP (1× harvest)</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th scope="row" style={{ textAlign: 'left', padding: '0.45rem 0' }}>City</th>
              <td>2 Grain, 3 Ore</td>
              <td>2 VP (2× harvest)</td>
            </tr>
            <tr>
              <th scope="row" style={{ textAlign: 'left', padding: '0.45rem 0' }}>Dev Card</th>
              <td>1 Wool, 1 Grain, 1 Ore</td>
              <td>Largest Army (+2 at 3+ Knights) / VP</td>
            </tr>
          </tbody>
        </table>

        <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <li><strong>Distance Rule:</strong> Settlements cannot be adjacent (1 edge away) to any existing settlement or city.</li>
          <li><strong>Rolling a 7:</strong> Players holding &gt;7 cards discard half (rounded down); active player moves the Robber and steals 1 random card.</li>
          <li><strong>Dev Cards:</strong> Max 1 non-VP card played per turn, and never on the turn you bought it.</li>
        </ul>
      </div>
    </dialog>
  );
}

/* 6. Victory Celebration Modal */
export function VictoryDialog({
  game,
  onRematch,
}: {
  game: ClientGameView;
  onRematch: () => void;
}) {
  const isOpen = game.phase === 'game_over' && Boolean(game.winnerId);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useModalSync(isOpen, dialogRef);

  const winner = game.players.find((p) => p.id === game.winnerId);
  const me = game.players.find((p) => p.id === game.myPlayerId);
  const sorted = [...game.players].sort((a, b) => (b.totalVP ?? 0) - (a.totalVP ?? 0));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="victory-title"
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="dialog-body">
        <div className="dialog-header">
          <h1 id="victory-title">{winner?.name ?? 'Winner'} Claims Victory!</h1>
        </div>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Final standings across {game.turnNumber} turns (all hidden Victory Point cards revealed):
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {sorted.map((p, idx) => {
            const meta = PLAYER_COLOR_HEX[p.color];
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '8px',
                  background: p.id === game.winnerId ? 'rgba(245, 185, 66, 0.16)' : 'var(--bg-elevated)',
                  border: p.id === game.winnerId ? '1px solid var(--accent-gold)' : '1px solid var(--border-subtle)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <strong>#{idx + 1}</strong>
                  <span
                    className="color-swatch"
                    style={{ background: meta.fill, border: `2px solid ${meta.stroke}` }}
                  />
                  <strong>{p.name}</strong>
                </span>
                <span style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>
                  {p.totalVP ?? p.publicVP} VP
                </span>
              </div>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          {me?.isHost ? (
            <button type="button" className="btn btn-primary" onClick={onRematch}>
              Play Rematch
            </button>
          ) : (
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Waiting for host to start a rematch...
            </span>
          )}
        </div>
      </div>
    </dialog>
  );
}

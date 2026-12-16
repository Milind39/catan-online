import { useState } from 'react';
import { PLAYER_COLORS, PLAYER_COLOR_HEX } from '@shared/constants';
import type { ClientGameView, ClientMessage, PlayerColor } from '@shared/types';
import { Bot, Check, Copy, Play, Plus, Trash2, Users } from 'lucide-react';

interface HomeConnectProps {
  initialRoomCode: string;
  connected: boolean;
  onSend: (msg: ClientMessage) => void;
}

export function HomeConnect({ initialRoomCode, connected, onSend }: HomeConnectProps) {
  const [name, setName] = useState('Settler');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [targetVP, setTargetVP] = useState(10);

  return (
    <main className="lobby-wrap">
      <div className="lobby-card">
        <div className="hero-header">
          <h1>Settlers of Catan Online</h1>
          <p>
            Real-time multiplayer island strategy — create a table and share the link, or fill
            empty seats with AI bots.
          </p>
        </div>

        <div className="field-group">
          <label htmlFor="player-name-input">Your Display Name</label>
          <input
            id="player-name-input"
            className="input"
            type="text"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your name"
          />
        </div>

        <div className="home-grid">
          <section className="panel" aria-labelledby="create-room-heading">
            <h2 id="create-room-heading" className="panel-title">
              Create New Table
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div className="field-group">
                <label htmlFor="max-players-select">Max Players</label>
                <select
                  id="max-players-select"
                  className="input"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                >
                  <option value={2}>2 Players</option>
                  <option value={3}>3 Players</option>
                  <option value={4}>4 Players (Classic)</option>
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="target-vp-select">Victory Points to Win</label>
                <select
                  id="target-vp-select"
                  className="input"
                  value={targetVP}
                  onChange={(e) => setTargetVP(Number(e.target.value))}
                >
                  <option value={8}>8 VP (Quick)</option>
                  <option value={10}>10 VP (Standard)</option>
                  <option value={12}>12 VP (Extended)</option>
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!connected || !name.trim()}
                onClick={() =>
                  onSend({
                    type: 'create_room',
                    playerName: name,
                    settings: { maxPlayers, victoryPointsToWin: targetVP },
                  })
                }
              >
                <Plus size={18} aria-hidden="true" />
                Create Room
              </button>
            </div>
          </section>

          <section className="panel" aria-labelledby="join-room-heading">
            <h2 id="join-room-heading" className="panel-title">
              Join Existing Table
            </h2>
            <form
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinCode.trim() || !name.trim()) return;
                onSend({
                  type: 'join_room',
                  roomCode: joinCode.trim().toUpperCase(),
                  playerName: name,
                });
              }}
            >
              <div className="field-group">
                <label htmlFor="room-code-input">6-Character Room Code</label>
                <input
                  id="room-code-input"
                  className="input"
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M9P2"
                  style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 700 }}
                />
              </div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Ask the host for their room code or open their invite link directly.
              </p>
              <button
                type="submit"
                className="btn"
                disabled={!connected || !name.trim() || joinCode.trim().length < 4}
              >
                <Users size={18} aria-hidden="true" />
                Join Room
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}

interface RoomLobbyProps {
  game: ClientGameView;
  onSend: (msg: ClientMessage) => void;
  onLeave: () => void;
}

export function RoomLobby({ game, onSend, onLeave }: RoomLobbyProps) {
  const [copied, setCopied] = useState(false);
  const me = game.players.find((p) => p.id === game.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${game.roomCode}`;

  const canStart =
    isHost &&
    game.players.length >= 2 &&
    game.players.every((p) => p.isHost || p.isBot || p.ready);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback noop
    }
  }

  return (
    <main className="lobby-wrap">
      <div className="lobby-card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', color: 'var(--accent-gold)' }}>
              Table Lobby — {game.roomCode}
            </h1>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              {game.players.length} / {game.settings.maxPlayers} players seated · First to{' '}
              {game.settings.victoryPointsToWin} VP wins
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn" onClick={copyInvite}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? 'Invite Link Copied' : 'Copy Invite Link'}
            </button>
            <button type="button" className="btn btn-danger" onClick={onLeave}>
              Leave
            </button>
          </div>
        </div>

        <section className="panel" aria-labelledby="seats-heading">
          <h2 id="seats-heading" className="panel-title">
            Players &amp; Colors
          </h2>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            {game.players.map((p) => {
              const colorMeta = PLAYER_COLOR_HEX[p.color];
              const isMe = p.id === game.myPlayerId;
              return (
                <li
                  key={p.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.55rem 0.75rem',
                    borderRadius: '10px',
                    background: 'var(--bg-elevated)',
                    border: isMe ? '1px solid var(--accent-gold)' : '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span
                      className="color-swatch"
                      style={{ background: colorMeta.fill, border: `2px solid ${colorMeta.stroke}` }}
                      aria-hidden="true"
                    />
                    <strong>{p.name}</strong>
                    {p.isHost && (
                      <span className="award-badge">Host</span>
                    )}
                    {p.isBot && (
                      <span className="award-badge" style={{ borderColor: '#38bdf8', color: '#bae6fd' }}>
                        AI Bot
                      </span>
                    )}
                    {!p.connected && !p.isBot && (
                      <span style={{ fontSize: '0.78rem', color: 'var(--accent-danger)' }}>
                        (Offline)
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {isMe && (
                      <div style={{ display: 'flex', gap: '0.3rem' }} role="group" aria-label="Choose your color">
                        {PLAYER_COLORS.map((c: PlayerColor) => {
                          const meta = PLAYER_COLOR_HEX[c];
                          const takenByHuman = game.players.some(
                            (other) => other.id !== p.id && !other.isBot && other.color === c
                          );
                          return (
                            <button
                              key={c}
                              type="button"
                              className={`btn btn-sm ${p.color === c ? 'btn-active' : ''}`}
                              disabled={takenByHuman}
                              aria-label={`Select color ${meta.name}`}
                              onClick={() => onSend({ type: 'set_color', color: c })}
                              style={{ minInlineSize: '30px', padding: '0 0.45rem' }}
                            >
                              <span
                                className="color-swatch"
                                style={{ background: meta.fill, border: `1px solid ${meta.stroke}` }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <span
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: p.ready || p.isHost || p.isBot ? 'var(--accent-success)' : 'var(--text-muted)',
                      }}
                    >
                      {p.ready || p.isHost || p.isBot ? 'Ready' : 'Not Ready'}
                    </span>

                    {isHost && p.isBot && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => onSend({ type: 'remove_bot', botId: p.id })}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {isHost && game.players.length < game.settings.maxPlayers && (
              <button
                type="button"
                className="btn"
                onClick={() => onSend({ type: 'add_bot' })}
              >
                <Bot size={17} aria-hidden="true" />
                Add AI Bot
              </button>
            )}
            {isHost && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem' }}>
                Win VP:
                <select
                  className="input"
                  style={{ minBlockSize: '34px', padding: '0.2rem 0.5rem' }}
                  value={game.settings.victoryPointsToWin}
                  onChange={(e) =>
                    onSend({
                      type: 'update_settings',
                      settings: { victoryPointsToWin: Number(e.target.value) },
                    })
                  }
                >
                  <option value={8}>8</option>
                  <option value={10}>10</option>
                  <option value={12}>12</option>
                </select>
              </label>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {!isHost && me && (
              <button
                type="button"
                className={`btn ${me.ready ? '' : 'btn-primary'}`}
                onClick={() => onSend({ type: 'set_ready', ready: !me.ready })}
              >
                {me.ready ? 'Unready' : 'Ready Up'}
              </button>
            )}
            {isHost && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canStart}
                onClick={() => onSend({ type: 'start_game' })}
              >
                <Play size={17} aria-hidden="true" />
                Start Match
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

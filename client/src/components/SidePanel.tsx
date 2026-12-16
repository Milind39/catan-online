import { useEffect, useRef, useState } from 'react';
import { PLAYER_COLOR_HEX } from '@shared/constants';
import type { ClientGameView } from '@shared/types';
import { MessageSquare, ScrollText, Send } from 'lucide-react';

interface SidePanelProps {
  game: ClientGameView;
  onSendChat: (text: string) => void;
}

export function SidePanel({ game, onSendChat }: SidePanelProps) {
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  const [draft, setDraft] = useState('');
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [game.logs.length, game.chat.length, tab]);

  return (
    <aside className="area-sidebar" aria-label="Game log and chat">
      <div className="panel sidebar-panel">
        <div className="tab-bar" role="tablist" aria-label="Sidebar view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'log'}
            className={`btn btn-sm ${tab === 'log' ? 'btn-active' : ''}`}
            onClick={() => setTab('log')}
            style={{ flex: 1 }}
          >
            <ScrollText size={15} aria-hidden="true" />
            Log ({game.logs.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chat'}
            className={`btn btn-sm ${tab === 'chat' ? 'btn-active' : ''}`}
            onClick={() => setTab('chat')}
            style={{ flex: 1 }}
          >
            <MessageSquare size={15} aria-hidden="true" />
            Chat ({game.chat.length})
          </button>
        </div>

        {tab === 'log' ? (
          <div className="feed-list" aria-label="Match event log">
            {game.logs.map((entry) => (
              <div key={entry.id} className={`log-item ${entry.kind}`}>
                {entry.text}
              </div>
            ))}
            <div ref={feedEndRef} />
          </div>
        ) : (
          <>
            <div className="feed-list" aria-label="Table chat messages">
              {game.chat.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                  No messages yet. Say hello to the table!
                </p>
              ) : (
                game.chat.map((msg) => {
                  const color = PLAYER_COLOR_HEX[msg.color];
                  return (
                    <div key={msg.id} className="log-item" style={{ borderLeftColor: color.fill }}>
                      <strong style={{ color: '#f8fafc' }}>{msg.playerName}: </strong>
                      <span>{msg.text}</span>
                    </div>
                  );
                })
              )}
              <div ref={feedEndRef} />
            </div>
            <form
              className="chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!draft.trim()) return;
                onSendChat(draft);
                setDraft('');
              }}
            >
              <label htmlFor="table-chat-input" className="visually-hidden">
                Chat message
              </label>
              <input
                id="table-chat-input"
                className="input"
                type="text"
                maxLength={240}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Send a message..."
              />
              <button type="submit" className="btn btn-sm btn-primary" aria-label="Send message">
                <Send size={15} aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </div>
    </aside>
  );
}

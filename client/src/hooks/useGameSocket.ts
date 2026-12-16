import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientGameView, ClientMessage, ServerMessage } from '@shared/types';

const SESSION_KEY = 'catan_online_session_v1';

interface StoredSession {
  roomCode: string;
  playerId: string;
  playerToken: string;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null): void {
  try {
    if (session) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function useGameSocket() {
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState<ClientGameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionallyClosedRef = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      const stored = readStoredSession();
      if (stored) {
        ws.send(
          JSON.stringify({
            type: 'reconnect',
            roomCode: stored.roomCode,
            playerToken: stored.playerToken,
          } satisfies ClientMessage)
        );
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as ServerMessage;
        if (msg.type === 'session_joined') {
          writeStoredSession({
            roomCode: msg.roomCode,
            playerId: msg.playerId,
            playerToken: msg.playerToken,
          });
          const url = new URL(window.location.href);
          url.searchParams.set('room', msg.roomCode);
          window.history.replaceState({}, '', url.toString());
        } else if (msg.type === 'state_update') {
          setGameState(msg.state);
        } else if (msg.type === 'error') {
          setError(msg.message);
          // If reconnect token failed, clear stale session
          if (msg.message.includes('session token') || msg.message.includes('was not found')) {
            writeStoredSession(null);
          }
        }
      } catch {
        // Ignore malformed server message
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (!intentionallyClosedRef.current) {
        reconnectTimerRef.current = setTimeout(() => {
          connect();
        }, 1500);
      }
    };
  }, []);

  useEffect(() => {
    intentionallyClosedRef.current = false;
    connect();
    return () => {
      intentionallyClosedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(t);
  }, [error]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError('Connection to game server is offline. Reconnecting...');
      return;
    }
    ws.send(JSON.stringify(msg));
  }, []);

  const leaveRoom = useCallback(() => {
    writeStoredSession(null);
    setGameState(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    // Reconnect fresh socket to clear server session mapping
    wsRef.current?.close();
  }, []);

  return {
    connected,
    gameState,
    error,
    clearError,
    send,
    leaveRoom,
  };
}

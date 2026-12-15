import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const roomManager = new RoomManager(450);

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: roomManager.getActiveRoomCount() });
});

app.get('/api/rooms/:code', (req, res) => {
  const summary = roomManager.getRoomSummary(req.params.code);
  if (!summary) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json(summary);
});

wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    roomManager.handleMessage(ws, data.toString());
  });

  ws.on('close', () => {
    roomManager.handleDisconnect(ws);
  });
});

// Cleanup idle abandoned rooms every 5 minutes
setInterval(() => {
  roomManager.cleanupStaleRooms();
}, 5 * 60 * 1000).unref();

// Serve built React SPA in production
const __dirname = dirname(fileURLToPath(import.meta.url));
const clientDistCandidates = [
  resolve(__dirname, '../../client'),
  resolve(__dirname, '../../../dist/client'),
  resolve(process.cwd(), 'dist/client'),
];
const clientDist = clientDistCandidates.find((dir) => existsSync(resolve(dir, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(resolve(clientDist, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Catan Online server listening on http://0.0.0.0:${PORT} (ws path: /ws)`);
});

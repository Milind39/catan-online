# Catan Online

Real-time online multiplayer **Settlers of Catan** built with React, TypeScript, Vite, Express, and WebSockets (`ws`).

## Features

- **Authoritative Server Rules Engine**: Complete 2–4 player Catan ruleset including snake-draft setup, Distance Rule, 6/8 non-adjacency, bank scarcity, rolling 7 discards, Robber movement & stealing, Development Cards, Longest Road (with cycle and split-road handling), Largest Army, and per-player hand masking.
- **Online Rooms & AI Bots**: Create tables with 6-character invite codes (`?room=CODE`), reconnect seamlessly via session tokens, and fill open seats with AI bots.
- **Interactive SVG Island Board**: Hex tiles, probability tokens, coastal harbors (`3:1` & `2:1`), pulsing legal build targets, maritime & player-to-player trade offers, live event log, and table chat.

## Getting Started

```bash
npm install
npm run dev
```

- Client dev server: `http://localhost:5173`
- Backend / WebSocket server: `http://localhost:3001`

## Production Build & Tests

```bash
npm run typecheck
npm test
npm run build
npm start
```

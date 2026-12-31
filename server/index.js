import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { getLanAddresses, getPrimaryLanIp } from './network.js';
import { RoomManager, GAME_LIST, STAMP_PALETTE, STAMP_SHAPES } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const rooms = new RoomManager();

function getBaseUrl(req) {
  const lanIp = getPrimaryLanIp();
  const hostHeader = req?.headers?.host;
  if (hostHeader && !hostHeader.startsWith('localhost') && !hostHeader.startsWith('127.0.0.1')) {
    return `http://${hostHeader}`;
  }
  return `http://${lanIp}:${PORT}`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    // API: Server & LAN network info
    if (pathname === '/api/info') {
      const addresses = getLanAddresses();
      const primaryIp = addresses[0]?.address || 'localhost';
      const baseUrl = `http://${primaryIp}:${PORT}`;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          port: PORT,
          primaryIp,
          baseUrl,
          addresses: addresses.map((a) => ({ ...a, url: `http://${a.address}:${PORT}` })),
          games: GAME_LIST,
          stamps: { palette: STAMP_PALETTE, shapes: STAMP_SHAPES },
          openRooms: rooms.listOpenRooms()
        })
      );
      return;
    }

    // API: SVG QR code for any room or landing URL
    if (pathname === '/api/qr') {
      const roomCode = (urlObj.searchParams.get('room') || '').trim().toUpperCase();
      const baseUrl = getBaseUrl(req);
      const targetUrl = roomCode ? `${baseUrl}/?room=${encodeURIComponent(roomCode)}` : baseUrl;
      const svg = await QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 1,
        color: { dark: '#171513', light: '#FFFDF8' }
      });
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(svg);
      return;
    }

    // Friendly route for TV/shared table display
    let filePath = pathname === '/' ? '/index.html' : pathname === '/host' || pathname === '/tv' ? '/host.html' : pathname;
    const resolved = path.normalize(path.join(PUBLIC_DIR, filePath));
    if (!resolved.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Tiltott útvonal');
      return;
    }

    try {
      const data = await fs.readFile(resolved);
      const ext = path.extname(resolved);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Az oldal nem található.');
    }
  } catch (err) {
    console.error('[HTTP hiba]', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Szerverhiba történt.');
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });

function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const { type } = msg;

    if (type === 'ping') {
      send(ws, { type: 'pong', ts: Date.now() });
      return;
    }

    if (type === 'create_room') {
      const room = rooms.createRoom();
      if (msg.asHostDisplay) {
        rooms.attachHostDisplay(room, ws);
        send(ws, { type: 'room_created', roomCode: room.code });
        return;
      }
      const res = rooms.joinPlayer(room, ws, {
        name: msg.name,
        stampShape: msg.stampShape,
        stampColor: msg.stampColor
      });
      if (!res.ok) {
        rooms.rooms.delete(room.code);
        send(ws, { type: 'error', message: res.error });
      }
      return;
    }

    if (type === 'join_room') {
      const room = rooms.getRoom(msg.roomCode);
      if (!room) {
        send(ws, {
          type: 'error',
          message: 'Nem található ilyen szobakód. Ellenőrizd a 4 betűt!',
          clearSession: Boolean(msg.token)
        });
        return;
      }
      if (msg.asHostDisplay) {
        rooms.attachHostDisplay(room, ws);
        return;
      }
      const res = rooms.joinPlayer(room, ws, {
        name: msg.name,
        token: msg.token,
        stampShape: msg.stampShape,
        stampColor: msg.stampColor
      });
      if (!res.ok) {
        send(ws, { type: 'error', message: res.error, clearSession: Boolean(msg.token) });
      }
      return;
    }

    const room = rooms.getRoom(ws._roomCode);
    if (!room) {
      send(ws, { type: 'error', message: 'A szobakapcsolat megszakadt.' });
      return;
    }

    if (type === 'leave_room') {
      rooms.leavePlayer(room, ws._playerId);
      send(ws, { type: 'left_room' });
      return;
    }

    if (type === 'select_game') {
      const res = rooms.selectGame(room, ws._playerId, msg.gameId);
      if (!res.ok) send(ws, { type: 'error', message: res.error });
      return;
    }

    if (type === 'toggle_shots') {
      const res = rooms.toggleShotsMode(room, ws._playerId, msg.enabled);
      if (!res.ok) send(ws, { type: 'error', message: res.error });
      return;
    }

    if (type === 'start_game') {
      const res = rooms.startGame(room, ws._playerId, msg.options || {});
      if (!res.ok) send(ws, { type: 'error', message: res.error });
      return;
    }

    if (type === 'return_lobby') {
      const player = room.players.get(ws._playerId);
      if (!player || !player.isHost) {
        send(ws, { type: 'error', message: 'Csak a házigazda léphet vissza a szobába.' });
        return;
      }
      rooms.stopGame(room);
      return;
    }

    if (type === 'reset_scores') {
      const res = rooms.resetScores(room, ws._playerId);
      if (!res.ok) send(ws, { type: 'error', message: res.error });
      return;
    }

    if (type === 'kick_player') {
      const res = rooms.kickPlayer(room, ws._playerId, msg.targetId);
      if (!res.ok) send(ws, { type: 'error', message: res.error });
      return;
    }

    if (type === 'game_action') {
      const res = rooms.handleGameAction(room, ws._playerId, msg.action, msg.payload);
      if (res && !res.ok && res.error) {
        send(ws, { type: 'error', message: res.error });
      }
      return;
    }
  });

  ws.on('close', () => {
    rooms.handleDisconnect(ws);
  });
});

// Heartbeat every 20s to detect dropped mobile sockets cleanly
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 20_000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, '0.0.0.0', async () => {
  const addresses = getLanAddresses();
  const primaryIp = addresses[0]?.address || 'localhost';
  const mainUrl = `http://${primaryIp}:${PORT}`;
  const tvUrl = `http://${primaryIp}:${PORT}/host`;

  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║        HÁZISZABÁLY — Helyi Hálózatos Társasjáték         ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');
  console.log(`  Telefonos csatlakozás (Android & iOS):  ${mainUrl}`);
  console.log(`  Közös asztali / TV kijelző (opcionális): ${tvUrl}`);
  if (addresses.length > 1) {
    console.log('\n  További helyi hálózati címek:');
    for (const addr of addresses.slice(1, 4)) {
      console.log(`    • http://${addr.address}:${PORT}  (${addr.name})`);
    }
  }
  console.log('\n  Olvasd be a telefonod kamerájával (ugyanazon a Wi-Fi-n):\n');
  try {
    const asciiQr = await QRCode.toString(mainUrl, { type: 'terminal', small: true });
    console.log(asciiQr);
  } catch {
    console.log(`  Nyisd meg a böngészőben: ${mainUrl}\n`);
  }
  console.log('  Tipp: Ha a telefonok nem érik el, engedélyezd a Node.js-t a Windows Tűzfalban (privát hálózat).\n');
});

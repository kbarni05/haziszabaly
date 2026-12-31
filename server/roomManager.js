import crypto from 'node:crypto';
import * as coverStory from './games/coverStory.js';
import * as dialIn from './games/dialIn.js';
import * as counterfeit from './games/counterfeit.js';
import * as underPressure from './games/underPressure.js';
import * as brokenPhone from './games/brokenPhone.js';
import * as mostLikely from './games/mostLikely.js';
import * as drinktionary from './games/drinktionary.js';
import * as impostor from './games/impostor.js';
import * as headsUp from './games/headsUp.js';
import * as fishbowl from './games/fishbowl.js';
import * as quiplash from './games/quiplash.js';
import {
  UNO_NO_MERCY_META,
  UNO_FLIP_META,
  UNO_ALL_WILD_META,
  createUnoGame
} from './games/unoEngine.js';

const unoNoMercy = { meta: UNO_NO_MERCY_META, createGame: (r, o, h) => createUnoGame('no-mercy', r, o, h) };
const unoFlip = { meta: UNO_FLIP_META, createGame: (r, o, h) => createUnoGame('flip', r, o, h) };
const unoAllWild = { meta: UNO_ALL_WILD_META, createGame: (r, o, h) => createUnoGame('all-wild', r, o, h) };

export const GAME_REGISTRY = {
  'uno-no-mercy': unoNoMercy,
  'uno-flip': unoFlip,
  'uno-all-wild': unoAllWild,
  'cover-story': coverStory,
  'impostor': impostor,
  'most-likely': mostLikely,
  'drinktionary': drinktionary,
  'broken-phone': brokenPhone,
  'quiplash': quiplash,
  'heads-up': headsUp,
  'fishbowl': fishbowl,
  'dial-in': dialIn,
  'counterfeit': counterfeit,
  'under-pressure': underPressure
};

export const GAME_LIST = Object.values(GAME_REGISTRY).map((g) => g.meta);

// Clean 4-letter codes: no O/I/L/0/1 confusion when shouted across a table
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';

const STAMP_PALETTE = [
  { id: 'vermilion', hex: '#D9422B', name: 'Cinóber' },
  { id: 'cobalt', hex: '#1D4ED8', name: 'Kobalt' },
  { id: 'forest', hex: '#1E6B45', name: 'Erdőzöld' },
  { id: 'ochre', hex: '#C78A16', name: 'Okker' },
  { id: 'plum', hex: '#7A2E6D', name: 'Szilva' },
  { id: 'teal', hex: '#0F6E78', name: 'Pávakék' },
  { id: 'rust', hex: '#A4421F', name: 'Rozsda' },
  { id: 'ink', hex: '#262320', name: 'Szén' }
];

const STAMP_SHAPES = ['sun', 'diamond', 'clover', 'arch', 'star', 'eye', 'bolt', 'wave', 'crown', 'spiral'];

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.cleanupTimer = setInterval(() => this.pruneEmptyRooms(), 60_000);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  createRoom() {
    const code = this.generateCode();
    const room = {
      code,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      players: new Map(), // playerId -> player object
      tokens: new Map(), // token -> playerId
      hostDisplays: new Set(), // ws connections watching /host
      selectedGameId: 'cover-story',
      shotsMode: true,
      game: null,
      gameId: null,
      gameMeta: null,
      sessionStats: new Map() // playerId -> total wins/points across games
    };
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(String(code).trim().toUpperCase()) || null;
  }

  listOpenRooms() {
    const out = [];
    for (const room of this.rooms.values()) {
      const activeCount = Array.from(room.players.values()).filter((p) => p.connected).length;
      if (room.players.size > 0 || room.hostDisplays.size > 0) {
        out.push({
          code: room.code,
          playerCount: room.players.size,
          activeCount,
          inGame: Boolean(room.game),
          gameTitle: room.gameMeta ? room.gameMeta.title : null
        });
      }
    }
    return out;
  }

  assignStamp(room, preferredShape, preferredColor) {
    const usedShapes = new Set(Array.from(room.players.values()).map((p) => p.stamp.shape));
    const usedColors = new Set(Array.from(room.players.values()).map((p) => p.stamp.colorId));

    const shape =
      preferredShape && STAMP_SHAPES.includes(preferredShape)
        ? preferredShape
        : STAMP_SHAPES.find((s) => !usedShapes.has(s)) || STAMP_SHAPES[room.players.size % STAMP_SHAPES.length];

    const colorObj =
      STAMP_PALETTE.find((c) => c.id === preferredColor) ||
      STAMP_PALETTE.find((c) => !usedColors.has(c.id)) ||
      STAMP_PALETTE[room.players.size % STAMP_PALETTE.length];

    return { shape, colorId: colorObj.id, hex: colorObj.hex };
  }

  joinPlayer(room, ws, { name, token, stampShape, stampColor }) {
    room.lastActivity = Date.now();
    const cleanName = String(name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 18);

    // 1. Reconnect existing player by token
    if (token && room.tokens.has(token)) {
      const existingId = room.tokens.get(token);
      const player = room.players.get(existingId);
      if (player) {
        if (player.ws && player.ws !== ws && player.ws.readyState === 1) {
          try {
            player.ws.close(4001, 'Átjelentkeztél egy másik fülön.');
          } catch {}
        }
        player.ws = ws;
        player.connected = true;
        if (cleanName) player.name = cleanName;
        if (stampShape || stampColor) {
          player.stamp = this.assignStamp(room, stampShape || player.stamp.shape, stampColor || player.stamp.colorId);
        }
        ws._roomCode = room.code;
        ws._playerId = player.id;
        ws._role = 'player';
        if (room.game && room.game.onPlayerReconnect) {
          room.game.onPlayerReconnect(player.id);
        }
        this.broadcastRoom(room);
        return { ok: true, player, reconnected: true };
      }
    }

    // 2. New player
    if (!cleanName) {
      return { ok: false, error: 'Adj meg egy becenevet a csatlakozáshoz!' };
    }
    if (room.players.size >= 10) {
      return { ok: false, error: 'Ez a szoba megtelt (maximum 10 játékos).' };
    }
    if (room.game) {
      return { ok: false, error: 'A kör már elindult ebben a szobában. Várd meg a végét!' };
    }

    // Prevent duplicate names (append number gently if needed)
    let finalName = cleanName;
    const lowerNames = new Set(Array.from(room.players.values()).map((p) => p.name.toLowerCase()));
    if (lowerNames.has(finalName.toLowerCase())) {
      let suffix = 2;
      while (lowerNames.has(`${finalName} ${suffix}`.toLowerCase())) suffix++;
      finalName = `${finalName} ${suffix}`.slice(0, 18);
    }

    const id = 'p_' + crypto.randomBytes(5).toString('hex');
    const newToken = crypto.randomBytes(16).toString('hex');
    const hasHost = Array.from(room.players.values()).some((p) => p.isHost);

    const player = {
      id,
      token: newToken,
      name: finalName,
      stamp: this.assignStamp(room, stampShape, stampColor),
      score: 0,
      isHost: !hasHost,
      connected: true,
      joinedAt: Date.now(),
      ws
    };

    room.players.set(id, player);
    room.tokens.set(newToken, id);
    ws._roomCode = room.code;
    ws._playerId = id;
    ws._role = 'player';

    this.broadcastRoom(room);
    return { ok: true, player, reconnected: false };
  }

  attachHostDisplay(room, ws) {
    room.lastActivity = Date.now();
    room.hostDisplays.add(ws);
    ws._roomCode = room.code;
    ws._role = 'host_display';
    this.sendHostDisplayState(room, ws);
  }

  handleDisconnect(ws) {
    const room = this.getRoom(ws._roomCode);
    if (!room) return;

    if (ws._role === 'host_display') {
      room.hostDisplays.delete(ws);
      return;
    }

    const player = room.players.get(ws._playerId);
    if (!player || player.ws !== ws) return;

    player.connected = false;
    player.ws = null;
    room.lastActivity = Date.now();

    if (room.game && room.game.onPlayerDisconnect) {
      room.game.onPlayerDisconnect(player.id);
    }

    this.ensureHost(room);
    this.broadcastRoom(room);
  }

  leavePlayer(room, playerId) {
    const player = room.players.get(playerId);
    if (!player) return;
    if (player.ws) {
      player.ws._roomCode = null;
      player.ws._playerId = null;
    }
    room.tokens.delete(player.token);
    room.players.delete(playerId);

    // If a game is active and player count drops below 2, gracefully return to lobby
    if (room.game && room.players.size < 2) {
      this.stopGame(room, 'Túl kevés játékos maradt a kör folytatásához.');
      return;
    }

    this.ensureHost(room);
    this.broadcastRoom(room);
  }

  kickPlayer(room, requesterId, targetId) {
    const requester = room.players.get(requesterId);
    if (!requester || !requester.isHost) return { ok: false, error: 'Csak a házigazda távolíthat el játékost.' };
    if (requesterId === targetId) return { ok: false, error: 'Saját magadat nem dobhatod ki.' };
    const target = room.players.get(targetId);
    if (!target) return { ok: false, error: 'A játékos nem található.' };

    if (target.ws && target.ws.readyState === 1) {
      this.sendJson(target.ws, { type: 'kicked', message: 'A házigazda eltávolított a szobából.' });
      try {
        target.ws.close(4002, 'Kicked');
      } catch {}
    }
    this.leavePlayer(room, targetId);
    return { ok: true };
  }

  ensureHost(room) {
    const players = Array.from(room.players.values());
    if (players.length === 0) return;
    const currentHost = players.find((p) => p.isHost && p.connected);
    if (currentHost) return;
    const nextHost = players.find((p) => p.connected) || players[0];
    for (const p of players) p.isHost = p.id === nextHost.id;
  }

  selectGame(room, playerId, gameId) {
    const player = room.players.get(playerId);
    if (!player || !player.isHost) return { ok: false, error: 'Csak a házigazda választhat játékot.' };
    if (!GAME_REGISTRY[gameId]) return { ok: false, error: 'Ismeretlen játék.' };
    if (room.game) return { ok: false, error: 'Előbb fejezzétek be az aktuális kört.' };
    room.selectedGameId = gameId;
    room.lastActivity = Date.now();
    this.broadcastRoom(room);
    return { ok: true };
  }

  toggleShotsMode(room, playerId, enabled) {
    const player = room.players.get(playerId);
    if (!player || !player.isHost) return { ok: false, error: 'Csak a házigazda kapcsolhatja a Buli / Feles módot.' };
    room.shotsMode = typeof enabled === 'boolean' ? enabled : !room.shotsMode;
    room.lastActivity = Date.now();
    this.broadcastRoom(room);
    return { ok: true };
  }

  startGame(room, playerId, options = {}) {
    const player = room.players.get(playerId);
    if (!player || !player.isHost) {
      return { ok: false, error: 'Csak a házigazda indíthatja a játékot.' };
    }
    const gameId = options.gameId || room.selectedGameId;
    const mod = GAME_REGISTRY[gameId];
    if (!mod) return { ok: false, error: 'Ismeretlen játék.' };

    const activePlayers = Array.from(room.players.values()).filter((p) => p.connected);
    if (activePlayers.length < mod.meta.minPlayers) {
      return {
        ok: false,
        error: `A(z) ${mod.meta.title} játékhoz legalább ${mod.meta.minPlayers} aktív játékos kell (jelenleg: ${activePlayers.length}).`
      };
    }

    // Remove disconnected ghosts before starting a new game so no one blocks turns
    for (const p of Array.from(room.players.values())) {
      if (!p.connected) {
        room.tokens.delete(p.token);
        room.players.delete(p.id);
      }
    }

    if (room.game && room.game.cleanup) {
      room.game.cleanup();
    }

    room.selectedGameId = gameId;
    room.gameId = gameId;
    room.gameMeta = mod.meta;
    room.lastActivity = Date.now();

    let initialized = false;
    const helpers = {
      broadcast: () => {
        if (initialized) this.broadcastRoom(room);
      },
      addScore: (pid, delta) => {
        const target = room.players.get(pid);
        if (target) {
          target.score = Math.max(0, target.score + delta);
        }
      },
      getPlayers: () =>
        Array.from(room.players.values()).map((p) => ({
          id: p.id,
          name: p.name,
          stamp: p.stamp,
          score: p.score,
          isHost: p.isHost,
          connected: p.connected
        })),
      endGame: () => {
        this.stopGame(room);
      }
    };

    room.game = mod.createGame(room, options, helpers);
    initialized = true;
    this.broadcastRoom(room);
    return { ok: true };
  }

  stopGame(room, notice) {
    if (room.game && room.game.cleanup) {
      room.game.cleanup();
    }
    room.game = null;
    room.gameId = null;
    room.gameMeta = null;
    room.lastActivity = Date.now();
    this.broadcastRoom(room, notice);
  }

  resetScores(room, playerId) {
    const player = room.players.get(playerId);
    if (!player || !player.isHost) return { ok: false, error: 'Csak a házigazda nullázhatja a pontokat.' };
    for (const p of room.players.values()) {
      p.score = 0;
    }
    this.broadcastRoom(room, 'A pontszámok nullázva lettek.');
    return { ok: true };
  }

  handleGameAction(room, playerId, action, payload) {
    if (!room.game) return { ok: false, error: 'Jelenleg nincs aktív játék.' };
    room.lastActivity = Date.now();
    return room.game.onAction(playerId, action, payload || {}) || { ok: true };
  }

  serializePlayers(room) {
    return Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      stamp: p.stamp,
      score: p.score,
      isHost: p.isHost,
      connected: p.connected
    }));
  }

  broadcastRoom(room, notice = null) {
    const players = this.serializePlayers(room);
    const base = {
      type: 'state',
      roomCode: room.code,
      selectedGameId: room.selectedGameId,
      shotsMode: room.shotsMode,
      gameId: room.gameId,
      gameMeta: room.gameMeta,
      games: GAME_LIST,
      players,
      notice
    };

    for (const player of room.players.values()) {
      if (!player.ws || player.ws.readyState !== 1) continue;
      const gameState = room.game ? room.game.getPlayerView(player.id) : null;
      this.sendJson(player.ws, {
        ...base,
        me: {
          id: player.id,
          name: player.name,
          isHost: player.isHost,
          stamp: player.stamp,
          score: player.score,
          token: player.token
        },
        gameState
      });
    }

    for (const hostWs of room.hostDisplays) {
      if (hostWs.readyState !== 1) continue;
      this.sendHostDisplayState(room, hostWs, notice);
    }
  }

  sendHostDisplayState(room, ws, notice = null) {
    const players = this.serializePlayers(room);
    const gameState = room.game ? room.game.getHostView() : null;
    this.sendJson(ws, {
      type: 'host_state',
      roomCode: room.code,
      selectedGameId: room.selectedGameId,
      shotsMode: room.shotsMode,
      gameId: room.gameId,
      gameMeta: room.gameMeta,
      games: GAME_LIST,
      players,
      gameState,
      notice
    });
  }

  sendJson(ws, data) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(data));
    }
  }

  pruneEmptyRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected =
        Array.from(room.players.values()).some((p) => p.connected) || room.hostDisplays.size > 0;
      if (!anyConnected && now - room.lastActivity > 30 * 60_000) {
        if (room.game && room.game.cleanup) room.game.cleanup();
        this.rooms.delete(code);
      }
    }
  }
}

export { STAMP_PALETTE, STAMP_SHAPES };

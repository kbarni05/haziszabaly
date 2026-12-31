import { GameNet } from './net.js';
import { sound } from './sound.js';
import { renderStampSvg, STAMP_SHAPES, STAMP_COLORS } from './stamps.js';
import { mountDrawingCanvas } from './canvas.js';
import { renderDialSvg, bindInteractiveDial } from './dial.js';
import { computeExtraViewKey, patchExtraView, renderExtraGame, shotBanner } from './partyViews.js';
import { RULEBOOKS, GAME_CATEGORIES } from './rulebooks.js';
import { isUnoGame, renderUnoView, resetUnoUiState } from './unoView.js';
import { launchConfetti } from './fx.js';

const appEl = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const SESSION_KEY = 'hs_session_v1';
const PROFILE_KEY = 'hs_profile_v1';

const ui = {
  connected: false,
  serverInfo: null,
  state: null, // Latest server room state
  landingTab: 'join', // 'join' | 'create'
  lobbyCategory: 'all',
  showQrModal: false,
  rulebookGameId: null,
  viewKey: null,
  // Local ephemeral interaction state
  dialValue: 50,
  wagerDoubled: false,
  canvasApi: null,
  canvasAutoSubmitted: false,
  clockRaf: null,
  localClockStartMs: null,
  timerInterval: null,
  lastPhaseNotice: ''
};

function loadProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    return {
      name: raw.name || '',
      shape: raw.shape || STAMP_SHAPES[Math.floor(Math.random() * STAMP_SHAPES.length)],
      color: raw.color || STAMP_COLORS[Math.floor(Math.random() * STAMP_COLORS.length)].id
    };
  } catch {
    return { name: '', shape: 'sun', color: 'vermilion' };
  }
}

function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {}
}

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

function saveSession(roomCode, token) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ roomCode, token }));
  } catch {}
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {}
}

let profile = loadProfile();
const urlParams = new URLSearchParams(location.search);
let prefilledRoom = (urlParams.get('room') || '').trim().toUpperCase().slice(0, 4);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  if (isError) sound.buzz();
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 200ms ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function findPlayer(players, id) {
  return (players || []).find((p) => p.id === id) || { id, name: 'Ismeretlen', stamp: { shape: 'sun', hex: '#181614' }, score: 0 };
}

function formatMs(ms) {
  if (ms == null) return '—';
  return (ms / 1000).toFixed(2).replace('.', ',') + ' mp';
}

function sendAction(action, payload = {}) {
  net.send({ type: 'game_action', action, payload });
}

const net = new GameNet({
  onOpen() {
    ui.connected = true;
    const saved = loadSession();
    if (saved && saved.roomCode && saved.token && (!prefilledRoom || prefilledRoom === saved.roomCode)) {
      ui.autoRejoining = true;
      net.send({
        type: 'join_room',
        roomCode: saved.roomCode,
        token: saved.token,
        name: profile.name,
        stampShape: profile.shape,
        stampColor: profile.color
      });
    } else {
      ui.autoRejoining = false;
      render();
    }
  },
  onClose(wasConnected) {
    ui.connected = false;
    if (wasConnected) {
      toast('Kapcsolat megszakadt — újracsatlakozás…', true);
    }
  },
  onMessage(msg) {
    if (msg.type === 'error') {
      const wasSilentAutoRejoin = Boolean(ui.autoRejoining && !ui.state);
      ui.autoRejoining = false;
      if (msg.clearSession || !ui.state) {
        clearSession();
        ui.state = null;
        ui.viewKey = null;
        render();
      }
      if (!wasSilentAutoRejoin) {
        toast(msg.message || 'Hiba történt.', true);
      }
      return;
    }

    if (msg.type === 'kicked') {
      ui.autoRejoining = false;
      clearSession();
      ui.state = null;
      ui.viewKey = null;
      toast(msg.message || 'Eltávolítottak a szobából.', true);
      fetchServerInfo().then(render);
      return;
    }

    if (msg.type === 'left_room') {
      ui.autoRejoining = false;
      clearSession();
      ui.state = null;
      ui.viewKey = null;
      fetchServerInfo().then(render);
      return;
    }

    if (msg.type === 'state') {
      ui.autoRejoining = false;
      const prevPhase = ui.state?.gameState?.phase;
      const prevGame = ui.state?.gameId;
      ui.state = msg;
      if (msg.me?.token && msg.roomCode) {
        saveSession(msg.roomCode, msg.me.token);
        sound.requestWakeLock();
      }
      if (msg.notice && msg.notice !== ui.lastPhaseNotice) {
        ui.lastPhaseNotice = msg.notice;
        toast(msg.notice);
      }

      // Tactile audio cues on major phase shifts
      const newPhase = msg.gameState?.phase;
      if (newPhase && (newPhase !== prevPhase || msg.gameId !== prevGame)) {
        if (newPhase === 'reveal' || newPhase === 'round_result' || newPhase === 'showcase_result' || newPhase === 'game_over') {
          sound.reveal();
        } else {
          sound.confirm();
        }
        // Reset per-round local state
        ui.dialValue = 50;
        ui.wagerDoubled = false;
        ui.localClockStartMs = null;
        ui.canvasAutoSubmitted = false;
        if (msg.gameId !== prevGame || (newPhase === 'playing' && prevPhase === 'game_over')) {
          resetUnoUiState();
        }
      }

      render();
    }
  }
});

async function fetchServerInfo() {
  try {
    const res = await fetch('/api/info', { cache: 'no-store' });
    if (res.ok) ui.serverInfo = await res.json();
  } catch {}
}

/* ==========================================================================
   TIMER LOOP (Updates any [data-timer-fill] and [data-timer-num] smoothly)
   ========================================================================== */

function ensureTimerLoop() {
  if (ui.timerInterval) return;
  ui.timerInterval = setInterval(() => {
    const deadline = ui.state?.gameState?.deadline;
    const fillEl = appEl.querySelector('[data-timer-fill]');
    const numEl = appEl.querySelector('[data-timer-num]');
    if (!deadline || !fillEl || !numEl) return;

    const totalMs = Number(fillEl.dataset.totalMs || 45000);
    const leftMs = Math.max(0, deadline - Date.now());
    const secs = Math.ceil(leftMs / 1000);
    const pct = Math.max(0, Math.min(100, (leftMs / totalMs) * 100));

    fillEl.style.width = `${pct}%`;
    fillEl.classList.toggle('urgent', secs <= 8);
    numEl.textContent = `${secs} mp`;

    // Auto-submit Counterfeit or Broken Phone drawing 1.5s before deadline so artwork isn't lost!
    if (
      ui.state?.gameId === 'counterfeit' &&
      ui.state?.gameState?.phase === 'draw' &&
      !ui.state?.gameState?.hasSubmittedDrawing &&
      !ui.canvasAutoSubmitted &&
      ui.canvasApi &&
      leftMs <= 1600
    ) {
      ui.canvasAutoSubmitted = true;
      sendAction('submit_drawing', { imageData: ui.canvasApi.exportDataUrl() });
    }
    if (
      ui.state?.gameId === 'broken-phone' &&
      ui.state?.gameState?.phase === 'step' &&
      ui.state?.gameState?.stepMode === 'draw' &&
      !ui.state?.gameState?.hasSubmitted &&
      !ui.canvasAutoSubmitted &&
      ui.canvasApi &&
      leftMs <= 1600
    ) {
      ui.canvasAutoSubmitted = true;
      sendAction('submit_step', { imageData: ui.canvasApi.exportDataUrl() });
    }
  }, 250);
}

function stopClockRaf() {
  if (ui.clockRaf) {
    cancelAnimationFrame(ui.clockRaf);
    ui.clockRaf = null;
  }
}

/* ==========================================================================
   VIEW KEY ROUTING (Prevents blowing away inputs/canvas on live patches)
   ========================================================================== */

function computeViewKey() {
  if (!ui.state) return `landing:${ui.landingTab}`;
  const s = ui.state;
  if (!s.gameId || !s.gameState) {
    return `lobby:${s.roomCode}:${ui.showQrModal ? 'qr' : 'main'}:${ui.lobbyCategory}`;
  }
  const gs = s.gameState;
  if (isUnoGame(s.gameId)) {
    return `uno:${s.gameId}:${gs.phase}:${gs.eventSeq}:${gs.side}`;
  }
  if (s.gameId === 'cover-story') {
    const turnKey = gs.phase === 'clues' ? (gs.currentTurnPlayerId === s.me.id ? 'myturn' : 'wait') : '';
    return `cs:${gs.round}:${gs.phase}:${turnKey}:${gs.isReady ? 1 : 0}`;
  }
  if (s.gameId === 'dial-in') {
    return `di:${gs.round}:${gs.phase}:${gs.isBroadcaster ? 'b' : 'g'}:${gs.myGuess != null ? 'locked' : 'open'}`;
  }
  if (s.gameId === 'counterfeit') {
    return `cf:${gs.phase}:${gs.showcaseIndex}:${gs.hasSubmittedDrawing ? 1 : 0}:${gs.isCurrentArtist ? 'a' : 'g'}:${gs.myFakeTitle ? 'ft' : 'noft'}`;
  }
  if (s.gameId === 'under-pressure') {
    const sub =
      gs.mode === 'clock'
        ? gs.myClockResultMs != null
          ? 'done'
          : gs.myClockStartedAt
          ? 'running'
          : 'idle'
        : gs.mode === 'nerve'
        ? gs.myNerveCashout
          ? 'cashed'
          : 'live'
        : gs.myEstimate
        ? 'sent'
        : 'input';
    return `up:${gs.round}:${gs.mode}:${gs.phase}:${sub}`;
  }
  const extraKey = computeExtraViewKey(s);
  if (extraKey) return extraKey;
  return 'unknown';
}

function updateAccent() {
  const accent =
    ui.state?.gameMeta?.accent ||
    ui.state?.games?.find((g) => g.id === ui.state?.selectedGameId)?.accent ||
    'vermilion';
  document.body.setAttribute('data-accent', accent);
}

function render() {
  updateAccent();
  ensureTimerLoop();

  const nextKey = computeViewKey();
  if (nextKey === ui.viewKey) {
    patchCurrentView();
    return;
  }

  stopClockRaf();
  ui.canvasApi = null;
  ui.viewKey = nextKey;

  if (!ui.state) {
    renderLanding();
    return;
  }

  const s = ui.state;
  if (!s.gameId || !s.gameState) {
    renderLobby();
    return;
  }

  if (s.gameState.phase === 'game_over') {
    renderGameOver();
    return;
  }

  if (isUnoGame(s.gameId)) {
    renderUnoView(appEl, s, {
      esc,
      findPlayer,
      renderTopbar,
      bindTopbar,
      sendAction,
      sound
    });
    return;
  }

  if (s.gameId === 'cover-story') renderCoverStory();
  else if (s.gameId === 'dial-in') renderDialIn();
  else if (s.gameId === 'counterfeit') renderCounterfeit();
  else if (s.gameId === 'under-pressure') renderUnderPressure();
  else {
    renderExtraGame(appEl, s, ui, {
      esc,
      findPlayer,
      renderTopbar,
      bindTopbar,
      renderTimerStrip,
      sendAction,
      sound,
      renderClueFeed
    });
  }
}

function patchCurrentView() {
  if (!ui.state) return;
  const s = ui.state;
  const gs = s.gameState;

  if (!s.gameId) {
    // Patch lobby players, selected game, and start button smoothly
    const rosterEl = appEl.querySelector('[data-lobby-players]');
    if (rosterEl) rosterEl.innerHTML = renderPlayerRows(s.players, s.me, true);
    const countEl = appEl.querySelector('[data-lobby-count]');
    if (countEl) countEl.textContent = `${s.players.filter((p) => p.connected).length} fő`;

    appEl.querySelectorAll('[data-game-pick]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.gamePick === s.selectedGameId);
    });
    const selectedMeta = s.games.find((g) => g.id === s.selectedGameId);
    const rulesEl = appEl.querySelector('[data-selected-rules]');
    if (rulesEl && selectedMeta) {
      rulesEl.innerHTML = renderSelectedGameDetails(selectedMeta, s);
      bindLobbyStartControls();
    }
    const shotsBar = appEl.querySelector('[data-shots-bar]');
    if (shotsBar) {
      shotsBar.classList.toggle('on', Boolean(s.shotsMode));
      const st = shotsBar.querySelector('[data-shots-status]');
      if (st) st.textContent = s.shotsMode ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA';
    }
    bindKickButtons();
    return;
  }

  if (patchExtraView(appEl, s, { esc, findPlayer, renderClueFeed })) {
    return;
  }

  // Patch dynamic game counters & live lists without touching active inputs or canvas
  if (s.gameId === 'cover-story') {
    const readyEl = appEl.querySelector('[data-cs-ready]');
    if (readyEl) readyEl.textContent = `${gs.readyCount} / ${s.players.filter((p) => p.connected).length} játékos kész`;
    const feedEl = appEl.querySelector('[data-cs-clues]');
    if (feedEl) feedEl.innerHTML = renderClueFeed(gs.clues, s.players);
    const turnEl = appEl.querySelector('[data-cs-turn]');
    if (turnEl && gs.currentTurnPlayerId) {
      const p = findPlayer(s.players, gs.currentTurnPlayerId);
      turnEl.textContent = `Most ${p.name} ad nyomot…`;
    }
    const vcEl = appEl.querySelector('[data-cs-votes]');
    if (vcEl) vcEl.textContent = `${gs.voteCount} / ${s.players.filter((p) => p.connected).length} szavazat leadva`;
    appEl.querySelectorAll('[data-vote-target]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.voteTarget === gs.myVote);
    });
    return;
  }

  if (s.gameId === 'dial-in') {
    const gcEl = appEl.querySelector('[data-di-guesses]');
    if (gcEl) gcEl.textContent = `${gs.guessCount} / ${gs.guessersTotal} játékos behangolta`;
    return;
  }

  if (s.gameId === 'counterfeit') {
    const subEl = appEl.querySelector('[data-cf-sub]');
    if (subEl) subEl.textContent = `${gs.submittedCount} / ${gs.totalArtworks} rajz kész`;
    const ftEl = appEl.querySelector('[data-cf-ft]');
    if (ftEl) ftEl.textContent = `${gs.fakeTitleCount} / ${gs.expectedCount} kamucím beérkezett`;
    const vcEl = appEl.querySelector('[data-cf-votes]');
    if (vcEl) vcEl.textContent = `${gs.voteCount} / ${gs.expectedCount} szavazat`;
    appEl.querySelectorAll('[data-plaque-id]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.plaqueId === gs.myVote);
    });
    return;
  }

  if (s.gameId === 'under-pressure') {
    const clkEl = appEl.querySelector('[data-up-clock-count]');
    if (clkEl) clkEl.textContent = `${gs.clockFinishedCount} / ${s.players.filter((p) => p.connected).length} megállította`;
    const estEl = appEl.querySelector('[data-up-est-count]');
    if (estEl) estEl.textContent = `${gs.estimateCount} / ${s.players.filter((p) => p.connected).length} tipp leadva`;

    if (gs.mode === 'nerve' && gs.phase === 'active') {
      const ptsEl = appEl.querySelector('[data-nerve-pts]');
      const barEl = appEl.querySelector('[data-nerve-bar]');
      const cashedEl = appEl.querySelector('[data-nerve-cashed]');
      if (ptsEl) {
        const nextText = `+${gs.nerveCurrentPts} pont`;
        if (ptsEl.textContent !== nextText) sound.tick();
        ptsEl.textContent = nextText;
      }
      if (barEl) barEl.style.width = `${gs.nerveProgress}%`;
      if (cashedEl) {
        cashedEl.innerHTML = gs.nerveCashedIds.length
          ? gs.nerveCashedIds
              .map((pid) => `<span class="pill">${esc(findPlayer(s.players, pid).name)} kiszállt</span>`)
              .join(' ')
          : '<span class="faint">Még mindenki tartja a gázon a lábát…</span>';
      }
    }
  }
}

/* ==========================================================================
   SHARED UI CHROME
   ========================================================================== */

function renderTopbar(titleOverride) {
  const s = ui.state;
  const title = titleOverride || (s.gameMeta ? s.gameMeta.title : 'Háziszabály');
  return `
    <header class="topbar">
      <div class="topbar-left">
        <span class="room-badge">${esc(s.roomCode)}</span>
        <span class="topbar-title">${esc(title)}</span>
      </div>
      <div class="topbar-actions">
        ${
          s.gameId
            ? `<button type="button" class="icon-btn" data-open-rules="${esc(s.gameId)}" title="Játékszabályok">?</button>`
            : ''
        }
        <button type="button" class="icon-btn" data-toggle-mute title="Hang ki/be">
          ${sound.muted ? 'NÉMA' : 'HANG'}
        </button>
        ${
          s.gameId && s.me.isHost
            ? `<button type="button" class="icon-btn" data-back-lobby title="Vissza a szobába">SZOBA</button>`
            : ''
        }
        ${
          !s.gameId
            ? `<button type="button" class="icon-btn danger" data-leave-room title="Kilépés">KILÉP</button>`
            : ''
        }
      </div>
    </header>
  `;
}

function openRulebookModal(gameId) {
  const s = ui.state;
  const meta = s?.games?.find((g) => g.id === gameId) || s?.gameMeta;
  const rb = RULEBOOKS[gameId];
  if (!meta || !rb) return;

  document.getElementById('rulebook-modal-root')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'rulebook-modal-root';
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal-sheet card accent-top">
      <div class="row-between">
        <div>
          <div class="kicker">TELJES JÁTÉKSZABÁLY</div>
          <h2>${esc(meta.title)}</h2>
        </div>
        <button type="button" class="icon-btn" id="rb-close-btn">✕</button>
      </div>
      <div class="pill" style="align-self:flex-start">${esc(meta.recommended)} · ${esc(meta.subtitle)}</div>
      <div>
        <div class="field-label">A JÁTÉK CÉLJA</div>
        <p>${esc(rb.goal)}</p>
      </div>
      <div>
        <div class="field-label">LÉPÉSRŐL LÉPÉSRE</div>
        <ol class="rules-list">
          ${rb.steps.map((st) => `<li>${esc(st)}</li>`).join('')}
        </ol>
      </div>
      ${
        rb.specials?.length
          ? `
        <div>
          <div class="field-label">KÜLÖNLEGES LAPOK ÉS PONTOZÁS</div>
          <div class="stack-sm">
            ${rb.specials
              .map(
                ([name, desc]) => `
              <div class="rule-special-item">
                <strong>${esc(name)}</strong>
                <span class="muted">${esc(desc)}</span>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : ''
      }
      ${meta.shotsRule ? shotBanner(true, 'BULI / FELES MÓD', esc(meta.shotsRule)) : ''}
      <button type="button" class="btn btn-ink" id="rb-ok-btn">Értem, zárjuk be!</button>
    </div>
  `;
  document.body.appendChild(wrap);
  const close = () => {
    sound.click();
    wrap.remove();
  };
  wrap.querySelector('#rb-close-btn')?.addEventListener('click', close);
  wrap.querySelector('#rb-ok-btn')?.addEventListener('click', close);
  wrap.addEventListener('click', (ev) => {
    if (ev.target === wrap) close();
  });
}

function bindTopbar() {
  const rulesBtn = appEl.querySelector('[data-open-rules]');
  if (rulesBtn) {
    rulesBtn.addEventListener('click', () => {
      sound.click();
      openRulebookModal(rulesBtn.dataset.openRules);
    });
  }
  const muteBtn = appEl.querySelector('[data-toggle-mute]');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      const muted = sound.toggleMute();
      muteBtn.textContent = muted ? 'NÉMA' : 'HANG';
    });
  }
  const backBtn = appEl.querySelector('[data-back-lobby]');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      sound.click();
      if (confirm('Biztosan megszakítod a jelenlegi játékot és visszalépsz a szobába?')) {
        net.send({ type: 'return_lobby' });
      }
    });
  }
  const leaveBtn = appEl.querySelector('[data-leave-room]');
  if (leaveBtn) {
    leaveBtn.addEventListener('click', () => {
      sound.click();
      net.send({ type: 'leave_room' });
    });
  }
}

function renderTimerStrip(deadline, totalMs) {
  if (!deadline) return '';
  const leftSecs = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const pct = Math.max(0, Math.min(100, ((deadline - Date.now()) / totalMs) * 100));
  return `
    <div class="timer-wrap">
      <div class="timer-bar">
        <div class="timer-fill ${leftSecs <= 8 ? 'urgent' : ''}" data-timer-fill data-total-ms="${totalMs}" style="width:${pct}%"></div>
      </div>
      <div class="timer-num" data-timer-num>${leftSecs} mp</div>
    </div>
  `;
}

function renderPlayerRows(players, me, allowKick = false) {
  return players
    .map((p) => {
      const isMe = me && p.id === me.id;
      return `
        <div class="player-row ${p.connected ? '' : 'offline'} ${isMe ? 'me' : ''}">
          <div class="player-meta">
            ${renderStampSvg(p.stamp)}
            <div style="min-width:0">
              <div class="player-name">${esc(p.name)}${isMe ? ' (te)' : ''}</div>
              <div class="row" style="gap:5px;margin-top:2px">
                ${p.isHost ? '<span class="pill accent">Házigazda</span>' : ''}
                ${!p.connected ? '<span class="pill">Kilépve</span>' : ''}
              </div>
            </div>
          </div>
          <div class="row" style="gap:6px">
            <span class="score-tag">${p.score} p</span>
            ${
              allowKick && me?.isHost && !isMe
                ? `<button type="button" class="icon-btn danger" data-kick-id="${esc(p.id)}" title="Eltávolítás">×</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function bindKickButtons() {
  appEl.querySelectorAll('[data-kick-id]').forEach((btn) => {
    btn.onclick = () => {
      sound.click();
      net.send({ type: 'kick_player', targetId: btn.dataset.kickId });
    };
  });
}

/* ==========================================================================
   SCREEN 1: LANDING / JOIN / CREATE
   ========================================================================== */

function renderLanding() {
  const openRooms = ui.serverInfo?.openRooms || [];
  const activeHex = STAMP_COLORS.find((c) => c.id === profile.color)?.hex || '#D9422B';

  appEl.innerHTML = `
    <div class="card accent-top">
      <div class="row-between">
        <div>
          <div class="kicker">HELYI HÁLÓZATI GYŰJTEMÉNY</div>
          <h1>Háziszabály</h1>
        </div>
        ${renderStampSvg({ shape: profile.shape, hex: activeHex }, 'lg')}
      </div>
      <p class="muted">14 kézzel összerakott magyar társasjáték (3 UNO kártyajáték + 11 buli- és blöffjáték) egy asztal köré — telefonról, telepítés nélkül, azonos Wi-Fi-n.</p>
    </div>

    <div class="card">
      <div class="tabs">
        <button type="button" class="tab-btn ${ui.landingTab === 'join' ? 'active' : ''}" data-tab="join">Csatlakozás</button>
        <button type="button" class="tab-btn ${ui.landingTab === 'create' ? 'active' : ''}" data-tab="create">Új szoba</button>
      </div>

      <form id="entry-form" class="stack">
        <div>
          <label class="field-label" for="player-name">Beceneved</label>
          <input id="player-name" class="input" type="text" maxlength="18" autocomplete="nickname"
            placeholder="Pl. Zsófi, Bence, Kovács…" value="${esc(profile.name)}" required>
        </div>

        ${
          ui.landingTab === 'join'
            ? `
          <div>
            <label class="field-label" for="room-code">4 betűs szobakód</label>
            <input id="room-code" class="input input-code" type="text" maxlength="4" autocomplete="off"
              autocapitalize="characters" placeholder="ABCD" value="${esc(prefilledRoom)}" required>
          </div>
        `
            : ''
        }

        <div>
          <div class="field-label">Pecséted és tintaszíned</div>
          <div class="stamp-picker" style="margin-bottom:8px">
            ${STAMP_SHAPES.map(
              (sh) => `
              <button type="button" class="stamp-opt ${profile.shape === sh ? 'selected' : ''}" data-pick-shape="${sh}" style="color:${activeHex}">
                ${renderStampSvg({ shape: sh, hex: activeHex }, 'sm').replace('class="stamp sm"', 'style="width:100%;height:100%;display:flex;align-items:center;justify-content:center"')}
              </button>
            `
            ).join('')}
          </div>
          <div class="stamp-picker">
            ${STAMP_COLORS.map(
              (c) => `
              <button type="button" class="color-swatch ${profile.color === c.id ? 'selected' : ''}"
                data-pick-color="${c.id}" title="${c.name}" style="background:${c.hex}"></button>
            `
            ).join('')}
          </div>
        </div>

        <button type="submit" class="btn btn-primary">
          ${ui.landingTab === 'join' ? 'Belépés a szobába' : 'Szoba létrehozása'}
        </button>
      </form>
    </div>

    ${
      ui.landingTab === 'join' && openRooms.length > 0
        ? `
      <div class="card">
        <div class="kicker">NYITOTT SZOBÁK EZEN A WI-FI-N</div>
        <div class="stack-sm">
          ${openRooms
            .map(
              (r) => `
            <button type="button" class="player-row" style="cursor:pointer;width:100%" data-quick-room="${esc(r.code)}">
              <div class="row">
                <span class="room-badge">${esc(r.code)}</span>
                <strong>${r.inGame ? esc(r.gameTitle) + ' (fut)' : 'Váróterem'}</strong>
              </div>
              <span class="pill">${r.playerCount} fő</span>
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `
        : ''
    }

    <div class="row-between faint" style="padding:0 4px">
      <span>${ui.serverInfo?.primaryIp ? `Helyi cím: ${ui.serverInfo.baseUrl}` : 'Helyi szerver'}</span>
      <a href="/host" style="color:var(--ink);font-weight:700">Asztali TV kijelző →</a>
    </div>
  `;

  appEl.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      const nameInput = appEl.querySelector('#player-name');
      if (nameInput) profile.name = nameInput.value.trim();
      ui.landingTab = btn.dataset.tab;
      ui.viewKey = null;
      render();
    });
  });

  appEl.querySelectorAll('[data-pick-shape]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      const nameInput = appEl.querySelector('#player-name');
      if (nameInput) profile.name = nameInput.value;
      profile.shape = btn.dataset.pickShape;
      saveProfile(profile);
      ui.viewKey = null;
      render();
    });
  });

  appEl.querySelectorAll('[data-pick-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      const nameInput = appEl.querySelector('#player-name');
      if (nameInput) profile.name = nameInput.value;
      profile.color = btn.dataset.pickColor;
      saveProfile(profile);
      ui.viewKey = null;
      render();
    });
  });

  appEl.querySelectorAll('[data-quick-room]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      const codeInput = appEl.querySelector('#room-code');
      if (codeInput) codeInput.value = btn.dataset.quickRoom;
      prefilledRoom = btn.dataset.quickRoom;
      const nameInput = appEl.querySelector('#player-name');
      if (nameInput && !nameInput.value.trim()) {
        nameInput.focus();
      } else {
        appEl.querySelector('#entry-form')?.requestSubmit();
      }
    });
  });

  appEl.querySelector('#entry-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    sound.confirm();
    const name = appEl.querySelector('#player-name').value.trim();
    if (!name) {
      toast('Adj meg egy becenevet!', true);
      return;
    }
    profile.name = name;
    saveProfile(profile);

    if (ui.landingTab === 'create') {
      net.send({
        type: 'create_room',
        name: profile.name,
        stampShape: profile.shape,
        stampColor: profile.color
      });
    } else {
      const code = (appEl.querySelector('#room-code')?.value || '').trim().toUpperCase();
      if (code.length < 4) {
        toast('Add meg a 4 betűs szobakódot!', true);
        return;
      }
      net.send({
        type: 'join_room',
        roomCode: code,
        name: profile.name,
        stampShape: profile.shape,
        stampColor: profile.color
      });
    }
  });
}

/* ==========================================================================
   SCREEN 2: LOBBY
   ========================================================================== */

function renderSelectedGameDetails(meta, s) {
  const activeCount = s.players.filter((p) => p.connected).length;
  const canStart = activeCount >= meta.minPlayers;
  const rb = RULEBOOKS[meta.id];
  return `
    <div class="row-between">
      <div class="kicker">SZABÁLYOK — ${esc(meta.title)}</div>
      <button type="button" class="icon-btn" data-open-rules="${esc(meta.id)}">Teljes szabály</button>
    </div>
    ${rb ? `<p class="muted" style="font-size:0.9rem"><strong>Cél:</strong> ${esc(rb.goal)}</p>` : ''}
    <ul class="rules-list">
      ${meta.rules.map((r) => `<li>${esc(r)}</li>`).join('')}
    </ul>
    ${s.shotsMode && meta.shotsRule ? shotBanner(true, 'BULI / FELES MÓD', esc(meta.shotsRule)) : ''}
    ${
      s.me.isHost
        ? `
      <button type="button" class="btn btn-primary" data-start-game ${canStart ? '' : 'disabled'}>
        ${
          canStart
            ? `${esc(meta.title)} indítása`
            : `Legalább ${meta.minPlayers} játékos szükséges (most: ${activeCount})`
        }
      </button>
    `
        : `<div class="faint" style="text-align:center">A házigazda választja ki és indítja a következő játékot.</div>`
    }
  `;
}

function bindLobbyStartControls() {
  const startBtn = appEl.querySelector('[data-start-game]');
  if (startBtn) {
    startBtn.onclick = () => {
      sound.confirm();
      net.send({ type: 'start_game', options: { gameId: ui.state.selectedGameId } });
    };
  }
  appEl.querySelectorAll('[data-open-rules]').forEach((btn) => {
    btn.onclick = () => {
      sound.click();
      openRulebookModal(btn.dataset.openRules);
    };
  });
}

function renderLobby() {
  const s = ui.state;
  const selectedMeta = s.games.find((g) => g.id === s.selectedGameId) || s.games[0];
  const activeCount = s.players.filter((p) => p.connected).length;
  const shareUrl = ui.serverInfo?.baseUrl
    ? `${ui.serverInfo.baseUrl}/?room=${s.roomCode}`
    : `${location.origin}/?room=${s.roomCode}`;

  appEl.innerHTML = `
    ${renderTopbar('Váróterem')}

    <div class="card">
      <div class="row-between">
        <div>
          <div class="kicker">SZOBAKÓD</div>
          <div class="mono" style="font-size:2.1rem;font-weight:900;letter-spacing:0.2em">${esc(s.roomCode)}</div>
        </div>
        <button type="button" class="btn btn-paper btn-sm" data-toggle-qr>
          ${ui.showQrModal ? 'QR elrejtése' : 'QR-kód mutatása'}
        </button>
      </div>
      ${
        ui.showQrModal
          ? `
        <hr class="divider">
        <div class="stack" style="align-items:center;text-align:center">
          <div class="qr-box">
            <img src="/api/qr?room=${encodeURIComponent(s.roomCode)}" alt="QR-kód a csatlakozáshoz">
          </div>
          <div class="mono faint" style="word-break:break-all">${esc(shareUrl)}</div>
          <a class="faint" href="/host?room=${encodeURIComponent(s.roomCode)}" target="_blank" style="color:var(--ink);font-weight:700">
            Közös TV / laptop kijelző megnyitása ↗
          </a>
        </div>
      `
          : `<div class="faint">Mindenki ugyanazon a Wi-Fi-n csatlakozzon a fenti kóddal vagy QR-rel.</div>`
      }
    </div>

    <div class="card">
      <div class="row-between">
        <div class="kicker">ASZTALNÁL ÜLŐK</div>
        <div class="row" style="gap:6px">
          <span class="pill" data-lobby-count>${activeCount} fő</span>
          ${
            s.me.isHost && s.players.some((p) => p.score > 0)
              ? `<button type="button" class="icon-btn" data-reset-scores title="Pontok nullázása">0 p</button>`
              : ''
          }
        </div>
      </div>
      <div class="player-grid" data-lobby-players>
        ${renderPlayerRows(s.players, s.me, true)}
      </div>
    </div>

    <div class="card">
      <div class="shots-toggle-bar ${s.shotsMode ? 'on' : ''}" data-shots-bar>
        <div>
          <strong>Buli / Feles mód</strong>
          <div class="faint">Ivós büntetések és feles-szabályok mutatása</div>
        </div>
        ${
          s.me.isHost
            ? `<button type="button" class="btn btn-sm ${s.shotsMode ? 'btn-primary' : 'btn-paper'}" data-toggle-shots data-shots-status>${s.shotsMode ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}</button>`
            : `<span class="pill ${s.shotsMode ? 'accent' : ''}" data-shots-status>${s.shotsMode ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}</span>`
        }
      </div>
      <div class="kicker">VÁLASSZ JÁTÉKOT (${s.games.length} JÁTÉK)</div>
      <div class="cat-strip">
        ${GAME_CATEGORIES.map(
          (c) => `<button type="button" class="cat-chip ${ui.lobbyCategory === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`
        ).join('')}
      </div>
      <div class="game-deck">
        ${s.games
          .filter((g) => ui.lobbyCategory === 'all' || (RULEBOOKS[g.id]?.category || 'party') === ui.lobbyCategory)
          .map(
            (g) => `
          <button type="button" class="game-card ${g.id === s.selectedGameId ? 'selected' : ''}"
            data-game-pick="${esc(g.id)}" data-accent="${esc(g.accent)}" ${s.me.isHost ? '' : 'disabled'}>
            <div class="row-between">
              <span class="game-card-title">${esc(g.title)}</span>
              <span class="pill">${esc(g.recommended)}</span>
            </div>
            <div class="game-card-sub">${esc(g.subtitle)}</div>
            <div class="game-card-desc">${esc(g.tagline)}</div>
          </button>
        `
          )
          .join('')}
      </div>
      <hr class="divider">
      <div class="stack" data-selected-rules>
        ${renderSelectedGameDetails(selectedMeta, s)}
      </div>
    </div>
  `;

  bindTopbar();
  bindKickButtons();
  bindLobbyStartControls();

  appEl.querySelector('[data-toggle-qr]')?.addEventListener('click', () => {
    sound.click();
    ui.showQrModal = !ui.showQrModal;
    ui.viewKey = null;
    render();
  });

  appEl.querySelector('[data-reset-scores]')?.addEventListener('click', () => {
    sound.click();
    net.send({ type: 'reset_scores' });
  });

  appEl.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      ui.lobbyCategory = btn.dataset.cat;
      ui.viewKey = null;
      render();
    });
  });

  if (s.me.isHost) {
    appEl.querySelectorAll('[data-game-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        net.send({ type: 'select_game', gameId: btn.dataset.gamePick });
      });
    });
    appEl.querySelector('[data-toggle-shots]')?.addEventListener('click', () => {
      sound.click();
      net.send({ type: 'toggle_shots' });
    });
  }
}

/* ==========================================================================
   GAME 1: FEDŐSZTORI
   ========================================================================== */

function renderClueFeed(clues, players) {
  if (!clues || clues.length === 0) {
    return '<div class="faint">Még nem érkezett nyom ebben a körben.</div>';
  }
  return clues
    .map((c) => {
      const p = findPlayer(players, c.playerId);
      return `
        <div class="clue-item">
          <div class="row" style="gap:8px">
            ${renderStampSvg(p.stamp, 'sm')}
            <strong>${esc(p.name)}</strong>
          </div>
          <span class="clue-word">„${esc(c.text)}”</span>
        </div>
      `;
    })
    .join('');
}

function renderCoverBoard(board, secretIndex, clickable = false, guessedIndex = null) {
  return `
    <div class="grid-4x4">
      ${board.items
        .map((item, idx) => {
          const isSecret = secretIndex === idx;
          const isGuessed = guessedIndex === idx && !isSecret;
          const tag = clickable ? 'button' : 'div';
          return `<${tag} ${clickable ? `type="button" data-guess-tile="${idx}"` : ''} class="board-tile ${isSecret ? 'secret' : ''} ${isGuessed ? 'guessed' : ''} ${clickable ? 'clickable' : ''}">${esc(item)}</${tag}>`;
        })
        .join('')}
    </div>
  `;
}

function renderCoverStory() {
  const s = ui.state;
  const gs = s.gameState;
  const isOutsider = gs.role === 'outsider';

  let bodyHtml = '';

  if (gs.phase === 'reveal') {
    bodyHtml = `
      <div class="card ${isOutsider ? 'ink-invert' : 'accent-top'}">
        <div class="row-between">
          <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · SZEREPKÁRTYA</span>
          <span class="pill ${isOutsider ? 'accent' : ''}">${isOutsider ? 'BEÉPÜLT' : 'BEAVATOTT'}</span>
        </div>
        <h2>${isOutsider ? 'Te vagy a Beépült!' : `Titkos mező: ${esc(gs.board.items[gs.secretIndex])}`}</h2>
        <p class="muted">
          ${
            isOutsider
              ? 'Nem tudod, melyik a titkos szó — figyeld a többiek nyomait, blöffölj okosan, és olvadj be!'
              : 'Mindenki más is ezt a szót látja, egyetlen Beépült kivételével. Adj finom nyomot, hogy ő ne jöjjön rá!'
          }
        </p>
        ${renderTimerStrip(gs.deadline, 18000)}
      </div>

      <div class="card">
        <div class="kicker">TÉMAKÖR: ${esc(gs.board.title)}</div>
        ${renderCoverBoard(gs.board, gs.secretIndex)}
        <button type="button" class="btn btn-primary" data-cs-ready-btn ${gs.isReady ? 'disabled' : ''}>
          ${gs.isReady ? 'Megjegyeztem — várakozás a többiekre…' : 'Megjegyeztem, indulhatunk!'}
        </button>
        <div class="faint" style="text-align:center" data-cs-ready>${gs.readyCount} / ${s.players.filter((p) => p.connected).length} játékos kész</div>
      </div>
    `;
  } else if (gs.phase === 'clues') {
    const isMyTurn = gs.currentTurnPlayerId === s.me.id;
    const currentP = findPlayer(s.players, gs.currentTurnPlayerId);

    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · NYOMOK</span>
          <span class="pill ${isOutsider ? 'ink' : 'accent'}">
            ${isOutsider ? 'BEÉPÜLT VAGY' : esc(gs.board.items[gs.secretIndex])}
          </span>
        </div>
        ${renderTimerStrip(gs.deadline, 35000)}
        ${
          isMyTurn
            ? `
          <form id="cs-clue-form" class="stack">
            <label class="field-label" for="cs-clue-input">Te jössz! Írj egy 1–2 szavas nyomot:</label>
            <input id="cs-clue-input" class="input" type="text" maxlength="32" autocomplete="off"
              placeholder="${isOutsider ? 'Blöffölj meggyőzően…' : 'Utalj rá, de ne áruld el!'}" required>
            <button type="submit" class="btn btn-primary">Nyom beküldése</button>
          </form>
        `
            : `
          <div class="row" style="padding:4px 0">
            ${renderStampSvg(currentP.stamp)}
            <strong data-cs-turn>Most ${esc(currentP.name)} ad nyomot…</strong>
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Tovább ugrás</button>` : ''}
        `
        }
      </div>

      <div class="card">
        <div class="kicker">EDDIGI NYOMOK</div>
        <div class="clue-feed" data-cs-clues>${renderClueFeed(gs.clues, s.players)}</div>
      </div>

      <div class="card">
        <div class="kicker">TÁBLA: ${esc(gs.board.title)}</div>
        ${renderCoverBoard(gs.board, gs.secretIndex)}
      </div>
    `;
  } else if (gs.phase === 'vote') {
    bodyHtml = `
      <div class="card accent-top">
        <div class="kicker">VITA ÉS SZAVAZÁS</div>
        <h2>Ki a Beépült az asztalnál?</h2>
        <p class="muted">Beszéljétek meg hangosan a nyomokat, majd bökj rá, kire gyanakszol!</p>
        ${renderTimerStrip(gs.deadline, 75000)}
        <div class="stack-sm">
          ${s.players
            .filter((p) => p.id !== s.me.id)
            .map(
              (p) => `
            <button type="button" class="vote-btn ${gs.myVote === p.id ? 'picked' : ''}" data-vote-target="${esc(p.id)}">
              <span class="row">
                ${renderStampSvg(p.stamp, 'sm')}
                <span>${esc(p.name)}</span>
              </span>
              <span class="mono" style="font-size:0.8rem">${gs.myVote === p.id ? 'KIVÁLASZTVA' : 'SZAVAZOK'}</span>
            </button>
          `
            )
            .join('')}
        </div>
        <div class="row-between">
          <span class="faint" data-cs-votes>${gs.voteCount} / ${s.players.filter((p) => p.connected).length} szavazat leadva</span>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Lezárás</button>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="kicker">ELHANGZOTT NYOMOK</div>
        <div class="clue-feed">${renderClueFeed(gs.clues, s.players)}</div>
      </div>
    `;
  } else if (gs.phase === 'last_stand') {
    const outsider = findPlayer(s.players, gs.outsiderRevealedId);
    bodyHtml = `
      <div class="card ink-invert">
        <div class="kicker">UTOLSÓ ESÉLY!</div>
        <h2>${isOutsider ? 'Lebuktál — de még nyerhetsz!' : `${esc(outsider.name)} lebukott!`}</h2>
        <p class="muted">
          ${
            isOutsider
              ? 'Egyetlen tipped maradt: bökj rá a titkos mezőre a 4×4-es táblán, és ellopod a kört!'
              : 'Most a Beépült egyetlen tippel megpróbálja eltalálni a titkos mezőt. Csendet az asztalnál!'
          }
        </p>
        ${renderTimerStrip(gs.deadline, 25000)}
      </div>

      <div class="card">
        <div class="kicker">${isOutsider ? 'BÖKJ A TITKOS MEZŐRE:' : `TÁBLA: ${esc(gs.board.title)}`}</div>
        ${renderCoverBoard(gs.board, isOutsider ? null : gs.secretIndex, isOutsider)}
      </div>
    `;
  } else if (gs.phase === 'round_result') {
    const sum = gs.summary;
    const outsider = findPlayer(s.players, sum.outsiderId);
    bodyHtml = `
      <div class="card accent-top">
        <div class="kicker">KÖR EREDMÉNYE</div>
        <h2>${esc(sum.headline)}</h2>
        <p class="muted">${esc(sum.subline)}</p>
        <div class="player-row">
          <div class="row">
            ${renderStampSvg(outsider.stamp)}
            <div>
              <div class="faint">A Beépült</div>
              <strong>${esc(outsider.name)}</strong>
            </div>
          </div>
          <span class="pill accent">${esc(sum.secretWord)}</span>
        </div>
        ${renderCoverBoard(gs.board, sum.secretIndex, false, sum.lastStandGuess)}
      </div>

      <div class="card">
        <div class="kicker">PONTÁLLÁS</div>
        <div class="player-grid">
          ${[...s.players]
            .sort((a, b) => b.score - a.score)
            .map((p) => {
              const delta = sum.scoreDeltas[p.id] || 0;
              return `
                <div class="player-row">
                  <div class="row">
                    ${renderStampSvg(p.stamp, 'sm')}
                    <strong>${esc(p.name)}</strong>
                  </div>
                  <div class="row">
                    ${delta > 0 ? `<span class="delta-pos">+${delta}</span>` : ''}
                    <span class="score-tag">${p.score} p</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          s.me.isHost
            ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő kör'}</button>`
            : '<div class="faint" style="text-align:center">Várakozás a házigazdára…</div>'
        }
      </div>
    `;
  }

  appEl.innerHTML = `${renderTopbar()}${bodyHtml}`;
  bindTopbar();

  appEl.querySelector('[data-cs-ready-btn]')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('ready');
  });

  appEl.querySelector('#cs-clue-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = appEl.querySelector('#cs-clue-input').value.trim();
    if (!val) return;
    sound.confirm();
    sendAction('submit_clue', { text: val });
  });

  appEl.querySelectorAll('[data-vote-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      sendAction('vote', { targetId: btn.dataset.voteTarget });
    });
  });

  appEl.querySelectorAll('[data-guess-tile]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.confirm();
      sendAction('last_stand_guess', { index: Number(btn.dataset.guessTile) });
    });
  });

  appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
    sound.click();
    sendAction('force_next');
  });

  appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('next_round');
  });
}

/* ==========================================================================
   GAME 2: RÁHANGOLÓ
   ========================================================================== */

function renderDialIn() {
  const s = ui.state;
  const gs = s.gameState;
  const broadcaster = findPlayer(s.players, gs.broadcasterId);

  const polesHtml = `
    <div class="spectrum-poles">
      <div class="pole-box">← ${esc(gs.spectrum[0])}</div>
      <div class="pole-box right">${esc(gs.spectrum[1])} →</div>
    </div>
  `;

  let bodyHtml = '';

  if (gs.phase === 'clue') {
    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · ${gs.isBroadcaster ? 'TE VAGY A RÁDIÓS' : 'ADÁS ELŐKÉSZÍTÉSE'}</span>
          <span class="pill accent">${esc(broadcaster.name)}</span>
        </div>
        ${renderTimerStrip(gs.deadline, 55000)}
        <div class="dial-wrap">
          ${renderDialSvg({ target: gs.isBroadcaster ? gs.target : null })}
          ${polesHtml}
        </div>
        ${
          gs.isBroadcaster
            ? `
          <p class="muted">Csak te látod a piros telitalálat-zónát. Írj egy példát vagy nyomot, ami szerinted pont oda esik!</p>
          <form id="di-clue-form" class="stack">
            <input id="di-clue-input" class="input" type="text" maxlength="64" autocomplete="off"
              placeholder="Pl. Egyetlen banánt venni a benzinkúton…" required>
            <button type="submit" class="btn btn-primary">Nyom sugárzása</button>
          </form>
        `
            : `
          <p class="muted" style="text-align:center"><strong>${esc(broadcaster.name)}</strong> most keresi a tökéletes nyomot a két véglet közé…</p>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Tovább ugrás</button>` : ''}
        `
        }
      </div>
    `;
  } else if (gs.phase === 'tune') {
    const locked = gs.myGuess != null;
    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · HANGOLÁS</span>
          <span class="pill">${esc(broadcaster.name)} nyoma</span>
        </div>
        <div class="clue-banner">
          <div class="kicker">A RÁDIÓS NYOMA</div>
          <div class="clue-big">„${esc(gs.clue)}”</div>
        </div>
        ${renderTimerStrip(gs.deadline, 45000)}

        <div class="dial-wrap">
          ${renderDialSvg({
            target: gs.isBroadcaster ? gs.target : null,
            needleValue: gs.isBroadcaster ? null : locked ? gs.myGuess : ui.dialValue,
            interactive: !gs.isBroadcaster && !locked,
            id: 'tune-dial'
          })}
          ${polesHtml}
        </div>

        ${
          gs.isBroadcaster
            ? `
          <p class="muted" style="text-align:center">A többiek most próbálnak ráhangolódni a nyomodra. Ne áruld el az arcoddal!</p>
          <div class="row-between">
            <span class="faint" data-di-guesses>${gs.guessCount} / ${gs.guessersTotal} játékos behangolta</span>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Leleplezés</button>` : ''}
          </div>
        `
            : locked
            ? `
          <div class="pill accent" style="align-self:center;padding:6px 14px">Rögzítve: ${gs.myGuess}%</div>
          <div class="faint" style="text-align:center" data-di-guesses>${gs.guessCount} / ${gs.guessersTotal} játékos behangolta</div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Leleplezés most</button>` : ''}
        `
            : `
          <input type="range" min="0" max="100" value="${ui.dialValue}" class="dial-slider" id="di-slider">
          <button type="button" class="btn btn-primary" id="di-lock-btn">Frekvencia rögzítése (<span id="di-val-num">${ui.dialValue}</span>%)</button>
        `
        }
      </div>
    `;
  } else if (gs.phase === 'reveal') {
    const sum = gs.summary;
    const markers = sum.results
      .filter((r) => r.value != null)
      .map((r) => {
        const p = findPlayer(s.players, r.playerId);
        return { value: r.value, color: p.stamp.hex, label: p.name };
      });

    bodyHtml = `
      <div class="card accent-top">
        <div class="kicker">LELEPLEZÉS · „${esc(gs.clue)}”</div>
        <div class="dial-wrap">
          ${renderDialSvg({ target: sum.target, markers })}
          ${polesHtml}
        </div>
        <div class="faint" style="text-align:center">
          Célpont: <strong class="mono">${sum.target}%</strong> · Rádiós (${esc(broadcaster.name)}): <strong class="delta-pos">+${sum.broadcasterPts} p</strong>
        </div>
      </div>

      <div class="card">
        <div class="kicker">TALÁLATOK</div>
        <div class="player-grid">
          ${sum.results
            .map((r) => {
              const p = findPlayer(s.players, r.playerId);
              return `
                <div class="player-row">
                  <div class="row">
                    ${renderStampSvg(p.stamp, 'sm')}
                    <div>
                      <strong>${esc(p.name)}</strong>
                      <div class="faint">${r.value != null ? `${r.value}% · ${esc(r.tier)}` : 'Nem adott tippet'}</div>
                    </div>
                  </div>
                  <div class="row">
                    ${r.pts > 0 ? `<span class="delta-pos">+${r.pts}</span>` : '<span class="faint">0</span>'}
                    <span class="score-tag">${p.score} p</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        ${
          s.me.isHost || gs.isBroadcaster
            ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő Rádiós'}</button>`
            : '<div class="faint" style="text-align:center">Várakozás a következő kör indítására…</div>'
        }
      </div>
    `;
  }

  appEl.innerHTML = `${renderTopbar()}${bodyHtml}`;
  bindTopbar();

  appEl.querySelector('#di-clue-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const clue = appEl.querySelector('#di-clue-input').value.trim();
    if (!clue) return;
    sound.confirm();
    sendAction('submit_clue', { clue });
  });

  const dialSvg = appEl.querySelector('#tune-dial[data-interactive="1"]');
  const slider = appEl.querySelector('#di-slider');
  const valNum = appEl.querySelector('#di-val-num');

  function syncDial(val) {
    ui.dialValue = val;
    if (slider) slider.value = String(val);
    if (valNum) valNum.textContent = String(val);
    if (val % 4 === 0) sound.tick();
  }

  if (dialSvg) {
    bindInteractiveDial(dialSvg, syncDial);
  }
  if (slider) {
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      syncDial(v);
      // Update SVG needle too
      if (dialSvg) {
        const rad = Math.PI * (1 - v / 100);
        const tx = 180 + 138 * Math.cos(rad);
        const ty = 172 - 138 * Math.sin(rad);
        const line = dialSvg.querySelector('[data-needle] line');
        const circle = dialSvg.querySelector('[data-needle] circle');
        if (line) {
          line.setAttribute('x2', tx.toFixed(1));
          line.setAttribute('y2', ty.toFixed(1));
        }
        if (circle) {
          circle.setAttribute('cx', tx.toFixed(1));
          circle.setAttribute('cy', ty.toFixed(1));
        }
      }
    });
  }

  appEl.querySelector('#di-lock-btn')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('submit_guess', { value: ui.dialValue });
  });

  appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
    sound.click();
    sendAction('force_next');
  });

  appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('next_round');
  });
}

/* ==========================================================================
   GAME 3: HAMISÍTVÁNY
   ========================================================================== */

function renderCounterfeit() {
  const s = ui.state;
  const gs = s.gameState;
  let bodyHtml = '';

  if (gs.phase === 'draw') {
    if (gs.hasSubmittedDrawing) {
      bodyHtml = `
        <div class="card accent-top" style="text-align:center">
          <div class="kicker">MŰ BEADVA</div>
          <h2>A rajzod bekerült a galériába!</h2>
          <p class="muted">Várjuk, hogy a többi művész is letegye az ecsetet.</p>
          ${renderTimerStrip(gs.deadline, 65000)}
          <div class="pill" style="align-self:center" data-cf-sub>${gs.submittedCount} / ${gs.totalArtworks} rajz kész</div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" style="align-self:center" data-force-next>Kiállítás indítása</button>` : ''}
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">TITKOS RAJZFELADATOD</span>
            <span class="pill" data-cf-sub>${gs.submittedCount} / ${gs.totalArtworks}</span>
          </div>
          <h2>${esc(gs.myPrompt)}</h2>
          ${renderTimerStrip(gs.deadline, 65000)}
          <div id="cf-canvas-mount" class="stack"></div>
          <button type="button" class="btn btn-primary" id="cf-submit-draw">Kész a rajz, beadom!</button>
        </div>
      `;
    }
  } else if (gs.phase === 'fake_title') {
    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">KIÁLLÍTÁS ${gs.showcaseIndex + 1} / ${gs.totalArtworks}</span>
          <span class="pill" data-cf-ft>${gs.fakeTitleCount} / ${gs.expectedCount} cím</span>
        </div>
        ${renderTimerStrip(gs.deadline, 40000)}
        ${gs.artworkImage ? `<img class="artwork-img" src="${gs.artworkImage}" alt="Kiállított mű">` : `<div class="artwork-img" style="display:flex;align-items:center;justify-content:center;color:var(--ink-faint)">(Üres vászon)</div>`}

        ${
          gs.isCurrentArtist
            ? `
          <div class="card soft-accent" style="box-shadow:none">
            <div class="kicker">A TE MŰVED!</div>
            <p><strong>Ne nevess el semmit!</strong> A többiek most írják a kamucímeket a rajzodhoz.</p>
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Szavazás indítása</button>` : ''}
        `
            : gs.myFakeTitle
            ? `
          <div class="card soft-accent" style="box-shadow:none">
            <div class="kicker">A KAMUCÍMED BEADVA</div>
            <strong>„${esc(gs.myFakeTitle)}”</strong>
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Szavazás indítása</button>` : ''}
        `
            : `
          <form id="cf-fake-form" class="stack">
            <label class="field-label" for="cf-fake-input">Írj egy megtévesztő címet, amire a többiek bedőlnek:</label>
            <input id="cf-fake-input" class="input" type="text" maxlength="72" autocomplete="off"
              placeholder="Mi történik ezen a képen?…" required>
            <button type="submit" class="btn btn-primary">Kamucím beküldése</button>
          </form>
        `
        }
      </div>
    `;
  } else if (gs.phase === 'vote') {
    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">MELYIK AZ EREDETI FELADAT?</span>
          <span class="pill" data-cf-votes>${gs.voteCount} / ${gs.expectedCount} szavazat</span>
        </div>
        ${renderTimerStrip(gs.deadline, 35000)}
        ${gs.artworkImage ? `<img class="artwork-img" src="${gs.artworkImage}" alt="Kiállított mű">` : ''}

        ${
          gs.isCurrentArtist
            ? `
          <p class="muted" style="text-align:center">A galéria most szavaz a te rajzodra — figyeld, kiket sikerült megvezetni!</p>
          <div class="stack-sm">
            ${(gs.publicOptions || []).map((o) => `<div class="plaque-btn" style="cursor:default">„${esc(o.text)}”</div>`).join('')}
          </div>
        `
            : `
          <div class="stack-sm">
            ${(gs.publicOptions || [])
              .map((o) => {
                const isMine = o.id === gs.myOwnOptionId;
                return `
                  <button type="button" class="plaque-btn ${gs.myVote === o.id ? 'picked' : ''}"
                    data-plaque-id="${esc(o.id)}" ${isMine ? 'disabled' : ''}>
                    <span>„${esc(o.text)}”</span>
                    ${isMine ? '<span class="faint" style="font-family:var(--font-mono);font-size:0.72rem">A TE KAMUCÍMED</span>' : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        }
        ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Eredmény mutatása</button>` : ''}
      </div>
    `;
  } else if (gs.phase === 'showcase_result') {
    const sum = gs.summary;
    const artist = findPlayer(s.players, sum.artistId);

    bodyHtml = `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">LELEPLEZÉS · MŰVÉSZ: ${esc(artist.name)}</span>
          <span class="pill accent">${gs.showcaseIndex + 1} / ${gs.totalArtworks}</span>
        </div>
        ${gs.artworkImage ? `<img class="artwork-img" src="${gs.artworkImage}" alt="Kiállított mű">` : ''}

        <div class="stack-sm">
          ${sum.options
            .map((o) => {
              const author = o.authorId ? findPlayer(s.players, o.authorId) : null;
              const voterNames = o.voters.map((vid) => findPlayer(s.players, vid).name);
              return `
                <div class="plaque-btn ${o.isReal ? 'real-reveal' : ''}" style="cursor:default">
                  <div class="row-between">
                    <span class="pill ${o.isReal ? 'accent' : ''}">${o.isReal ? 'EREDETI FELADAT' : author ? `Kamucím: ${esc(author.name)}` : 'Kamucím'}</span>
                    ${voterNames.length > 0 ? `<span class="mono" style="font-size:0.78rem">${voterNames.length} szavazat</span>` : ''}
                  </div>
                  <div style="margin-top:4px">„${esc(o.text)}”</div>
                  ${voterNames.length > 0 ? `<div class="faint" style="font-family:var(--font-sans)">Rá szavazott: ${esc(voterNames.join(', '))}</div>` : ''}
                </div>
              `;
            })
            .join('')}
        </div>

        ${
          s.me.isHost
            ? `<button type="button" class="btn btn-primary" data-next-showcase>${gs.showcaseIndex + 1 >= gs.totalArtworks ? 'Végeredmény' : 'Következő alkotás'}</button>`
            : '<div class="faint" style="text-align:center">A házigazda léptet a következő műre…</div>'
        }
      </div>
    `;
  }

  appEl.innerHTML = `${renderTopbar()}${bodyHtml}`;
  bindTopbar();

  const mount = appEl.querySelector('#cf-canvas-mount');
  if (mount) {
    ui.canvasApi = mountDrawingCanvas(mount);
    appEl.querySelector('#cf-submit-draw')?.addEventListener('click', () => {
      sound.confirm();
      ui.canvasAutoSubmitted = true;
      sendAction('submit_drawing', { imageData: ui.canvasApi.exportDataUrl() });
    });
  }

  appEl.querySelector('#cf-fake-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = appEl.querySelector('#cf-fake-input').value.trim();
    if (!text) return;
    sound.confirm();
    sendAction('submit_fake_title', { text });
  });

  appEl.querySelectorAll('[data-plaque-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      sendAction('vote_title', { optionId: btn.dataset.plaqueId });
    });
  });

  appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
    sound.click();
    sendAction('force_next');
  });

  appEl.querySelector('[data-next-showcase]')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('next_showcase');
  });
}

/* ==========================================================================
   GAME 4: NYOMÁS ALATT
   ========================================================================== */

function renderUnderPressure() {
  const s = ui.state;
  const gs = s.gameState;
  const modeNames = {
    clock: 'BELSŐ ÓRA',
    nerve: 'IDEGHARC',
    estimate: 'SACC ÉS DUPLÁZÁS'
  };

  let bodyHtml = '';

  if (gs.phase === 'active') {
    if (gs.mode === 'clock') {
      const targetStr = formatMs(gs.targetMs);
      const isRunning = Boolean(gs.myClockStartedAt) && gs.myClockResultMs == null;
      const isDone = gs.myClockResultMs != null;

      bodyHtml = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · ${modeNames.clock}</span>
            <span class="pill" data-up-clock-count>${gs.clockFinishedCount} / ${s.players.filter((p) => p.connected).length}</span>
          </div>
          <h2>Állítsd meg pontosan itt: <span class="mono" style="color:var(--accent)">${targetStr}</span></h2>
          <p class="muted">2 másodperc után leereszkedik a függöny — utána csak a belső órádra számíthatsz!</p>
          ${renderTimerStrip(gs.deadline, 28000)}

          <div class="big-readout ${isRunning ? '' : ''}" id="clock-readout">
            ${isDone ? formatMs(gs.myClockResultMs) : '0,00 mp'}
          </div>

          ${
            !isRunning && !isDone
              ? `<button type="button" class="btn btn-primary big-action-btn" id="clock-start-btn">STOPPER INDÍTÁSA</button>`
              : isRunning
              ? `<button type="button" class="btn btn-ink big-action-btn" id="clock-stop-btn">STOP! MOST!</button>`
              : `<div class="faint" style="text-align:center">Megállítva! Várakozás a többiekre…</div>`
          }
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Kör lezárása</button>` : ''}
        </div>
      `;
    } else if (gs.mode === 'nerve') {
      const cashed = gs.myNerveCashout;
      bodyHtml = `
        <div class="card accent-top">
          <div class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · ${modeNames.nerve}</div>
          <h2>${esc(gs.nerveLabel)}</h2>
          <div class="big-readout ${cashed ? '' : 'curtain'}" data-nerve-pts>+${gs.nerveCurrentPts} pont</div>
          <div class="pressure-meter">
            <div class="pressure-fill" data-nerve-bar style="width:${gs.nerveProgress}%"></div>
          </div>

          ${
            cashed
              ? `
            <div class="card soft-accent" style="box-shadow:none;text-align:center">
              <div class="kicker">BIZTONSÁGBAN!</div>
              <h3>Kiszálltál +${cashed.pts} ponttal!</h3>
              <p class="muted">Nézd végig, meddig bírják a többiek, mielőtt eldurran…</p>
            </div>
          `
              : `
            <button type="button" class="btn btn-primary big-action-btn" id="nerve-cashout-btn">
              KISZÁLLOK MOST!
            </button>
          `
          }

          <div class="row" style="flex-wrap:wrap;gap:6px" data-nerve-cashed>
            ${
              gs.nerveCashedIds.length
                ? gs.nerveCashedIds
                    .map((pid) => `<span class="pill">${esc(findPlayer(s.players, pid).name)} kiszállt</span>`)
                    .join(' ')
                : '<span class="faint">Még mindenki tartja a gázon a lábát…</span>'
            }
          </div>
        </div>
      `;
    } else if (gs.mode === 'estimate') {
      const sent = gs.myEstimate;
      bodyHtml = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · ${modeNames.estimate}</span>
            <span class="pill" data-up-est-count>${gs.estimateCount} / ${s.players.filter((p) => p.connected).length}</span>
          </div>
          <h2>${esc(gs.questionText)}</h2>
          ${renderTimerStrip(gs.deadline, 30000)}

          ${
            sent
              ? `
            <div class="card soft-accent" style="box-shadow:none;text-align:center">
              <div class="kicker">TIPP RÖGZÍTVE</div>
              <div class="mono" style="font-size:2rem;font-weight:900">${sent.value} ${esc(gs.questionUnit)}</div>
              <div class="pill ${sent.doubled ? 'accent' : ''}" style="align-self:center;margin-top:6px">
                ${sent.doubled ? 'Dupla vagy semmi (×2)' : 'Biztos tét (×1)'}
              </div>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Eredmény mutatása</button>` : ''}
          `
              : `
            <form id="up-est-form" class="stack">
              <div>
                <label class="field-label" for="up-est-input">Tipped (${esc(gs.questionUnit)}):</label>
                <input id="up-est-input" class="input input-num" type="number" inputmode="numeric" placeholder="0" required>
              </div>
              <div class="wager-toggle">
                <button type="button" class="wager-chip ${!ui.wagerDoubled ? 'active' : ''}" data-wager="0">
                  Biztos (×1)<br><span class="faint" style="color:inherit;opacity:0.8">Nincs mínusz</span>
                </button>
                <button type="button" class="wager-chip risk ${ui.wagerDoubled ? 'active' : ''}" data-wager="1">
                  Dupla (×2)<br><span class="faint" style="color:inherit;opacity:0.8">Mellé: -1 pont</span>
                </button>
              </div>
              <button type="submit" class="btn btn-primary">Tipp rögzítése</button>
            </form>
          `
          }
        </div>
      `;
    }
  } else if (gs.phase === 'round_result') {
    const sum = gs.summary;
    let headerBlock = '';
    let rowsHtml = '';

    if (sum.mode === 'clock') {
      headerBlock = `
        <div class="kicker">BELSŐ ÓRA EREDMÉNY</div>
        <h2>Célidő: <span class="mono">${formatMs(sum.targetMs)}</span></h2>
      `;
      rowsHtml = sum.rows
        .map((r) => {
          const p = findPlayer(s.players, r.playerId);
          return `
            <div class="player-row">
              <div class="row">
                ${renderStampSvg(p.stamp, 'sm')}
                <div>
                  <strong>${esc(p.name)}</strong>
                  <div class="faint mono">${r.elapsedMs != null ? `${formatMs(r.elapsedMs)} (±${formatMs(r.diffMs)})` : 'Nem indította'}</div>
                </div>
              </div>
              <div class="row">
                ${r.pts > 0 ? `<span class="delta-pos">+${r.pts}</span>` : '<span class="faint">0</span>'}
                <span class="score-tag">${p.score} p</span>
              </div>
            </div>
          `;
        })
        .join('');
    } else if (sum.mode === 'nerve') {
      headerBlock = `
        <div class="kicker">IDEGHARC · ${sum.snapped ? 'ELDURRANT!' : 'MINDENKI KISZÁLLT'}</div>
        <h2>${sum.snapped ? `Bumm! ${(sum.snappedAtMs / 1000).toFixed(1).replace('.', ',')} mp-nél eldurrant!` : 'Mindenki biztonságban kiszállt!'}</h2>
      `;
      rowsHtml = sum.rows
        .map((r) => {
          const p = findPlayer(s.players, r.playerId);
          return `
            <div class="player-row">
              <div class="row">
                ${renderStampSvg(p.stamp, 'sm')}
                <div>
                  <strong>${esc(p.name)}</strong>
                  <div class="faint">${r.cashedOut ? `Kiszállt (${(r.ms / 1000).toFixed(1).replace('.', ',')} mp)` : 'Túl sokáig várt — eldurrant!'}</div>
                </div>
              </div>
              <div class="row">
                ${r.pts > 0 ? `<span class="delta-pos">+${r.pts}</span>` : '<span class="delta-neg">0</span>'}
                <span class="score-tag">${p.score} p</span>
              </div>
            </div>
          `;
        })
        .join('');
    } else if (sum.mode === 'estimate') {
      headerBlock = `
        <div class="kicker">HELYES VÁLASZ</div>
        <div class="big-readout" style="font-size:2.3rem">${sum.question.answer} ${esc(sum.question.unit)}</div>
        <p class="muted">${esc(sum.question.note)}</p>
      `;
      rowsHtml = sum.rows
        .map((r) => {
          const p = findPlayer(s.players, r.playerId);
          return `
            <div class="player-row">
              <div class="row">
                ${renderStampSvg(p.stamp, 'sm')}
                <div>
                  <strong>${esc(p.name)} ${r.doubled ? '<span class="pill accent">×2</span>' : ''}</strong>
                  <div class="faint mono">${r.value != null ? `Tipp: ${r.value} (eltérés: ${r.diff})` : 'Nem tippelt'}</div>
                </div>
              </div>
              <div class="row">
                ${
                  r.pts > 0
                    ? `<span class="delta-pos">+${r.pts}</span>`
                    : r.pts < 0
                    ? `<span class="delta-neg">${r.pts}</span>`
                    : '<span class="faint">0</span>'
                }
                <span class="score-tag">${p.score} p</span>
              </div>
            </div>
          `;
        })
        .join('');
    }

    bodyHtml = `
      <div class="card accent-top">
        ${headerBlock}
        <div class="player-grid">${rowsHtml}</div>
        ${
          s.me.isHost
            ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő kihívás'}</button>`
            : '<div class="faint" style="text-align:center">Várakozás a házigazdára…</div>'
        }
      </div>
    `;
  }

  appEl.innerHTML = `${renderTopbar()}${bodyHtml}`;
  bindTopbar();

  // Bind Clock Mode
  appEl.querySelector('#clock-start-btn')?.addEventListener('click', () => {
    sound.confirm();
    ui.localClockStartMs = performance.now();
    sendAction('clock_start');
  });

  appEl.querySelector('#clock-stop-btn')?.addEventListener('click', () => {
    sound.confirm();
    stopClockRaf();
    sendAction('clock_stop');
  });

  if (gs.phase === 'active' && gs.mode === 'clock' && gs.myClockStartedAt && gs.myClockResultMs == null) {
    const startOrigin = ui.localClockStartMs || performance.now();
    const readout = appEl.querySelector('#clock-readout');
    const tickClock = () => {
      if (!readout) return;
      const elapsed = performance.now() - startOrigin;
      if (elapsed < 2000) {
        readout.textContent = formatMs(elapsed);
        readout.classList.remove('curtain');
      } else {
        readout.textContent = '?,?? mp';
        readout.classList.add('curtain');
      }
      ui.clockRaf = requestAnimationFrame(tickClock);
    };
    ui.clockRaf = requestAnimationFrame(tickClock);
  }

  // Bind Nerve Mode
  appEl.querySelector('#nerve-cashout-btn')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('nerve_cashout');
  });

  // Bind Estimate Mode
  appEl.querySelectorAll('[data-wager]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.click();
      ui.wagerDoubled = btn.dataset.wager === '1';
      appEl.querySelectorAll('[data-wager]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  appEl.querySelector('#up-est-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = appEl.querySelector('#up-est-input').value.trim();
    if (!val) return;
    sound.confirm();
    sendAction('submit_estimate', { value: val, doubled: ui.wagerDoubled });
  });

  appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
    sound.click();
    sendAction('force_next');
  });

  appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
    sound.confirm();
    sendAction('next_round');
  });
}

/* ==========================================================================
   GAME OVER PODIUM
   ========================================================================== */

function renderGameOver() {
  const s = ui.state;
  const gs = s.gameState || {};
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  const champ = sorted[0];

  launchConfetti(56);

  let extraShotBanner = '';
  if (s.shotsMode) {
    if (isUnoGame(s.gameId) && gs.seats?.length) {
      const eliminated = gs.seats.filter((st) => st.eliminated).map((st) => findPlayer(s.players, st.playerId).name);
      const maxCards = Math.max(...gs.seats.map((st) => st.cardCount));
      const mostCards = gs.seats
        .filter((st) => !st.eliminated && st.cardCount === maxCards && st.playerId !== gs.winnerId)
        .map((st) => findPlayer(s.players, st.playerId).name);
      const losers = eliminated.length ? eliminated : mostCards;
      if (losers.length) {
        extraShotBanner = shotBanner(
          true,
          'UNO VÉGEREDMÉNY',
          `${esc(losers.join(', '))} ${eliminated.length ? 'kiesett 25 lappal' : `maradt a legtöbb lappal (${maxCards} db)`} — igyon egy felest!`
        );
      }
    } else if (s.gameId === 'heads-up' && gs.lowestPlayerIds?.length) {
      const names = gs.lowestPlayerIds.map((id) => findPlayer(s.players, id).name).join(', ');
      extraShotBanner = shotBanner(true, 'HOMLOKRA! VÉGEREDMÉNY', `A legkevesebb pontot szerezte: ${esc(names)} — igyon egy felest!`);
    } else if (s.gameId === 'fishbowl') {
      const loserMsg =
        gs.losingTeam === 'red'
          ? `A Cinóber csapat alulmaradt (${gs.teamScores.red} – ${gs.teamScores.blue}) — a Cinóber csapat minden tagja iszik egy felest!`
          : gs.losingTeam === 'blue'
          ? `A Kobalt csapat alulmaradt (${gs.teamScores.blue} – ${gs.teamScores.red}) — a Kobalt csapat minden tagja iszik egy felest!`
          : `Döntetlen (${gs.teamScores.red} – ${gs.teamScores.blue}) — mindkét csapat koccintson egyet!`;
      extraShotBanner = shotBanner(true, 'KALAPJÁTÉK VÉGEREDMÉNY', esc(loserMsg));
    }
  }

  const heroSub = isUnoGame(s.gameId) && gs.winReason ? gs.winReason : (champ ? `${champ.score} összpontszámmal az asztal élén.` : '');

  appEl.innerHTML = `
    ${renderTopbar('Végeredmény')}
    <div class="card ink-invert" style="text-align:center;align-items:center">
      <div class="kicker">MENET VÉGE · ${esc(s.gameMeta?.title || '')}</div>
      ${champ ? renderStampSvg(champ.stamp, 'lg') : ''}
      <h1>${isUnoGame(s.gameId) && gs.winnerId ? `${esc(findPlayer(s.players, gs.winnerId).name)} nyert!` : (champ ? `${esc(champ.name)} vezet!` : 'Vége a menetnek')}</h1>
      <p class="muted">${esc(heroSub)}</p>
    </div>
    ${extraShotBanner}

    <div class="card">
      <div class="kicker">ÖSSZESÍTETT TABELLA</div>
      <div class="player-grid">
        ${sorted
          .map(
            (p, idx) => `
          <div class="player-row ${idx === 0 ? 'me' : ''}">
            <div class="row">
              <span class="mono" style="font-weight:900;width:22px">#${idx + 1}</span>
              ${renderStampSvg(p.stamp, 'sm')}
              <strong>${esc(p.name)}</strong>
            </div>
            <span class="score-tag">${p.score} p</span>
          </div>
        `
          )
          .join('')}
      </div>
      ${
        s.me.isHost
          ? `
        <div class="btn-row">
          <button type="button" class="btn btn-primary" data-play-again>Új menet</button>
          <button type="button" class="btn btn-paper" data-return-lobby>Másik játék</button>
        </div>
      `
          : `<div class="faint" style="text-align:center">A házigazda dönt a következő játékról.</div>`
      }
    </div>
  `;

  bindTopbar();
  appEl.querySelector('[data-play-again]')?.addEventListener('click', () => {
    sound.confirm();
    net.send({ type: 'start_game', options: { gameId: s.gameId } });
  });
  appEl.querySelector('[data-return-lobby]')?.addEventListener('click', () => {
    sound.click();
    net.send({ type: 'return_lobby' });
  });
}

/* ==========================================================================
   BOOT
   ========================================================================== */

fetchServerInfo().then(() => {
  net.connect();
});

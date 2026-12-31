import { DIAL_IN_SPECTRUMS } from '../content/dialIn.js';

export const meta = {
  id: 'dial-in',
  title: 'Ráhangoló',
  subtitle: 'Spektrum és asszociáció',
  tagline: 'Egyetlen nyom, egy rejtett frekvencia — lássuk, mennyire jártok egy hullámhosszon.',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'cobalt',
  shotsRule: 'Aki a körben teljesen mellélő (0 pont), iszik 1 kortyot! Aki telitalálatot (+4 p) szerez, kioszthat egy felest!',
  rules: [
    'Minden körben egy Rádiós látja a célzónát a két véglet közötti tárcsán.',
    'A Rádiós ad egy szellemes nyomot, ami szerinte pont oda esik a skálán.',
    'Mindenki más eltekeri a saját tárcsáját — majd egyszerre lebben fel a függöny!'
  ]
};

export function createGame(room, options, helpers) {
  const initialPlayers = helpers.getPlayers().filter((p) => p.connected);
  const defaultRounds = initialPlayers.length <= 3 ? initialPlayers.length * 2 : Math.min(initialPlayers.length, 8);
  const totalRounds = Math.min(Math.max(Number(options.rounds) || defaultRounds, 2), 10);

  const usedIndices = new Set();
  let broadcasterPointer = 0;
  let timer = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    phase: 'clue', // clue | tune | reveal | game_over
    broadcasterId: null,
    spectrum: ['', ''],
    target: 50,
    clue: '',
    guesses: new Map(), // playerId -> number (0..100)
    lastSummary: null
  };

  function clearPhaseTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    phaseDeadline = null;
  }

  function setPhaseTimer(ms, fn) {
    clearPhaseTimer();
    phaseDeadline = Date.now() + ms;
    timer = setTimeout(() => {
      timer = null;
      phaseDeadline = null;
      fn();
    }, ms);
  }

  function pickSpectrum() {
    if (usedIndices.size >= DIAL_IN_SPECTRUMS.length) usedIndices.clear();
    const available = [];
    for (let i = 0; i < DIAL_IN_SPECTRUMS.length; i++) {
      if (!usedIndices.has(i)) available.push(i);
    }
    const idx = available[Math.floor(Math.random() * available.length)];
    usedIndices.add(idx);
    return DIAL_IN_SPECTRUMS[idx];
  }

  function activePlayers() {
    return helpers.getPlayers().filter((p) => p.connected);
  }

  function startRound() {
    state.round += 1;
    const alive = activePlayers();
    const broadcaster = alive[broadcasterPointer % alive.length];
    broadcasterPointer += 1;

    state.broadcasterId = broadcaster.id;
    state.spectrum = pickSpectrum();
    state.target = 12 + Math.floor(Math.random() * 77); // 12..88 so rings never clip
    state.clue = '';
    state.guesses = new Map();
    state.lastSummary = null;
    state.phase = 'clue';

    setPhaseTimer(55_000, () => {
      if (!state.clue) {
        state.clue = '(Csend az éterben)';
      }
      beginTune();
    });
    helpers.broadcast();
  }

  function beginTune() {
    if (state.phase !== 'clue') return;
    state.phase = 'tune';
    setPhaseTimer(45_000, () => revealRound());
    helpers.broadcast();
  }

  function scoreForDiff(diff) {
    if (diff <= 4) return { pts: 4, tier: 'Telitalálat' };
    if (diff <= 10) return { pts: 3, tier: 'Hajszál híján' };
    if (diff <= 17) return { pts: 2, tier: 'Zónában' };
    return { pts: 0, tier: 'Mellément' };
  }

  function revealRound() {
    if (state.phase !== 'tune') return;
    clearPhaseTimer();

    const players = helpers.getPlayers();
    const results = [];
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    let sumGuessPts = 0;
    let guesserCount = 0;

    for (const p of players) {
      if (p.id === state.broadcasterId) continue;
      guesserCount += 1;
      const val = state.guesses.has(p.id) ? state.guesses.get(p.id) : null;
      if (val === null) {
        results.push({ playerId: p.id, value: null, diff: null, pts: 0, tier: 'Nem tippelt' });
      } else {
        const diff = Math.abs(val - state.target);
        const { pts, tier } = scoreForDiff(diff);
        scoreDeltas[p.id] = pts;
        sumGuessPts += pts;
        results.push({ playerId: p.id, value: val, diff, pts, tier });
      }
    }

    // Broadcaster earns points proportional to how well the table tuned in (0..4 pts)
    const broadcasterPts = guesserCount > 0 ? Math.min(4, Math.round(sumGuessPts / guesserCount)) : 0;
    scoreDeltas[state.broadcasterId] = broadcasterPts;

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    results.sort((a, b) => (a.diff ?? 999) - (b.diff ?? 999));

    state.lastSummary = {
      target: state.target,
      broadcasterId: state.broadcasterId,
      broadcasterPts,
      results,
      scoreDeltas
    };
    state.phase = 'reveal';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_clue' && state.phase === 'clue') {
      if (playerId !== state.broadcasterId) return { ok: false, error: 'Csak a Rádiós adhat nyomot.' };
      const clue = String(payload.clue || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 64);
      if (!clue) return { ok: false, error: 'Írj be egy nyomot az adáshoz!' };
      state.clue = clue;
      clearPhaseTimer();
      beginTune();
      return { ok: true };
    }

    if (action === 'submit_guess' && state.phase === 'tune') {
      if (playerId === state.broadcasterId) return { ok: false, error: 'A Rádiós ebben a körben nem tippel.' };
      const value = Math.round(Number(payload.value));
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        return { ok: false, error: 'Érvénytelen pozíció a tárcsán.' };
      }
      state.guesses.set(playerId, value);

      const expectedGuessers = activePlayers().filter((p) => p.id !== state.broadcasterId);
      if (expectedGuessers.every((p) => state.guesses.has(p.id))) {
        revealRound();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'clue') {
        state.clue = state.clue || '(Átugrott nyom)';
        clearPhaseTimer();
        beginTune();
      } else if (state.phase === 'tune') {
        revealRound();
      }
      return { ok: true };
    }

    if (action === 'next_round' && state.phase === 'reveal') {
      if (!me.isHost && playerId !== state.broadcasterId) {
        return { ok: false, error: 'A házigazda vagy a Rádiós indíthatja a következő kört.' };
      }
      if (state.round >= state.totalRounds) {
        state.phase = 'game_over';
        helpers.broadcast();
      } else {
        startRound();
      }
      return { ok: true };
    }

    return { ok: false };
  }

  function buildCommonView() {
    const guessersTotal = activePlayers().filter((p) => p.id !== state.broadcasterId).length;
    return {
      round: state.round,
      totalRounds: state.totalRounds,
      phase: state.phase,
      deadline: phaseDeadline,
      broadcasterId: state.broadcasterId,
      spectrum: state.spectrum,
      clue: state.clue,
      guessCount: state.guesses.size,
      guessersTotal,
      summary: state.phase === 'reveal' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    const isBroadcaster = playerId === state.broadcasterId;
    const showTarget = isBroadcaster || state.phase === 'reveal' || state.phase === 'game_over';
    return {
      ...buildCommonView(),
      isBroadcaster,
      target: showTarget ? state.target : null,
      myGuess: state.guesses.has(playerId) ? state.guesses.get(playerId) : null
    };
  }

  function getHostView() {
    const showTarget = state.phase === 'reveal' || state.phase === 'game_over';
    return {
      ...buildCommonView(),
      target: showTarget ? state.target : null
    };
  }

  startRound();

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearPhaseTimer
  };
}

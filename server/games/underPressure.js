import { ESTIMATION_QUESTIONS, CLOCK_TARGETS_MS, NERVE_LABELS } from '../content/underPressure.js';

export const meta = {
  id: 'under-pressure',
  title: 'Nyomás alatt',
  subtitle: 'Belső óra, idegharc és becslés',
  tagline: 'Hat pörgős, valós idejű minijáték, ahol a reflexed, az idegeid és a megérzésed dönt.',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'ochre',
  shotsRule: 'Idegharcban aki eldurran, iszik 1 felest! Belső órában és becslésben az utolsó helyezett iszik egy kortyot!',
  rules: [
    'Belső óra: Indítsd el a stoppert, ami 2 mp után eltűnik — állítsd meg vakon a célidőnél!',
    'Idegharc: Valós időben nő a nyeremény a telefonodon. Szállj ki, mielőtt eldurran!',
    'Sacc és duplázás: Meglepő tények villámbecslése — duplázhatsz, ha bízol a megérzésedben.'
  ]
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const MODE_SCHEDULE = ['clock', 'nerve', 'estimate', 'clock', 'nerve', 'estimate'];

export function createGame(room, options, helpers) {
  const totalRounds = Math.min(Math.max(Number(options.rounds) || 6, 3), 6);
  const questionDeck = shuffle(ESTIMATION_QUESTIONS);
  const clockDeck = shuffle(CLOCK_TARGETS_MS);
  const nerveDeck = shuffle(NERVE_LABELS);

  let qPtr = 0;
  let cPtr = 0;
  let nPtr = 0;

  let timer = null;
  let nerveInterval = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    mode: 'clock', // clock | nerve | estimate
    phase: 'active', // active | round_result | game_over
    // Clock mode
    targetMs: 7000,
    clockStarts: new Map(), // playerId -> startTs
    clockResults: new Map(), // playerId -> elapsedMs
    // Nerve mode
    nerveLabel: '',
    nerveStartedAt: 0,
    nerveSnapMs: 5000,
    nerveCurrentPts: 1,
    nerveProgress: 0, // 0..100 visual intensity (never reveals exact snap!)
    nerveSnapped: false,
    nerveCashouts: new Map(), // playerId -> { pts, ms }
    // Estimate mode
    question: null,
    estimates: new Map(), // playerId -> { value, doubled }
    // Summary
    lastSummary: null
  };

  function clearTimers() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (nerveInterval) {
      clearInterval(nerveInterval);
      nerveInterval = null;
    }
    phaseDeadline = null;
  }

  function setPhaseTimer(ms, fn) {
    clearTimers();
    phaseDeadline = Date.now() + ms;
    timer = setTimeout(() => {
      timer = null;
      phaseDeadline = null;
      fn();
    }, ms);
  }

  function activePlayers() {
    return helpers.getPlayers().filter((p) => p.connected);
  }

  function startRound() {
    clearTimers();
    state.round += 1;
    state.mode = MODE_SCHEDULE[(state.round - 1) % MODE_SCHEDULE.length];
    state.phase = 'active';
    state.lastSummary = null;

    if (state.mode === 'clock') {
      state.targetMs = clockDeck[cPtr++ % clockDeck.length];
      state.clockStarts = new Map();
      state.clockResults = new Map();
      setPhaseTimer(28_000, () => resolveClock());
      helpers.broadcast();
      return;
    }

    if (state.mode === 'nerve') {
      state.nerveLabel = nerveDeck[nPtr++ % nerveDeck.length];
      state.nerveStartedAt = Date.now();
      // Randomized snap between 2.8s and 9.8s
      state.nerveSnapMs = 2800 + Math.floor(Math.random() * 7000);
      state.nerveCurrentPts = 1;
      state.nerveProgress = 0;
      state.nerveSnapped = false;
      state.nerveCashouts = new Map();

      nerveInterval = setInterval(() => {
        const elapsed = Date.now() - state.nerveStartedAt;
        if (elapsed >= state.nerveSnapMs) {
          state.nerveSnapped = true;
          resolveNerve();
          return;
        }
        // Smoothly climb from 1 to 7 points over ~9 seconds
        const pts = Math.min(7, 1 + Math.floor(elapsed / 1250));
        const visualPct = Math.min(99, Math.floor((elapsed / 10000) * 100));
        state.nerveCurrentPts = pts;
        state.nerveProgress = visualPct;
        helpers.broadcast();
      }, 150);

      helpers.broadcast();
      return;
    }

    if (state.mode === 'estimate') {
      state.question = questionDeck[qPtr++ % questionDeck.length];
      state.estimates = new Map();
      setPhaseTimer(30_000, () => resolveEstimate());
      helpers.broadcast();
    }
  }

  function resolveClock() {
    if (state.phase !== 'active' || state.mode !== 'clock') return;
    clearTimers();
    const players = helpers.getPlayers();
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    const rows = players.map((p) => {
      let elapsed = state.clockResults.get(p.id);
      if (elapsed == null && state.clockStarts.has(p.id)) {
        elapsed = Date.now() - state.clockStarts.get(p.id);
      }
      const diff = elapsed != null ? Math.abs(elapsed - state.targetMs) : null;
      return { playerId: p.id, elapsedMs: elapsed ?? null, diffMs: diff };
    });

    const valid = rows.filter((r) => r.diffMs !== null).sort((a, b) => a.diffMs - b.diffMs);

    if (valid.length > 0) {
      const bestDiff = valid[0].diffMs;
      for (const r of valid) {
        if (r.diffMs === bestDiff) {
          scoreDeltas[r.playerId] += 4;
          if (r.diffMs <= 250) scoreDeltas[r.playerId] += 1; // Sniper bonus
        }
      }
      if (valid.length >= 3) {
        const second = valid.find((r) => r.diffMs > bestDiff);
        if (second) {
          for (const r of valid) {
            if (r.diffMs === second.diffMs) scoreDeltas[r.playerId] += 2;
          }
        }
      }
      // Consolation for anyone within 0.6s who didn't already score
      for (const r of valid) {
        if (r.diffMs <= 600 && scoreDeltas[r.playerId] === 0) {
          scoreDeltas[r.playerId] = 1;
        }
      }
    }

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    rows.sort((a, b) => (a.diffMs ?? 999999) - (b.diffMs ?? 999999));
    state.lastSummary = {
      mode: 'clock',
      targetMs: state.targetMs,
      rows: rows.map((r) => ({ ...r, pts: scoreDeltas[r.playerId] || 0 })),
      scoreDeltas
    };
    state.phase = 'round_result';
    helpers.broadcast();
  }

  function resolveNerve() {
    if (state.phase !== 'active' || state.mode !== 'nerve') return;
    clearTimers();
    const players = helpers.getPlayers();
    const scoreDeltas = {};
    const rows = [];

    for (const p of players) {
      const cash = state.nerveCashouts.get(p.id);
      if (cash) {
        scoreDeltas[p.id] = cash.pts;
        helpers.addScore(p.id, cash.pts);
        rows.push({ playerId: p.id, cashedOut: true, pts: cash.pts, ms: cash.ms });
      } else {
        scoreDeltas[p.id] = 0;
        rows.push({ playerId: p.id, cashedOut: false, pts: 0, ms: null });
      }
    }

    rows.sort((a, b) => b.pts - a.pts || (b.ms || 0) - (a.ms || 0));

    state.lastSummary = {
      mode: 'nerve',
      snappedAtMs: state.nerveSnapMs,
      snapped: state.nerveSnapped,
      maxReachedPts: state.nerveCurrentPts,
      rows,
      scoreDeltas
    };
    state.phase = 'round_result';
    helpers.broadcast();
  }

  function resolveEstimate() {
    if (state.phase !== 'active' || state.mode !== 'estimate') return;
    clearTimers();
    const players = helpers.getPlayers();
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    const answer = state.question.answer;
    const rows = players.map((p) => {
      const entry = state.estimates.get(p.id);
      if (!entry) return { playerId: p.id, value: null, doubled: false, diff: null };
      return {
        playerId: p.id,
        value: entry.value,
        doubled: entry.doubled,
        diff: Math.abs(entry.value - answer)
      };
    });

    const valid = rows.filter((r) => r.diff !== null).sort((a, b) => a.diff - b.diff);
    const winners = new Set();
    const seconds = new Set();

    if (valid.length > 0) {
      const bestDiff = valid[0].diff;
      for (const r of valid) {
        if (r.diff === bestDiff) winners.add(r.playerId);
      }
      if (valid.length >= 3) {
        const secondRow = valid.find((r) => r.diff > bestDiff);
        if (secondRow) {
          for (const r of valid) {
            if (r.diff === secondRow.diff) seconds.add(r.playerId);
          }
        }
      }
    }

    for (const r of valid) {
      let pts = 0;
      if (winners.has(r.playerId)) {
        pts = r.doubled ? 6 : 3;
      } else if (seconds.has(r.playerId)) {
        pts = r.doubled ? 2 : 1;
      } else if (r.doubled) {
        pts = -1;
      }
      scoreDeltas[r.playerId] = pts;
      helpers.addScore(r.playerId, pts);
    }

    rows.sort((a, b) => (a.diff ?? 99999999) - (b.diff ?? 99999999));

    state.lastSummary = {
      mode: 'estimate',
      question: state.question,
      rows: rows.map((r) => ({ ...r, pts: scoreDeltas[r.playerId] || 0 })),
      scoreDeltas
    };
    state.phase = 'round_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (state.phase === 'active' && state.mode === 'clock') {
      if (action === 'clock_start') {
        if (state.clockStarts.has(playerId) || state.clockResults.has(playerId)) return { ok: false };
        state.clockStarts.set(playerId, Date.now());
        helpers.broadcast();
        return { ok: true };
      }
      if (action === 'clock_stop') {
        if (!state.clockStarts.has(playerId) || state.clockResults.has(playerId)) return { ok: false };
        const elapsed = Date.now() - state.clockStarts.get(playerId);
        state.clockResults.set(playerId, elapsed);
        const alive = activePlayers();
        if (alive.every((p) => state.clockResults.has(p.id))) {
          resolveClock();
        } else {
          helpers.broadcast();
        }
        return { ok: true };
      }
    }

    if (state.phase === 'active' && state.mode === 'nerve') {
      if (action === 'nerve_cashout') {
        if (state.nerveCashouts.has(playerId)) return { ok: false };
        const elapsed = Date.now() - state.nerveStartedAt;
        if (elapsed >= state.nerveSnapMs) {
          state.nerveSnapped = true;
          resolveNerve();
          return { ok: true };
        }
        state.nerveCashouts.set(playerId, { pts: state.nerveCurrentPts, ms: elapsed });
        const alive = activePlayers();
        if (alive.every((p) => state.nerveCashouts.has(p.id))) {
          resolveNerve();
        } else {
          helpers.broadcast();
        }
        return { ok: true };
      }
    }

    if (state.phase === 'active' && state.mode === 'estimate') {
      if (action === 'submit_estimate') {
        const raw = String(payload.value ?? '').replace(',', '.').trim();
        const num = Number(raw);
        if (!raw || !Number.isFinite(num) || num < 0 || num > 1_000_000) {
          return { ok: false, error: 'Adj meg egy érvényes számot!' };
        }
        state.estimates.set(playerId, {
          value: Math.round(num),
          doubled: Boolean(payload.doubled)
        });
        const alive = activePlayers();
        if (alive.every((p) => state.estimates.has(p.id))) {
          resolveEstimate();
        } else {
          helpers.broadcast();
        }
        return { ok: true };
      }
    }

    if (action === 'force_next' && me.isHost && state.phase === 'active') {
      if (state.mode === 'clock') resolveClock();
      else if (state.mode === 'nerve') resolveNerve();
      else if (state.mode === 'estimate') resolveEstimate();
      return { ok: true };
    }

    if (action === 'next_round' && state.phase === 'round_result' && me.isHost) {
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
    return {
      round: state.round,
      totalRounds: state.totalRounds,
      mode: state.mode,
      phase: state.phase,
      deadline: phaseDeadline,
      targetMs: state.mode === 'clock' ? state.targetMs : null,
      clockFinishedCount: state.clockResults.size,
      nerveLabel: state.mode === 'nerve' ? state.nerveLabel : null,
      nerveCurrentPts: state.mode === 'nerve' ? state.nerveCurrentPts : null,
      nerveProgress: state.mode === 'nerve' ? state.nerveProgress : 0,
      nerveCashedIds: state.mode === 'nerve' ? Array.from(state.nerveCashouts.keys()) : [],
      questionText: state.mode === 'estimate' && state.question ? state.question.q : null,
      questionUnit: state.mode === 'estimate' && state.question ? state.question.unit : null,
      estimateCount: state.estimates.size,
      summary: state.phase === 'round_result' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    const myCash = state.nerveCashouts.get(playerId) || null;
    const myEst = state.estimates.get(playerId) || null;
    return {
      ...buildCommonView(),
      myClockStartedAt: state.clockStarts.get(playerId) || null,
      myClockResultMs: state.clockResults.has(playerId) ? state.clockResults.get(playerId) : null,
      myNerveCashout: myCash,
      myEstimate: myEst
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  startRound();

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearTimers
  };
}

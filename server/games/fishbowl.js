import { FISHBOWL_FALLBACK_SLIPS } from '../content/partyExtras.js';

export const meta = {
  id: 'fishbowl',
  title: 'Kalapjáték',
  subtitle: '3 fordulós csapatkáosz (Celebrity / Fishbowl)',
  tagline: 'Mindenki bedob 3 cetlit a kalapba — ugyanazzal a paklival megy a szabad körülírás, az 1 szavas kör és a néma mutogatás!',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '4–10 fő',
  accent: 'cobalt',
  shotsRule: 'A 3 forduló végén a kevesebb pontot szerző csapat minden tagja iszik egy felest!',
  rules: [
    'Mindenki bedob 3 nevet, poént vagy kifejezést a közös kalapba. Két csapat (Cinóber vs. Kobalt) méri össze magát.',
    '45 mp-es körök: 1. forduló szabad körülírás · 2. forduló CSAK EGY SZÓ · 3. forduló néma mutogatás!',
    'Minden fordulóban ugyanazok a cetlik kerülnek vissza a kalapba — a vesztes csapat a végén iszik!'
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

const ROUND_INFO = {
  1: { title: '1. forduló: Szabad körülírás', desc: 'Bármit mondhatsz, csak a cetlin lévő szót nem!' },
  2: { title: '2. forduló: Csak EGY szó!', desc: 'Minden cetlihez egyetlen szót mondhatsz!' },
  3: { title: '3. forduló: Néma mutogatás!', desc: 'Egy hang nélkül, csak pantomimmal mutogasd el!' }
};

export function createGame(room, options, helpers) {
  const players = shuffle(helpers.getPlayers().filter((p) => p.connected));
  const teams = { red: [], blue: [] }; // Cinóber vs Kobalt
  players.forEach((p, idx) => {
    if (idx % 2 === 0) teams.red.push(p.id);
    else teams.blue.push(p.id);
  });

  let timer = null;
  let phaseDeadline = null;

  const state = {
    phase: 'slips', // slips | ready_turn | active_turn | round_pause | game_over
    teams,
    teamScores: { red: 0, blue: 0 },
    slipsByPlayer: new Map(), // playerId -> [s1, s2, s3]
    allSlips: [],
    bowl: [],
    roundNum: 1, // 1, 2, 3
    activeTeam: 'red',
    teamPtr: { red: 0, blue: 0 },
    activePlayerId: null,
    currentSlip: null,
    turnGotCount: 0
  };

  function clearPhaseTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    phaseDeadline = null;
  }

  function activePlayers() {
    return helpers.getPlayers().filter((p) => p.connected);
  }

  function pickNextPlayer(teamKey) {
    const list = state.teams[teamKey];
    if (!list || list.length === 0) return null;
    const ptr = state.teamPtr[teamKey] % list.length;
    state.teamPtr[teamKey] = ptr + 1;
    return list[ptr];
  }

  function prepareBowlForRound(rNum) {
    state.roundNum = rNum;
    state.bowl = shuffle(state.allSlips);
    state.currentSlip = null;
    state.turnGotCount = 0;
    state.activePlayerId = pickNextPlayer(state.activeTeam);
    state.phase = 'ready_turn';
    helpers.broadcast();
  }

  function startSlipsComplete() {
    clearPhaseTimer();
    const collected = [];
    for (const arr of state.slipsByPlayer.values()) {
      collected.push(...arr);
    }
    const fallbacks = shuffle(FISHBOWL_FALLBACK_SLIPS);
    let fi = 0;
    while (collected.length < Math.max(9, players.length * 3)) {
      collected.push(fallbacks[fi++ % fallbacks.length]);
    }
    state.allSlips = collected;
    state.activeTeam = 'red';
    prepareBowlForRound(1);
  }

  function drawSlip() {
    if (state.bowl.length === 0) {
      clearPhaseTimer();
      state.currentSlip = null;
      if (state.roundNum >= 3) {
        // Award winning team members +4 scoreboard points
        const winnerTeam =
          state.teamScores.red > state.teamScores.blue
            ? 'red'
            : state.teamScores.blue > state.teamScores.red
            ? 'blue'
            : null;
        if (winnerTeam) {
          for (const pid of state.teams[winnerTeam]) helpers.addScore(pid, 4);
        } else {
          for (const pid of [...state.teams.red, ...state.teams.blue]) helpers.addScore(pid, 2);
        }
        state.phase = 'game_over';
        helpers.broadcast();
      } else {
        state.phase = 'round_pause';
        helpers.broadcast();
      }
      return;
    }
    state.currentSlip = state.bowl.pop();
  }

  function endActiveTurn() {
    clearPhaseTimer();
    // Put unguessed current slip back into the bowl!
    if (state.currentSlip) {
      state.bowl.unshift(state.currentSlip);
      state.bowl = shuffle(state.bowl);
      state.currentSlip = null;
    }
    // Switch teams for next turn
    state.activeTeam = state.activeTeam === 'red' ? 'blue' : 'red';
    if (state.teams[state.activeTeam].length === 0) {
      state.activeTeam = state.activeTeam === 'red' ? 'blue' : 'red';
    }
    state.activePlayerId = pickNextPlayer(state.activeTeam);
    state.phase = 'ready_turn';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const playersAll = helpers.getPlayers();
    const me = playersAll.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_slips' && state.phase === 'slips') {
      const raw = Array.isArray(payload.slips) ? payload.slips : [];
      const cleaned = raw
        .map((s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 40))
        .filter((s) => s.length >= 2);
      if (cleaned.length < 3) {
        return { ok: false, error: 'Írj be pontosan 3 cetlit a kalapba!' };
      }
      state.slipsByPlayer.set(playerId, cleaned.slice(0, 3));
      if (activePlayers().every((p) => state.slipsByPlayer.has(p.id))) {
        startSlipsComplete();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'start_turn' && state.phase === 'ready_turn') {
      if (playerId !== state.activePlayerId && !me.isHost) {
        return { ok: false, error: 'A soron következő játékos vagy a házigazda indíthatja a 45 másodpercet!' };
      }
      state.turnGotCount = 0;
      state.phase = 'active_turn';
      drawSlip();
      if (state.phase === 'active_turn') {
        phaseDeadline = Date.now() + 45_000;
        timer = setTimeout(() => {
          timer = null;
          phaseDeadline = null;
          endActiveTurn();
        }, 45_000);
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'slip_got' && state.phase === 'active_turn') {
      if (playerId !== state.activePlayerId && !me.isHost) return { ok: false };
      state.teamScores[state.activeTeam] += 1;
      state.turnGotCount += 1;
      helpers.addScore(state.activePlayerId, 1);
      drawSlip();
      if (state.phase === 'active_turn') helpers.broadcast();
      return { ok: true };
    }

    if (action === 'slip_pass' && state.phase === 'active_turn') {
      if (playerId !== state.activePlayerId && !me.isHost) return { ok: false };
      if (state.currentSlip) {
        state.bowl.unshift(state.currentSlip);
        state.currentSlip = null;
      }
      drawSlip();
      if (state.phase === 'active_turn') helpers.broadcast();
      return { ok: true };
    }

    if (action === 'next_fishbowl_round' && state.phase === 'round_pause' && me.isHost) {
      state.activeTeam = state.activeTeam === 'red' ? 'blue' : 'red';
      prepareBowlForRound(state.roundNum + 1);
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'slips') startSlipsComplete();
      else if (state.phase === 'active_turn') endActiveTurn();
      return { ok: true };
    }

    return { ok: false };
  }

  function buildCommonView() {
    const info = ROUND_INFO[state.roundNum] || ROUND_INFO[1];
    const losingTeam =
      state.teamScores.red < state.teamScores.blue
        ? 'red'
        : state.teamScores.blue < state.teamScores.red
        ? 'blue'
        : 'tie';
    return {
      phase: state.phase,
      deadline: phaseDeadline,
      roundNum: state.roundNum,
      roundTitle: info.title,
      roundDesc: info.desc,
      teams: state.teams,
      teamScores: state.teamScores,
      slipsSubmittedCount: state.slipsByPlayer.size,
      expectedCount: activePlayers().length,
      bowlRemaining: state.bowl.length + (state.currentSlip ? 1 : 0),
      totalSlips: state.allSlips.length,
      activeTeam: state.activeTeam,
      activePlayerId: state.activePlayerId,
      turnGotCount: state.turnGotCount,
      losingTeam
    };
  }

  function getPlayerView(playerId) {
    const isMyTurn = playerId === state.activePlayerId;
    const myTeam = state.teams.red.includes(playerId) ? 'red' : 'blue';
    return {
      ...buildCommonView(),
      myTeam,
      isMyTurn,
      hasSubmittedSlips: state.slipsByPlayer.has(playerId),
      currentSlip: isMyTurn && state.phase === 'active_turn' ? state.currentSlip : null,
      sampleSlips: shuffle(FISHBOWL_FALLBACK_SLIPS).slice(0, 3)
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearPhaseTimer
  };
}

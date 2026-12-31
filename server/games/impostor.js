import { IMPOSTOR_PAIRS } from '../content/impostor.js';

export const meta = {
  id: 'impostor',
  title: 'Imposztor',
  subtitle: 'Undercover — egy majdnem ugyanolyan szó',
  tagline: 'Egyetlen ember kicsit más szót kap a telefonjára — és még ő sem tudja biztosan, hogy ő-e az imposztor!',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'ochre',
  shotsRule: 'Ha lekapcsoljátok az Imposztort, ő iszik egy felest! Ha ártatlant szavaztok ki, mindenki más iszik!',
  rules: [
    'Mindenki kap egy titkos szót a telefonjára. Egyetlen Imposztor egy nagyon közeli, de másik szót kap!',
    'Senkinek nem áruljuk el, ki az Imposztor — körben 1-szavas nyomokból kell rájönni!',
    'Szavazzatok ki valakit: ha eltaláljátok az Imposztort, ő iszik; ha ártatlant, mindenki más iszik!'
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

export function createGame(room, options, helpers) {
  const totalRounds = Math.min(Math.max(Number(options.rounds) || 3, 1), 6);
  const deck = shuffle(IMPOSTOR_PAIRS);
  let ptr = 0;
  let lastImpostorId = null;
  let timer = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    phase: 'clues', // clues | vote | round_result | game_over
    civilWord: '',
    impostorWord: '',
    impostorId: '',
    turnOrder: [],
    turnIndex: 0,
    clues: [], // { playerId, text }
    votes: new Map(),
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

  function activePlayers() {
    return helpers.getPlayers().filter((p) => p.connected);
  }

  function startRound() {
    state.round += 1;
    const pair = deck[ptr++ % deck.length];
    const flip = Math.random() < 0.5;
    state.civilWord = flip ? pair[0] : pair[1];
    state.impostorWord = flip ? pair[1] : pair[0];

    const alive = activePlayers();
    const cands = alive.length > 1 ? alive.filter((p) => p.id !== lastImpostorId) : alive;
    const imp = cands[Math.floor(Math.random() * cands.length)];
    lastImpostorId = imp.id;

    state.impostorId = imp.id;
    state.turnOrder = shuffle(alive.map((p) => p.id));
    state.turnIndex = 0;
    state.clues = [];
    state.votes = new Map();
    state.lastSummary = null;
    state.phase = 'clues';

    scheduleClueTimeout();
    helpers.broadcast();
  }

  function scheduleClueTimeout() {
    setPhaseTimer(35_000, () => {
      const cid = state.turnOrder[state.turnIndex];
      if (cid) state.clues.push({ playerId: cid, text: '(passz)' });
      advanceTurn();
    });
  }

  function advanceTurn() {
    state.turnIndex += 1;
    while (state.turnIndex < state.turnOrder.length) {
      const pid = state.turnOrder[state.turnIndex];
      const p = helpers.getPlayers().find((x) => x.id === pid);
      if (p && p.connected) break;
      state.turnIndex += 1;
    }
    if (state.turnIndex >= state.turnOrder.length) {
      beginVote();
    } else {
      scheduleClueTimeout();
      helpers.broadcast();
    }
  }

  function beginVote() {
    state.phase = 'vote';
    state.votes = new Map();
    setPhaseTimer(65_000, () => resolveRound());
    helpers.broadcast();
  }

  function resolveRound() {
    if (state.phase !== 'vote') return;
    clearPhaseTimer();

    const players = helpers.getPlayers();
    const tally = new Map();
    for (const tid of state.votes.values()) {
      tally.set(tid, (tally.get(tid) || 0) + 1);
    }

    let maxVotes = 0;
    let leaders = [];
    for (const [pid, count] of tally.entries()) {
      if (count > maxVotes) {
        maxVotes = count;
        leaders = [pid];
      } else if (count === maxVotes) {
        leaders.push(pid);
      }
    }

    const eliminatedId = leaders.length === 1 && maxVotes > 0 ? leaders[0] : null;
    const sniped = eliminatedId === state.impostorId;

    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    let drinkers = [];
    if (sniped) {
      drinkers = [state.impostorId];
      for (const p of players) {
        if (p.id !== state.impostorId) {
          scoreDeltas[p.id] = state.votes.get(p.id) === state.impostorId ? 3 : 1;
        }
      }
    } else {
      drinkers = players.filter((p) => p.id !== state.impostorId).map((p) => p.id);
      scoreDeltas[state.impostorId] = 3;
    }

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    state.lastSummary = {
      sniped,
      eliminatedId,
      impostorId: state.impostorId,
      civilWord: state.civilWord,
      impostorWord: state.impostorWord,
      drinkers,
      scoreDeltas
    };
    state.phase = 'round_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_clue' && state.phase === 'clues') {
      if (state.turnOrder[state.turnIndex] !== playerId) return { ok: false, error: 'Most nem te jössz!' };
      const text = String(payload.text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 30);
      if (!text) return { ok: false, error: 'Írj be egy szót!' };
      const myWord = playerId === state.impostorId ? state.impostorWord : state.civilWord;
      if (text.toLowerCase() === myWord.toLowerCase()) {
        return { ok: false, error: 'A saját szavadat ne írd le szó szerint!' };
      }
      state.clues.push({ playerId, text });
      clearPhaseTimer();
      advanceTurn();
      return { ok: true };
    }

    if (action === 'vote' && state.phase === 'vote') {
      const targetId = String(payload.targetId || '');
      if (targetId === playerId) return { ok: false, error: 'Saját magadra nem szavazhatsz.' };
      if (!players.some((p) => p.id === targetId)) return { ok: false, error: 'Érvénytelen játékos.' };
      state.votes.set(playerId, targetId);
      if (activePlayers().every((p) => state.votes.has(p.id))) {
        resolveRound();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'clues') {
        const cid = state.turnOrder[state.turnIndex];
        if (cid) state.clues.push({ playerId: cid, text: '(átugorva)' });
        clearPhaseTimer();
        advanceTurn();
      } else if (state.phase === 'vote') {
        resolveRound();
      }
      return { ok: true };
    }

    if (action === 'next_round' && me.isHost && state.phase === 'round_result') {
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
      phase: state.phase,
      deadline: phaseDeadline,
      currentTurnPlayerId: state.phase === 'clues' ? state.turnOrder[state.turnIndex] || null : null,
      clues: state.clues,
      voteCount: state.votes.size,
      expectedCount: activePlayers().length,
      summary: state.phase === 'round_result' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    return {
      ...buildCommonView(),
      myWord: playerId === state.impostorId ? state.impostorWord : state.civilWord,
      myVote: state.votes.get(playerId) || null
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
    cleanup: clearPhaseTimer
  };
}

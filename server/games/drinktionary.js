import { DRINKTIONARY_WORDS } from '../content/drinktionary.js';

export const meta = {
  id: 'drinktionary',
  title: 'Kamuszótár',
  subtitle: 'Drinktionary / Balderdash',
  tagline: 'Egy létező, elképesztő magyar szó — írj hozzá meggyőző kamu jelentést, és verd át a többieket!',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'forest',
  shotsRule: 'Rossz tipp = 1 feles! Ha valaki bedől a te kamu jelentésednek, kioszthatsz neki egy felest!',
  rules: [
    'Minden körben felbukkan egy valódi, ritka magyar szó vagy tájszó.',
    'Mindenki ír hozzá egy szótárszerű kamu jelentést — az igazi definíció is titokban bekerül közéjük.',
    'Szavazzatok, melyik az igazi! Aki mellétippel, iszik; akit átvertél, annak kioszthatsz egy felest!'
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
  const totalRounds = Math.min(Math.max(Number(options.rounds) || 5, 2), 8);
  const deck = shuffle(DRINKTIONARY_WORDS);
  let ptr = 0;
  let timer = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    phase: 'write', // write | vote | reveal | game_over
    entry: null, // { word, def }
    fakes: new Map(), // authorId -> text
    options: [], // { id, text, isReal, authorId }
    votes: new Map(), // voterId -> optionId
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
    state.entry = deck[ptr++ % deck.length];
    state.fakes = new Map();
    state.options = [];
    state.votes = new Map();
    state.lastSummary = null;
    state.phase = 'write';
    setPhaseTimer(55_000, () => beginVote());
    helpers.broadcast();
  }

  function beginVote() {
    if (state.phase !== 'write') return;
    clearPhaseTimer();
    const list = [
      { id: 'def_real', text: state.entry.def, isReal: true, authorId: null }
    ];
    let i = 0;
    for (const [authorId, text] of state.fakes.entries()) {
      list.push({ id: `def_f_${i++}`, text, isReal: false, authorId });
    }
    if (list.length === 1) {
      list.push({ id: 'def_decoy', text: 'Régi falusi konyhai eszköz, főleg ünnepnapokon használták.', isReal: false, authorId: null });
    }
    state.options = shuffle(list);
    state.votes = new Map();
    state.phase = 'vote';
    setPhaseTimer(40_000, () => revealRound());
    helpers.broadcast();
  }

  function revealRound() {
    if (state.phase !== 'vote') return;
    clearPhaseTimer();
    const players = helpers.getPlayers();
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    const optMap = new Map(state.options.map((o) => [o.id, o]));
    const votersByOpt = {};
    for (const o of state.options) votersByOpt[o.id] = [];

    const wrongVoters = [];
    const shotsHandedOut = {}; // authorId -> count

    for (const [voterId, optId] of state.votes.entries()) {
      const opt = optMap.get(optId);
      if (!opt) continue;
      votersByOpt[optId].push(voterId);
      if (opt.isReal) {
        scoreDeltas[voterId] = (scoreDeltas[voterId] || 0) + 2;
      } else {
        wrongVoters.push(voterId);
        if (opt.authorId) {
          scoreDeltas[opt.authorId] = (scoreDeltas[opt.authorId] || 0) + 2;
          shotsHandedOut[opt.authorId] = (shotsHandedOut[opt.authorId] || 0) + 1;
        }
      }
    }

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    state.lastSummary = {
      word: state.entry.word,
      realDef: state.entry.def,
      wrongVoters,
      shotsHandedOut,
      options: state.options.map((o) => ({
        id: o.id,
        text: o.text,
        isReal: o.isReal,
        authorId: o.authorId,
        voters: votersByOpt[o.id] || []
      })),
      scoreDeltas
    };
    state.phase = 'reveal';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_fake' && state.phase === 'write') {
      const text = String(payload.text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      if (text.length < 4) return { ok: false, error: 'Írj egy rövid definíciót!' };
      state.fakes.set(playerId, text);
      if (activePlayers().every((p) => state.fakes.has(p.id))) {
        beginVote();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'vote_def' && state.phase === 'vote') {
      const opt = state.options.find((o) => o.id === payload.optionId);
      if (!opt) return { ok: false, error: 'Érvénytelen választás.' };
      if (!opt.isReal && opt.authorId === playerId) {
        return { ok: false, error: 'A saját kamu jelentésedre nem szavazhatsz!' };
      }
      state.votes.set(playerId, opt.id);
      if (activePlayers().every((p) => state.votes.has(p.id))) {
        revealRound();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'write') beginVote();
      else if (state.phase === 'vote') revealRound();
      return { ok: true };
    }

    if (action === 'next_round' && me.isHost && state.phase === 'reveal') {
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
      word: state.entry ? state.entry.word : '',
      fakeCount: state.fakes.size,
      voteCount: state.votes.size,
      expectedCount: activePlayers().length,
      publicOptions: state.phase === 'vote' ? state.options.map((o) => ({ id: o.id, text: o.text })) : null,
      summary: state.phase === 'reveal' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    return {
      ...buildCommonView(),
      myFake: state.fakes.get(playerId) || null,
      myVote: state.votes.get(playerId) || null,
      myOwnOptionId: state.phase === 'vote'
        ? (state.options.find((o) => !o.isReal && o.authorId === playerId)?.id || null)
        : null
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

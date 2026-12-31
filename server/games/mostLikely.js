import { MOST_LIKELY_PROMPTS } from '../content/mostLikely.js';

export const meta = {
  id: 'most-likely',
  title: 'Ki a legvalószínűbb?',
  subtitle: 'Vak szavazás és felesek',
  tagline: 'Mindenki titokban felír egy nevet a kérdésre — egyszerre fordulnak fel a lapok!',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'cobalt',
  shotsRule: 'A legtöbb szavazatot kapó játékos iszik egy felest — döntetlennél MINDENKI iszik, aki a holtversenyben lévőkre szavazott!',
  rules: [
    'Minden körben megjelenik egy csípős „Ki a legvalószínűbb…” kérdés.',
    'Mindenki titokban rábök egy játékosra az asztalnál.',
    'Egyszerre fordulnak fel a szavazatok! A „győztes” iszik egy felest, döntetlen esetén a rájuk szavazók mind isznak!'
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
  const totalRounds = Math.min(Math.max(Number(options.rounds) || 7, 3), 12);
  const deck = shuffle(MOST_LIKELY_PROMPTS);
  let ptr = 0;
  let timer = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    phase: 'vote', // vote | reveal | game_over
    prompt: '',
    votes: new Map(), // voterId -> targetId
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
    state.prompt = deck[ptr++ % deck.length];
    state.votes = new Map();
    state.lastSummary = null;
    state.phase = 'vote';
    setPhaseTimer(35_000, () => revealRound());
    helpers.broadcast();
  }

  function revealRound() {
    if (state.phase !== 'vote') return;
    clearPhaseTimer();

    const players = helpers.getPlayers();
    const tally = new Map();
    for (const p of players) tally.set(p.id, []);

    for (const [voterId, targetId] of state.votes.entries()) {
      if (tally.has(targetId)) tally.get(targetId).push(voterId);
    }

    let maxVotes = 0;
    let leaders = [];
    for (const [pid, voters] of tally.entries()) {
      if (voters.length > maxVotes) {
        maxVotes = voters.length;
        leaders = [pid];
      } else if (voters.length === maxVotes && maxVotes > 0) {
        leaders.push(pid);
      }
    }

    const isTie = leaders.length > 1;
    const drinkers = [];
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    if (maxVotes > 0) {
      if (!isTie) {
        drinkers.push(leaders[0]);
      } else {
        // Tie: everyone who voted for any of the tied winners drinks!
        const set = new Set();
        for (const lid of leaders) {
          for (const vid of tally.get(lid) || []) set.add(vid);
        }
        drinkers.push(...set);
      }
      // Majority voters earn +1 point
      for (const [voterId, targetId] of state.votes.entries()) {
        if (leaders.includes(targetId)) {
          scoreDeltas[voterId] = 1;
          helpers.addScore(voterId, 1);
        }
      }
    }

    const breakdown = players
      .map((p) => ({
        playerId: p.id,
        voters: tally.get(p.id) || [],
        count: (tally.get(p.id) || []).length
      }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);

    state.lastSummary = {
      isTie,
      leaders,
      drinkers,
      maxVotes,
      breakdown,
      scoreDeltas
    };
    state.phase = 'reveal';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'vote' && state.phase === 'vote') {
      const targetId = String(payload.targetId || '');
      if (!players.some((p) => p.id === targetId)) return { ok: false, error: 'Érvénytelen játékos.' };
      state.votes.set(playerId, targetId);
      if (activePlayers().every((p) => state.votes.has(p.id))) {
        revealRound();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost && state.phase === 'vote') {
      revealRound();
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
      prompt: state.prompt,
      voteCount: state.votes.size,
      expectedCount: activePlayers().length,
      summary: state.phase === 'reveal' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    return {
      ...buildCommonView(),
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

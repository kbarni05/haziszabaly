import { COVER_STORY_BOARDS } from '../content/coverStory.js';

export const meta = {
  id: 'cover-story',
  title: 'Fedősztori',
  subtitle: 'Blöff és lebuktatás',
  tagline: 'Egy 4×4-es tábla, egy titkos mező — és egy beépült játékos, aki csak teszi a fejét.',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'vermilion',
  shotsRule: 'Ha a Beépült elbukik, iszik egy felest! Ha megússza vagy ellopja a kört, minden Beavatott iszik egy kortyot!',
  rules: [
    'Mindenki látja a 4×4-es táblát, de csak a Beavatottak tudják, melyik a titkos mező.',
    'Sorban mindenki mond egyetlen rövid nyomot. Ne légy túl egyértelmű, de ne is tűnj gyanúsnak!',
    'Vita után szavazzatok, ki a Beépült. Ha lebukik, még egyetlen tippel ellophatja a győzelmet!'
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
  const usedBoardIds = new Set();
  let lastOutsiderId = null;

  let timer = null;
  let phaseDeadline = null;

  const state = {
    round: 0,
    totalRounds,
    phase: 'reveal', // reveal | clues | vote | last_stand | round_result | game_over
    board: null,
    secretIndex: 0,
    outsiderId: null,
    readyIds: new Set(),
    turnOrder: [],
    turnIndex: 0,
    clues: [], // { playerId, text }
    votes: new Map(), // voterId -> targetId
    accusedId: null,
    caughtOutsider: false,
    lastStandGuess: null,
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
    let pool = COVER_STORY_BOARDS.filter((b) => !usedBoardIds.has(b.id));
    if (pool.length === 0) {
      usedBoardIds.clear();
      pool = COVER_STORY_BOARDS;
    }
    const board = pool[Math.floor(Math.random() * pool.length)];
    usedBoardIds.add(board.id);

    const players = activePlayers();
    const candidates = players.length > 1 ? players.filter((p) => p.id !== lastOutsiderId) : players;
    const outsider = candidates[Math.floor(Math.random() * candidates.length)];
    lastOutsiderId = outsider.id;

    state.board = board;
    state.secretIndex = Math.floor(Math.random() * 16);
    state.outsiderId = outsider.id;
    state.readyIds = new Set();
    state.turnOrder = shuffle(players.map((p) => p.id));
    state.turnIndex = 0;
    state.clues = [];
    state.votes = new Map();
    state.accusedId = null;
    state.caughtOutsider = false;
    state.lastStandGuess = null;
    state.lastSummary = null;
    state.phase = 'reveal';

    setPhaseTimer(18_000, () => beginClues());
    helpers.broadcast();
  }

  function beginClues() {
    if (state.phase !== 'reveal') return;
    state.phase = 'clues';
    state.turnIndex = 0;
    scheduleClueTimeout();
    helpers.broadcast();
  }

  function scheduleClueTimeout() {
    setPhaseTimer(35_000, () => {
      const currentId = state.turnOrder[state.turnIndex];
      if (currentId) {
        state.clues.push({ playerId: currentId, text: '(passzolt)' });
      }
      advanceTurn();
    });
  }

  function advanceTurn() {
    state.turnIndex += 1;
    // Skip disconnected players automatically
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
    setPhaseTimer(75_000, () => finishVote());
    helpers.broadcast();
  }

  function finishVote() {
    if (state.phase !== 'vote') return;
    clearPhaseTimer();

    const tally = new Map();
    for (const targetId of state.votes.values()) {
      tally.set(targetId, (tally.get(targetId) || 0) + 1);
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

    // Outsider is caught if they have the sole highest votes (ties let the outsider slip through!)
    if (leaders.length === 1 && leaders[0] === state.outsiderId && maxVotes > 0) {
      state.accusedId = state.outsiderId;
      state.caughtOutsider = true;
      state.phase = 'last_stand';
      setPhaseTimer(25_000, () => resolveRound(null));
      helpers.broadcast();
    } else {
      state.accusedId = leaders.length === 1 ? leaders[0] : null;
      state.caughtOutsider = false;
      resolveRound(null);
    }
  }

  function resolveRound(guessIndex) {
    clearPhaseTimer();
    state.lastStandGuess = guessIndex;
    const players = helpers.getPlayers();
    const scoreDeltas = {};
    for (const p of players) scoreDeltas[p.id] = 0;

    let outcome = 'escaped'; // escaped | stolen | caught
    let headline = '';
    let subline = '';

    if (!state.caughtOutsider) {
      outcome = 'escaped';
      scoreDeltas[state.outsiderId] = 3;
      headline = 'A Beépült megúszta!';
      subline = 'Nem sikerült egyértelműen lebuktatni — a blöff bejött.';
    } else if (guessIndex === state.secretIndex) {
      outcome = 'stolen';
      scoreDeltas[state.outsiderId] = 2;
      for (const [voterId, targetId] of state.votes.entries()) {
        if (targetId === state.outsiderId) {
          scoreDeltas[voterId] = (scoreDeltas[voterId] || 0) + 1;
        }
      }
      headline = 'Lebukott — de ellopta a győzelmet!';
      subline = `Az utolsó esélyén pontosan eltalálta a titkos mezőt: „${state.board.items[state.secretIndex]}”.`;
    } else {
      outcome = 'caught';
      for (const p of players) {
        if (p.id !== state.outsiderId) {
          const votedRight = state.votes.get(p.id) === state.outsiderId;
          scoreDeltas[p.id] = votedRight ? 3 : 1;
        }
      }
      headline = 'A Beépült elbukott!';
      subline = `A titkos mező „${state.board.items[state.secretIndex]}” volt — a Beavatottak győztek.`;
    }

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    const voteList = [];
    for (const [voterId, targetId] of state.votes.entries()) {
      voteList.push({ voterId, targetId });
    }

    state.lastSummary = {
      outcome,
      headline,
      subline,
      outsiderId: state.outsiderId,
      secretIndex: state.secretIndex,
      secretWord: state.board.items[state.secretIndex],
      lastStandGuess: guessIndex,
      votes: voteList,
      scoreDeltas
    };
    state.phase = 'round_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'ready' && state.phase === 'reveal') {
      state.readyIds.add(playerId);
      const alive = activePlayers();
      if (alive.every((p) => state.readyIds.has(p.id))) {
        beginClues();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'submit_clue' && state.phase === 'clues') {
      const currentId = state.turnOrder[state.turnIndex];
      if (currentId !== playerId) return { ok: false, error: 'Most nem te jössz!' };
      const text = String(payload.text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 32);
      if (!text) return { ok: false, error: 'Írj be legalább egy szót!' };

      // Gently prevent insiders from literally typing the secret word
      const secretLower = state.board.items[state.secretIndex].toLowerCase();
      if (playerId !== state.outsiderId && text.toLowerCase() === secretLower) {
        return { ok: false, error: 'Ne írd le szó szerint a titkos mezőt!' };
      }

      state.clues.push({ playerId, text });
      clearPhaseTimer();
      advanceTurn();
      return { ok: true };
    }

    if (action === 'vote' && state.phase === 'vote') {
      const targetId = payload.targetId;
      if (targetId === playerId) return { ok: false, error: 'Saját magadra nem szavazhatsz.' };
      if (!players.some((p) => p.id === targetId)) return { ok: false, error: 'Érvénytelen játékos.' };
      state.votes.set(playerId, targetId);

      const alive = activePlayers();
      if (alive.every((p) => state.votes.has(p.id))) {
        finishVote();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'last_stand_guess' && state.phase === 'last_stand') {
      if (playerId !== state.outsiderId) return { ok: false, error: 'Most csak a Beépült tippelhet.' };
      const idx = Number(payload.index);
      if (!Number.isInteger(idx) || idx < 0 || idx > 15) return { ok: false, error: 'Érvénytelen mező.' };
      resolveRound(idx);
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'reveal') beginClues();
      else if (state.phase === 'clues') {
        const currentId = state.turnOrder[state.turnIndex];
        if (currentId) state.clues.push({ playerId: currentId, text: '(átugorva)' });
        clearPhaseTimer();
        advanceTurn();
      } else if (state.phase === 'vote') finishVote();
      else if (state.phase === 'last_stand') resolveRound(null);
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
      phase: state.phase,
      deadline: phaseDeadline,
      board: state.board,
      turnOrder: state.turnOrder,
      currentTurnPlayerId: state.phase === 'clues' ? state.turnOrder[state.turnIndex] || null : null,
      clues: state.clues,
      readyCount: state.readyIds.size,
      voteCount: state.votes.size,
      accusedId: state.accusedId,
      outsiderRevealedId: state.phase === 'last_stand' || state.phase === 'round_result' ? state.outsiderId : null,
      summary: state.phase === 'round_result' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    const isOutsider = playerId === state.outsiderId;
    const revealSecret = !isOutsider || state.phase === 'round_result' || state.phase === 'game_over';
    return {
      ...buildCommonView(),
      role: isOutsider ? 'outsider' : 'insider',
      secretIndex: revealSecret ? state.secretIndex : null,
      isReady: state.readyIds.has(playerId),
      myVote: state.votes.get(playerId) || null
    };
  }

  function getHostView() {
    const revealSecret = state.phase === 'round_result' || state.phase === 'game_over';
    return {
      ...buildCommonView(),
      secretIndex: revealSecret ? state.secretIndex : null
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

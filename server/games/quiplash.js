import { QUIPLASH_PROMPTS } from '../content/partyExtras.js';

export const meta = {
  id: 'quiplash',
  title: 'Csattanó',
  subtitle: 'Poénpárbaj (Quiplash-stílus)',
  tagline: 'Ugyanarra az elborult felvetésre ketten írtok poént — a többiek szavaznak, a béna válaszért pedig ital jár!',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'ochre',
  shotsRule: 'A párbaj vesztese iszik 1 kortyot — aki 0 szavazattal (kínos csönd!) ég le, egy teljes felest iszik!',
  rules: [
    'Mindenki kap 2 őrült magyar felvetést — mindegyikre egy titkos ellenfél is válaszol párhuzamosan.',
    'Ezután 1v1 párbajokban jelennek meg a válaszok, a többiek pedig megszavazzák a viccesebbet.',
    'Aki nagy fölénnyel (telitalálattal) nyer, bónuszpontot kap — a 0 szavazatos bukott poén felesbe kerül!'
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
  const players = shuffle(helpers.getPlayers().filter((p) => p.connected));
  const promptDeck = shuffle(QUIPLASH_PROMPTS);
  let timer = null;
  let phaseDeadline = null;

  // Create N head-to-head matchups so every player answers exactly 2 prompts
  const matchups = players.map((p, idx) => {
    const opp = players[(idx + 1) % players.length];
    return {
      id: `m_${idx}`,
      prompt: promptDeck[idx % promptDeck.length],
      playerA: p.id,
      playerB: opp.id,
      answerA: null,
      answerB: null
    };
  });

  const state = {
    phase: 'write', // write | battle_vote | battle_result | game_over
    matchups,
    battleIndex: 0,
    votes: new Map(), // voterId -> 'A' | 'B'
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

  function playerDoneWriting(pid) {
    return state.matchups
      .filter((m) => m.playerA === pid || m.playerB === pid)
      .every((m) => (m.playerA === pid ? m.answerA !== null : m.answerB !== null));
  }

  function startBattle(index) {
    clearPhaseTimer();
    if (index >= state.matchups.length) {
      state.phase = 'game_over';
      helpers.broadcast();
      return;
    }
    state.battleIndex = index;
    state.votes = new Map();
    state.lastSummary = null;
    state.phase = 'battle_vote';
    setPhaseTimer(30_000, () => resolveBattle());
    helpers.broadcast();
  }

  function resolveBattle() {
    if (state.phase !== 'battle_vote') return;
    clearPhaseTimer();
    const m = state.matchups[state.battleIndex];
    const votersA = [];
    const votersB = [];
    for (const [vid, side] of state.votes.entries()) {
      if (side === 'A') votersA.push(vid);
      else if (side === 'B') votersB.push(vid);
    }

    const totalV = votersA.length + votersB.length;
    let ptsA = votersA.length;
    let ptsB = votersB.length;
    let quipWinner = null; // 'A' | 'B' | 'tie'
    let fullShotLoserId = null;
    let sipLoserId = null;

    if (votersA.length > votersB.length) {
      quipWinner = 'A';
      ptsA += 2;
      if (votersB.length === 0 && totalV > 0) {
        ptsA += 1; // Telitalálat bonus!
        fullShotLoserId = m.playerB;
      } else {
        sipLoserId = m.playerB;
      }
    } else if (votersB.length > votersA.length) {
      quipWinner = 'B';
      ptsB += 2;
      if (votersA.length === 0 && totalV > 0) {
        ptsB += 1;
        fullShotLoserId = m.playerA;
      } else {
        sipLoserId = m.playerA;
      }
    } else {
      quipWinner = 'tie';
      ptsA += 1;
      ptsB += 1;
    }

    if (ptsA > 0) helpers.addScore(m.playerA, ptsA);
    if (ptsB > 0) helpers.addScore(m.playerB, ptsB);

    state.lastSummary = {
      prompt: m.prompt,
      playerA: m.playerA,
      playerB: m.playerB,
      answerA: m.answerA || '(Kínos csönd…)',
      answerB: m.answerB || '(Kínos csönd…)',
      votersA,
      votersB,
      ptsA,
      ptsB,
      quipWinner,
      fullShotLoserId,
      sipLoserId
    };
    state.phase = 'battle_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const playersAll = helpers.getPlayers();
    const me = playersAll.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_quip' && state.phase === 'write') {
      const m = state.matchups.find((x) => x.id === payload.matchupId);
      if (!m) return { ok: false, error: 'Érvénytelen felvetés.' };
      const text = String(payload.text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 90);
      if (!text) return { ok: false, error: 'Írj be egy poént!' };
      if (m.playerA === playerId) m.answerA = text;
      else if (m.playerB === playerId) m.answerB = text;
      else return { ok: false };

      if (activePlayers().every((p) => playerDoneWriting(p.id))) {
        startBattle(0);
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'vote_quip' && state.phase === 'battle_vote') {
      const m = state.matchups[state.battleIndex];
      if (playerId === m.playerA || playerId === m.playerB) {
        return { ok: false, error: 'A saját párbajodra nem szavazhatsz!' };
      }
      const side = payload.side === 'A' || payload.side === 'B' ? payload.side : null;
      if (!side) return { ok: false };
      state.votes.set(playerId, side);

      const expected = activePlayers().filter((p) => p.id !== m.playerA && p.id !== m.playerB);
      if (expected.every((p) => state.votes.has(p.id))) {
        resolveBattle();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'write') startBattle(0);
      else if (state.phase === 'battle_vote') resolveBattle();
      return { ok: true };
    }

    if (action === 'next_battle' && state.phase === 'battle_result' && me.isHost) {
      startBattle(state.battleIndex + 1);
      return { ok: true };
    }

    return { ok: false };
  }

  function buildCommonView() {
    const m = state.matchups[state.battleIndex] || null;
    const expectedVoters = m ? activePlayers().filter((p) => p.id !== m.playerA && p.id !== m.playerB).length : 0;
    return {
      phase: state.phase,
      deadline: phaseDeadline,
      battleIndex: state.battleIndex,
      totalBattles: state.matchups.length,
      doneWritersCount: activePlayers().filter((p) => playerDoneWriting(p.id)).length,
      expectedWriters: activePlayers().length,
      currentBattle:
        state.phase === 'battle_vote' && m
          ? {
              prompt: m.prompt,
              answerA: m.answerA || '(Kínos csönd…)',
              answerB: m.answerB || '(Kínos csönd…)'
            }
          : null,
      voteCount: state.votes.size,
      expectedVoters,
      summary: state.phase === 'battle_result' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    const myPrompts = state.matchups
      .filter((m) => m.playerA === playerId || m.playerB === playerId)
      .map((m) => ({
        id: m.id,
        prompt: m.prompt,
        myAnswer: m.playerA === playerId ? m.answerA : m.answerB
      }));
    const m = state.matchups[state.battleIndex];
    const isDuelist = m ? m.playerA === playerId || m.playerB === playerId : false;

    return {
      ...buildCommonView(),
      myPrompts,
      isDuelist,
      myVote: state.votes.get(playerId) || null
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  setPhaseTimer(70_000, () => startBattle(0));
  helpers.broadcast();

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearPhaseTimer
  };
}

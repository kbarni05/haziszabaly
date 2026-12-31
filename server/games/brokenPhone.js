import { BROKEN_PHONE_IDEAS } from '../content/partyExtras.js';

export const meta = {
  id: 'broken-phone',
  title: 'Törött telefon',
  subtitle: 'Rajz–tipp lánc (Gartic / Telestrations)',
  tagline: 'Írj egy elborult mondatot, add tovább rajzolásra, aztán tippelésre — a végén megnézzük, mi lett belőle.',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'vermilion',
  shotsRule: 'A lánc végén megszavazzátok, ki törte el legdurvábban a füzetet — ő iszik egy felest!',
  rules: [
    'Mindenki ír egy elborult magyar mondatot (vagy kérhet 1 gombnyomással kész ötletet).',
    'A füzetek körbejárnak: hol rajzolnod kell az előző tipp alapján, hol meg kell tippelned az előző rajzot.',
    'A végén együtt végigpörgetjük az összes füzetet — ahol totál szétesett a lánc, ott repül a feles!'
  ]
};

export function createGame(room, options, helpers) {
  let timer = null;
  let phaseDeadline = null;

  const players = helpers.getPlayers().filter((p) => p.connected);
  const playerIds = players.map((p) => p.id);
  const totalSteps = Math.min(playerIds.length, 6); // Step 0 = write, 1 = draw, 2 = guess, ...

  // One chain per player
  const chains = playerIds.map((ownerId) => ({
    ownerId,
    entries: [] // { type: 'text'|'draw', authorId, content }
  }));

  const state = {
    phase: 'step', // step | gallery | game_over
    stepIndex: 0,
    totalSteps,
    chains,
    submittedThisStep: new Map(), // playerId -> content
    galleryIndex: 0,
    breakerVotes: new Map(), // voterId -> targetAuthorId (for current gallery chain)
    scoredChains: new Set(),
    ideas: BROKEN_PHONE_IDEAS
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

  function stepMode(idx = state.stepIndex) {
    if (idx === 0) return 'write';
    return idx % 2 === 1 ? 'draw' : 'guess';
  }

  function chainIndexFor(playerId, stepIdx = state.stepIndex) {
    const pIdx = playerIds.indexOf(playerId);
    if (pIdx < 0) return -1;
    return (pIdx + stepIdx) % chains.length;
  }

  function startStep(idx) {
    clearPhaseTimer();
    if (idx >= state.totalSteps) {
      state.phase = 'gallery';
      state.galleryIndex = 0;
      state.breakerVotes = new Map();
      helpers.broadcast();
      return;
    }
    state.phase = 'step';
    state.stepIndex = idx;
    state.submittedThisStep = new Map();
    const mode = stepMode(idx);
    const ms = mode === 'draw' ? 60_000 : 40_000;
    setPhaseTimer(ms, () => commitStep());
    helpers.broadcast();
  }

  function commitStep() {
    clearPhaseTimer();
    const mode = stepMode(state.stepIndex);
    for (let i = 0; i < playerIds.length; i++) {
      const pid = playerIds[i];
      const cIdx = chainIndexFor(pid, state.stepIndex);
      if (cIdx < 0) continue;
      let content = state.submittedThisStep.get(pid);
      if (!content) {
        if (mode === 'draw') {
          content = null;
        } else if (mode === 'write') {
          content = BROKEN_PHONE_IDEAS[Math.floor(Math.random() * BROKEN_PHONE_IDEAS.length)];
        } else {
          content = '(fogalmam sincs, mi ez)';
        }
      }
      state.chains[cIdx].entries.push({
        type: mode === 'draw' ? 'draw' : 'text',
        authorId: pid,
        content
      });
    }
    startStep(state.stepIndex + 1);
  }

  function activePlayers() {
    return helpers.getPlayers().filter((p) => p.connected && playerIds.includes(p.id));
  }

  function onAction(playerId, action, payload) {
    const playersAll = helpers.getPlayers();
    const me = playersAll.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_step' && state.phase === 'step') {
      const mode = stepMode(state.stepIndex);
      if (mode === 'draw') {
        const img = typeof payload.imageData === 'string' ? payload.imageData : '';
        if (img && !img.startsWith('data:image/')) return { ok: false, error: 'Érvénytelen rajz.' };
        if (img.length > 500_000) return { ok: false, error: 'Túl nagy rajz.' };
        state.submittedThisStep.set(playerId, img || null);
      } else {
        const text = String(payload.text || '')
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 80);
        if (text.length < 2) return { ok: false, error: 'Írj egy rövid mondatot!' };
        state.submittedThisStep.set(playerId, text);
      }

      if (activePlayers().every((p) => state.submittedThisStep.has(p.id))) {
        commitStep();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'vote_breaker' && state.phase === 'gallery') {
      const targetId = String(payload.authorId || '');
      if (!playersAll.some((p) => p.id === targetId)) return { ok: false };
      state.breakerVotes.set(playerId, targetId);
      helpers.broadcast();
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost && state.phase === 'step') {
      commitStep();
      return { ok: true };
    }

    if (action === 'next_chain' && state.phase === 'gallery' && me.isHost) {
      // Award +1 surviving point to players NOT voted as the biggest chain-breaker if votes exist
      if (!state.scoredChains.has(state.galleryIndex) && state.breakerVotes.size > 0) {
        state.scoredChains.add(state.galleryIndex);
        const tally = new Map();
        for (const tid of state.breakerVotes.values()) {
          tally.set(tid, (tally.get(tid) || 0) + 1);
        }
        let maxV = 0;
        let topId = null;
        for (const [tid, c] of tally.entries()) {
          if (c > maxV) {
            maxV = c;
            topId = tid;
          }
        }
        const chain = state.chains[state.galleryIndex];
        if (chain) {
          for (const e of chain.entries) {
            if (e.authorId !== topId) helpers.addScore(e.authorId, 1);
          }
        }
      }

      if (state.galleryIndex + 1 >= state.chains.length) {
        state.phase = 'game_over';
        helpers.broadcast();
      } else {
        state.galleryIndex += 1;
        state.breakerVotes = new Map();
        helpers.broadcast();
      }
      return { ok: true };
    }

    return { ok: false };
  }

  function breakerTallyObj() {
    const counts = {};
    for (const tid of state.breakerVotes.values()) {
      counts[tid] = (counts[tid] || 0) + 1;
    }
    return counts;
  }

  function buildCommonView() {
    return {
      phase: state.phase,
      deadline: phaseDeadline,
      stepIndex: state.stepIndex,
      totalSteps: state.totalSteps,
      stepMode: stepMode(state.stepIndex),
      submittedCount: state.submittedThisStep.size,
      expectedCount: activePlayers().length,
      galleryIndex: state.galleryIndex,
      totalChains: state.chains.length,
      currentChain: state.phase === 'gallery' ? state.chains[state.galleryIndex] || null : null,
      breakerCounts: state.phase === 'gallery' ? breakerTallyObj() : {}
    };
  }

  function getPlayerView(playerId) {
    const cIdx = chainIndexFor(playerId, state.stepIndex);
    const prevEntry = cIdx >= 0 && state.chains[cIdx].entries.length > 0
      ? state.chains[cIdx].entries[state.chains[cIdx].entries.length - 1]
      : null;

    return {
      ...buildCommonView(),
      hasSubmitted: state.submittedThisStep.has(playerId),
      prevEntry: state.phase === 'step' ? prevEntry : null,
      randomIdea: BROKEN_PHONE_IDEAS[(state.stepIndex + Math.abs(playerId.charCodeAt(2) || 0) + Math.floor(Date.now() / 60000)) % BROKEN_PHONE_IDEAS.length],
      myBreakerVote: state.breakerVotes.get(playerId) || null
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  startStep(0);

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearPhaseTimer
  };
}

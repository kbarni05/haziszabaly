import { COUNTERFEIT_PROMPTS } from '../content/counterfeit.js';

export const meta = {
  id: 'counterfeit',
  title: 'Hamisítvány',
  subtitle: 'Rajz és cím-szabotázs',
  tagline: 'Rajzolj meg egy abszurd jelenetet — a többiek pedig hamis címekkel próbálják átverni a galériát.',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3–10 fő',
  accent: 'forest',
  shotsRule: 'Ha bedőlsz valaki kamucímének, iszol egy kortyot — ha a művész rajzát senki sem ismeri fel, a művész iszik egy felest!',
  rules: [
    'Mindenki egyszerre kap egy titkos rajzfeladatot, és 60 másodperc alatt megrajzolja az ujjával.',
    'Ezután kiállítjuk a műveket: a művész kivételével mindenki ír hozzá egy meggyőző kamucímet.',
    'Szavazzatok, melyik volt az eredeti feladat! Pont jár a felismerésért és minden átvert szavazóért is.'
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

function normalizeTitle(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:"'„”\-–—]/g, '')
    .replace(/\s+/g, ' ');
}

export function createGame(room, options, helpers) {
  let timer = null;
  let phaseDeadline = null;

  const players = helpers.getPlayers().filter((p) => p.connected);
  const promptDeck = shuffle(COUNTERFEIT_PROMPTS);

  // One artwork per player
  const artworks = players.map((p, idx) => ({
    artistId: p.id,
    prompt: promptDeck[idx % promptDeck.length],
    imageData: null,
    submitted: false
  }));

  const state = {
    phase: 'draw', // draw | fake_title | vote | showcase_result | game_over
    artworks,
    showcaseIndex: 0,
    fakeTitles: new Map(), // authorId -> text
    options: [], // [{ id, text, isReal, authorId }]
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

  function startDrawingPhase() {
    state.phase = 'draw';
    setPhaseTimer(65_000, () => startShowcase(0));
    helpers.broadcast();
  }

  function currentArtwork() {
    return state.artworks[state.showcaseIndex] || null;
  }

  function startShowcase(index) {
    clearPhaseTimer();
    if (index >= state.artworks.length) {
      state.phase = 'game_over';
      helpers.broadcast();
      return;
    }
    state.showcaseIndex = index;
    state.fakeTitles = new Map();
    state.options = [];
    state.votes = new Map();
    state.lastSummary = null;
    state.phase = 'fake_title';

    setPhaseTimer(40_000, () => beginVoting());
    helpers.broadcast();
  }

  function beginVoting() {
    if (state.phase !== 'fake_title') return;
    clearPhaseTimer();
    const art = currentArtwork();

    const list = [
      {
        id: 'opt_real',
        text: art.prompt,
        isReal: true,
        authorId: art.artistId
      }
    ];

    let idx = 0;
    for (const [authorId, text] of state.fakeTitles.entries()) {
      list.push({
        id: `opt_f_${idx++}`,
        text,
        isReal: false,
        authorId
      });
    }

    // If nobody submitted a fake title before timeout, add a clean fallback decoy
    if (list.length === 1) {
      list.push({
        id: 'opt_decoy',
        text: 'Ismeretlen művész: Cím nélküli tanulmány',
        isReal: false,
        authorId: null
      });
    }

    state.options = shuffle(list);
    state.votes = new Map();
    state.phase = 'vote';

    setPhaseTimer(35_000, () => resolveShowcase());
    helpers.broadcast();
  }

  function resolveShowcase() {
    if (state.phase !== 'vote') return;
    clearPhaseTimer();

    const art = currentArtwork();
    const playersAll = helpers.getPlayers();
    const scoreDeltas = {};
    for (const p of playersAll) scoreDeltas[p.id] = 0;

    const optionMap = new Map(state.options.map((o) => [o.id, o]));
    const votersByOption = {};
    for (const o of state.options) votersByOption[o.id] = [];

    let correctCount = 0;
    for (const [voterId, optId] of state.votes.entries()) {
      const opt = optionMap.get(optId);
      if (!opt) continue;
      votersByOption[optId].push(voterId);
      if (opt.isReal) {
        scoreDeltas[voterId] = (scoreDeltas[voterId] || 0) + 2;
        correctCount += 1;
      } else if (opt.authorId) {
        scoreDeltas[opt.authorId] = (scoreDeltas[opt.authorId] || 0) + 2;
      }
    }

    if (correctCount > 0) {
      scoreDeltas[art.artistId] = (scoreDeltas[art.artistId] || 0) + correctCount;
    }

    for (const [pid, pts] of Object.entries(scoreDeltas)) {
      if (pts > 0) helpers.addScore(pid, pts);
    }

    state.lastSummary = {
      artistId: art.artistId,
      realPrompt: art.prompt,
      options: state.options.map((o) => ({
        id: o.id,
        text: o.text,
        isReal: o.isReal,
        authorId: o.authorId,
        voters: votersByOption[o.id] || []
      })),
      scoreDeltas
    };
    state.phase = 'showcase_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const playersAll = helpers.getPlayers();
    const me = playersAll.find((p) => p.id === playerId);
    if (!me) return { ok: false };

    if (action === 'submit_drawing' && state.phase === 'draw') {
      const art = state.artworks.find((a) => a.artistId === playerId);
      if (!art) return { ok: false };
      const data = typeof payload.imageData === 'string' ? payload.imageData : '';
      if (data && !data.startsWith('data:image/')) {
        return { ok: false, error: 'Érvénytelen rajzformátum.' };
      }
      if (data.length > 500_000) {
        return { ok: false, error: 'Túl nagy képfájl.' };
      }
      art.imageData = data || null;
      art.submitted = true;

      const aliveIds = new Set(activePlayers().map((p) => p.id));
      const allDone = state.artworks.filter((a) => aliveIds.has(a.artistId)).every((a) => a.submitted);
      if (allDone) {
        startShowcase(0);
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'submit_fake_title' && state.phase === 'fake_title') {
      const art = currentArtwork();
      if (playerId === art.artistId) return { ok: false, error: 'A saját művedhez nem írhatsz kamucímet.' };
      const text = String(payload.text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 72);
      if (text.length < 2) return { ok: false, error: 'Írj egy rövid címet a rajzhoz!' };
      if (normalizeTitle(text) === normalizeTitle(art.prompt)) {
        return { ok: false, error: 'Hoppá! Pont az eredeti címet találtad el — írj helyette egy hamisat!' };
      }
      state.fakeTitles.set(playerId, text);

      const expectedAuthors = activePlayers().filter((p) => p.id !== art.artistId);
      if (expectedAuthors.every((p) => state.fakeTitles.has(p.id))) {
        beginVoting();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'vote_title' && state.phase === 'vote') {
      const art = currentArtwork();
      if (playerId === art.artistId) return { ok: false, error: 'A művész ebben a körben nem szavaz.' };
      const opt = state.options.find((o) => o.id === payload.optionId);
      if (!opt) return { ok: false, error: 'Érvénytelen választás.' };
      if (opt.authorId === playerId && !opt.isReal) {
        return { ok: false, error: 'A saját kamucímedre nem szavazhatsz!' };
      }
      state.votes.set(playerId, opt.id);

      const expectedVoters = activePlayers().filter((p) => p.id !== art.artistId);
      if (expectedVoters.every((p) => state.votes.has(p.id))) {
        resolveShowcase();
      } else {
        helpers.broadcast();
      }
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost) {
      if (state.phase === 'draw') startShowcase(0);
      else if (state.phase === 'fake_title') beginVoting();
      else if (state.phase === 'vote') resolveShowcase();
      return { ok: true };
    }

    if (action === 'next_showcase' && state.phase === 'showcase_result' && me.isHost) {
      startShowcase(state.showcaseIndex + 1);
      return { ok: true };
    }

    return { ok: false };
  }

  function buildCommonView() {
    const art = currentArtwork();
    const submittedCount = state.artworks.filter((a) => a.submitted).length;
    const nonArtistCount = art ? activePlayers().filter((p) => p.id !== art.artistId).length : 0;

    return {
      phase: state.phase,
      deadline: phaseDeadline,
      totalArtworks: state.artworks.length,
      showcaseIndex: state.showcaseIndex,
      submittedCount,
      artworkImage: state.phase !== 'draw' && state.phase !== 'game_over' && art ? art.imageData : null,
      fakeTitleCount: state.fakeTitles.size,
      voteCount: state.votes.size,
      expectedCount: nonArtistCount,
      publicOptions:
        state.phase === 'vote'
          ? state.options.map((o) => ({ id: o.id, text: o.text }))
          : null,
      summary: state.phase === 'showcase_result' ? state.lastSummary : null
    };
  }

  function getPlayerView(playerId) {
    const myArt = state.artworks.find((a) => a.artistId === playerId);
    const art = currentArtwork();
    const isCurrentArtist = art ? art.artistId === playerId : false;

    return {
      ...buildCommonView(),
      myPrompt: myArt ? myArt.prompt : null,
      hasSubmittedDrawing: myArt ? myArt.submitted : false,
      isCurrentArtist,
      myFakeTitle: state.fakeTitles.get(playerId) || null,
      myVote: state.votes.get(playerId) || null,
      myOwnOptionId:
        state.phase === 'vote'
          ? (state.options.find((o) => !o.isReal && o.authorId === playerId)?.id || null)
          : null
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  startDrawingPhase();

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup: clearPhaseTimer
  };
}

import { HEADS_UP_DECKS } from '../content/headsUp.js';

export const meta = {
  id: 'heads-up',
  title: 'Homlokra!',
  subtitle: '60 mp-es homlokos mutogatás és körülírás',
  tagline: 'Tartsd a telefont a homlokodhoz! A többiek mutogatnak és körülírnak — pörögj 60 másodpercig!',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'vermilion',
  shotsRule: 'Minden passzolt kártya 1 korty! A legkevesebb pontot szerző játékos a végén iszik egy felest!',
  rules: [
    'Az aktív játékos választ egy paklit, majd a homlokához emeli a telefonját (60 másodperc).',
    'A többiek körülírják vagy elmutogatják a szót — jobb oldal/bólintás: TALÁLT (+1), bal oldal: PASSZ (1 korty).',
    'Mindenki sorra kerül egyszer; a legkevesebb pontot gyűjtő játékos a végén iszik egy felest!'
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
  const playerOrder = helpers.getPlayers().filter((p) => p.connected).map((p) => p.id);
  let timer = null;
  let phaseDeadline = null;

  const state = {
    phase: 'pick_deck', // pick_deck | playing | turn_result | game_over
    turnIndex: 0,
    playerOrder,
    selectedDeckId: HEADS_UP_DECKS[0].id,
    cardQueue: [],
    cardPtr: 0,
    currentCard: null,
    turnCorrect: [],
    turnSkipped: [],
    turnScores: {}, // playerId -> { correct, skipped }
    lastTurnSummary: null
  };

  function clearPhaseTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    phaseDeadline = null;
  }

  function currentPlayerId() {
    return state.playerOrder[state.turnIndex] || null;
  }

  function nextCard() {
    if (state.cardPtr >= state.cardQueue.length) {
      const deck = HEADS_UP_DECKS.find((d) => d.id === state.selectedDeckId) || HEADS_UP_DECKS[0];
      state.cardQueue = shuffle(deck.cards);
      state.cardPtr = 0;
    }
    state.currentCard = state.cardQueue[state.cardPtr++];
  }

  function finishTurn() {
    if (state.phase !== 'playing') return;
    clearPhaseTimer();
    const pid = currentPlayerId();
    const correct = state.turnCorrect.length;
    const skipped = state.turnSkipped.length;
    if (pid) {
      state.turnScores[pid] = { correct, skipped };
      if (correct > 0) helpers.addScore(pid, correct);
    }
    state.lastTurnSummary = {
      playerId: pid,
      correctCount: correct,
      skippedCount: skipped,
      correctCards: [...state.turnCorrect],
      skippedCards: [...state.turnSkipped]
    };
    state.currentCard = null;
    state.phase = 'turn_result';
    helpers.broadcast();
  }

  function onAction(playerId, action, payload) {
    const players = helpers.getPlayers();
    const me = players.find((p) => p.id === playerId);
    if (!me) return { ok: false };
    const activeId = currentPlayerId();

    if (action === 'select_deck' && state.phase === 'pick_deck') {
      if (playerId !== activeId && !me.isHost) return { ok: false };
      if (HEADS_UP_DECKS.some((d) => d.id === payload.deckId)) {
        state.selectedDeckId = payload.deckId;
        helpers.broadcast();
        return { ok: true };
      }
      return { ok: false };
    }

    if (action === 'start_turn' && state.phase === 'pick_deck') {
      if (playerId !== activeId && !me.isHost) return { ok: false, error: 'A soron következő játékos vagy a házigazda indíthatja!' };
      const deck = HEADS_UP_DECKS.find((d) => d.id === state.selectedDeckId) || HEADS_UP_DECKS[0];
      state.cardQueue = shuffle(deck.cards);
      state.cardPtr = 0;
      state.turnCorrect = [];
      state.turnSkipped = [];
      nextCard();
      state.phase = 'playing';
      phaseDeadline = Date.now() + 60_000;
      timer = setTimeout(() => {
        timer = null;
        phaseDeadline = null;
        finishTurn();
      }, 60_000);
      helpers.broadcast();
      return { ok: true };
    }

    if ((action === 'card_correct' || action === 'card_skip') && state.phase === 'playing') {
      if (playerId !== activeId && !me.isHost) return { ok: false };
      if (state.currentCard) {
        if (action === 'card_correct') state.turnCorrect.push(state.currentCard);
        else state.turnSkipped.push(state.currentCard);
      }
      nextCard();
      helpers.broadcast();
      return { ok: true };
    }

    if (action === 'force_next' && me.isHost && state.phase === 'playing') {
      finishTurn();
      return { ok: true };
    }

    if (action === 'next_turn' && state.phase === 'turn_result') {
      if (!me.isHost && playerId !== activeId) return { ok: false };
      state.turnIndex += 1;
      if (state.turnIndex >= state.playerOrder.length) {
        state.phase = 'game_over';
      } else {
        state.phase = 'pick_deck';
        state.lastTurnSummary = null;
      }
      helpers.broadcast();
      return { ok: true };
    }

    return { ok: false };
  }

  function buildCommonView() {
    let lowestPlayerIds = [];
    if (state.phase === 'game_over') {
      const entries = Object.entries(state.turnScores);
      if (entries.length > 0) {
        const minPts = Math.min(...entries.map(([, v]) => v.correct));
        lowestPlayerIds = entries.filter(([, v]) => v.correct === minPts).map(([pid]) => pid);
      }
    }

    return {
      phase: state.phase,
      deadline: phaseDeadline,
      turnIndex: state.turnIndex,
      totalTurns: state.playerOrder.length,
      activePlayerId: currentPlayerId(),
      decks: HEADS_UP_DECKS.map((d) => ({ id: d.id, title: d.title, count: d.cards.length })),
      selectedDeckId: state.selectedDeckId,
      currentCard: state.phase === 'playing' ? state.currentCard : null,
      liveCorrect: state.turnCorrect.length,
      liveSkipped: state.turnSkipped.length,
      turnSummary: state.phase === 'turn_result' ? state.lastTurnSummary : null,
      lowestPlayerIds
    };
  }

  function getPlayerView(playerId) {
    return {
      ...buildCommonView(),
      isMyTurn: playerId === currentPlayerId()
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

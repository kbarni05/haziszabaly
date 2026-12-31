/**
 * Egységes UNO kártyajáték motor 3 hivatalos variánshoz:
 * 1. UNO: Kegyelem nélkül (Show 'Em No Mercy) — 25 lapos kiesés, halmozás (+2/+4/+6/+10), 7-0 kézcsere, Szín kidobása
 * 2. UNO Flip! — Kétoldalas Világos/Sötét pakli, FLIP! kártya, +5, Mindenki kimarad, Joker Színhúzó
 * 3. UNO: Csak Joker! (All Wild) — Minden lap Joker, Célzott +2, Dupla kimarad, Kötelező kézcsere
 */

export const UNO_NO_MERCY_META = {
  id: 'uno-no-mercy',
  category: 'uno',
  title: 'UNO: Kegyelem nélkül',
  subtitle: 'Show ’Em No Mercy — 25 lap = kiesés!',
  tagline: 'Halmozható +2/+4/+6/+10 büntetések, 7-0 kézcserék, Szín kidobása — aki eléri a 25 lapot, azonnal kiesik!',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'vermilion',
  shotsRule: 'Aki eléri a 25 lapot és kiesik (vagy a legtöbb lappal marad a végén), iszik egy felest! Ha elfelejtesz UNO-t kiáltani és lefülelnek: 1 korty!',
  rules: [
    '25 lapos Kegyelmi szabály: ha bármikor 25 vagy több lap lesz a kezedben, azonnal KIESEL a körből!',
    'Halmozás: +2, +4, +6, +10 lapokra egyenlő vagy nagyobb értékű húzókártyát tehetsz bármilyen színben — a büntetés összeadódik!',
    '7-es = kötelező kézcsere egy választott játékossal · 0-s = mindenki továbbadja a kezét a kör irányába!',
    'Különleges lapok: Szín kidobása (minden azonos színű lapodat egyszerre dobod!), Mindenki kimarad (újra te jössz!), +6 és +10 Joker!'
  ]
};

export const UNO_FLIP_META = {
  id: 'uno-flip',
  category: 'uno',
  title: 'UNO Flip!',
  subtitle: 'Kétoldalas Világos / Sötét pakli',
  tagline: 'Minden kártyának két oldala van! Egyetlen FLIP! kártya átfordítja az egész asztalt a brutális Sötét oldalra.',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'cobalt',
  shotsRule: 'Aki Sötét oldalon +5-öt vagy Színhúzót nyel be, iszik 1 kortyot! A kör végén a legtöbb lappal maradó játékos iszik egy felest!',
  rules: [
    'Világos oldal (piros, kék, zöld, sárga): +1, Kimarad, Fordít, FLIP!, Joker és Joker +2.',
    'Amikor bárki FLIP! lapot tesz le, az egész pakli és MINDENKI keze 3D-ben átfordul a Sötét oldalra (és vissza)!',
    'Sötét oldal (magenta, pávakék, lila, narancs): +5 lap, Mindenki kimarad (azonnal újra te jössz!), és Joker Színhúzó (addig húzol, amíg meg nem jön a kért szín!).',
    'Ne felejts el UNO!-t nyomni az utolsó lapodnál, különben bárki lefülelhet +2 lapért!'
  ]
};

export const UNO_ALL_WILD_META = {
  id: 'uno-all-wild',
  category: 'uno',
  title: 'UNO: Csak Joker!',
  subtitle: 'All Wild — nincs szín, csak káosz',
  tagline: 'Minden egyes lap Joker! Bármit bármire letehetsz — Célzott +2, Dupla kimarad és Kötelező kézcsere!',
  minPlayers: 2,
  maxPlayers: 10,
  recommended: '2–10 fő',
  accent: 'ochre',
  shotsRule: 'Ha valaki Célzott +2-vel direkt rád lő, 1 korty! A kör végén a legtöbb lappal maradó játékos iszik egy felest!',
  rules: [
    'Nincs szín- vagy számegyeztetés: a saját körödben BÁRMELYIK kártyádat kijátszhatod a kezedből!',
    'Célzott +2: kiválaszthatod, pontosan KINEK adj 2 büntetőlapot az asztalnál.',
    'Dupla kimarad: egyszerre a következő KÉT játékost ugorja át!',
    'Kötelező kézcsere: kiválasztasz egy játékost és teljesen elcseréled vele a kezedet — akár az utolsó lapja előtt!'
  ]
};

const LIGHT_COLORS = ['red', 'blue', 'green', 'yellow'];
const DARK_COLORS = ['pink', 'teal', 'purple', 'orange'];

const COLOR_HU = {
  red: 'Piros',
  blue: 'Kék',
  green: 'Zöld',
  yellow: 'Sárga',
  pink: 'Magenta',
  teal: 'Pávakék',
  purple: 'Lila',
  orange: 'Narancs',
  wild: 'Joker'
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let cardUid = 1;
function mkFace(color, kind, label, drawVal = 0) {
  return { color, kind, label, drawVal };
}

function buildDeck(variant) {
  const cards = [];
  const pushSingle = (face) => cards.push({ id: `c_${cardUid++}`, light: face, dark: face });

  if (variant === 'no-mercy') {
    for (const c of LIGHT_COLORS) {
      for (let n = 0; n <= 9; n++) {
        pushSingle(mkFace(c, 'num', String(n), 0));
        pushSingle(mkFace(c, 'num', String(n), 0));
      }
      for (let k = 0; k < 2; k++) {
        pushSingle(mkFace(c, 'skip', '⊘', 0));
        pushSingle(mkFace(c, 'reverse', '⇄', 0));
        pushSingle(mkFace(c, 'draw2', '+2', 2));
        pushSingle(mkFace(c, 'draw4', '+4', 4));
        pushSingle(mkFace(c, 'discard_all', 'ALL', 0));
        pushSingle(mkFace(c, 'skip_all', '⊘⊘', 0));
      }
    }
    for (let k = 0; k < 4; k++) {
      pushSingle(mkFace('wild', 'wild_reverse_draw4', '⇄+4', 4));
      pushSingle(mkFace('wild', 'wild_draw6', '+6', 6));
      pushSingle(mkFace('wild', 'wild_draw10', '+10', 10));
      pushSingle(mkFace('wild', 'wild', 'W', 0));
    }
    return shuffle(cards);
  }

  if (variant === 'flip') {
    const lightFaces = [];
    const darkFaces = [];

    for (const c of LIGHT_COLORS) {
      for (let n = 1; n <= 9; n++) {
        lightFaces.push(mkFace(c, 'num', String(n), 0));
        lightFaces.push(mkFace(c, 'num', String(n), 0));
      }
      for (let k = 0; k < 2; k++) {
        lightFaces.push(mkFace(c, 'draw1', '+1', 1));
        lightFaces.push(mkFace(c, 'skip', '⊘', 0));
        lightFaces.push(mkFace(c, 'reverse', '⇄', 0));
        lightFaces.push(mkFace(c, 'flip', 'FLIP', 0));
      }
    }
    for (let k = 0; k < 4; k++) {
      lightFaces.push(mkFace('wild', 'wild', 'W', 0));
      lightFaces.push(mkFace('wild', 'wild_draw2', '+2', 2));
    }

    for (const c of DARK_COLORS) {
      for (let n = 1; n <= 9; n++) {
        darkFaces.push(mkFace(c, 'num', String(n), 0));
        darkFaces.push(mkFace(c, 'num', String(n), 0));
      }
      for (let k = 0; k < 2; k++) {
        darkFaces.push(mkFace(c, 'draw5', '+5', 5));
        darkFaces.push(mkFace(c, 'skip_all', '⊘⊘', 0));
        darkFaces.push(mkFace(c, 'reverse', '⇄', 0));
        darkFaces.push(mkFace(c, 'flip', 'FLIP', 0));
      }
    }
    for (let k = 0; k < 4; k++) {
      darkFaces.push(mkFace('wild', 'wild', 'W', 0));
      darkFaces.push(mkFace('wild', 'wild_draw_color', '+SZÍN', 0));
    }

    const shDark = shuffle(darkFaces);
    for (let i = 0; i < lightFaces.length; i++) {
      cards.push({ id: `c_${cardUid++}`, light: lightFaces[i], dark: shDark[i % shDark.length] });
    }
    return shuffle(cards);
  }

  // UNO All Wild!
  for (let k = 0; k < 56; k++) pushSingle(mkFace('wild', 'wild', 'W', 0));
  for (let k = 0; k < 8; k++) pushSingle(mkFace('wild', 'wild_skip', '⊘', 0));
  for (let k = 0; k < 8; k++) pushSingle(mkFace('wild', 'wild_reverse', '⇄', 0));
  for (let k = 0; k < 8; k++) pushSingle(mkFace('wild', 'wild_draw2', '+2', 2));
  for (let k = 0; k < 6; k++) pushSingle(mkFace('wild', 'wild_target_draw2', '🎯+2', 2));
  for (let k = 0; k < 6; k++) pushSingle(mkFace('wild', 'wild_swap', 'SWAP', 0));
  for (let k = 0; k < 4; k++) pushSingle(mkFace('wild', 'wild_skip2', '⊘×2', 0));
  for (let k = 0; k < 4; k++) pushSingle(mkFace('wild', 'wild_draw4', '+4', 4));
  return shuffle(cards);
}

export function createUnoGame(variant, room, options, helpers) {
  const playersInit = helpers.getPlayers().filter((p) => p.connected);
  const order = playersInit.map((p) => p.id);
  const drawPile = buildDeck(variant);
  const discardPile = [];
  const hands = new Map();
  for (const pid of order) hands.set(pid, []);

  const state = {
    variant,
    phase: 'playing', // playing | game_over
    side: 'light', // 'light' | 'dark' (used by uno-flip)
    flipCount: 0,
    order,
    eliminatedIds: new Set(),
    turnIdx: 0,
    direction: 1, // 1 clockwise, -1 counter-clockwise
    activeColor: variant === 'all-wild' ? 'wild' : 'red',
    pendingDraw: 0,
    minStackVal: 0,
    unoCalledIds: new Set(),
    winnerId: null,
    winReason: '',
    lastEvent: 'A pakli megkeverve — indul a menet!',
    eventSeq: 1,
    lastEffect: null // 'flip' | 'big_draw' | 'swap' | 'ko' | 'uno' | 'discard_all'
  };

  function faceOf(card) {
    return state.side === 'dark' ? card.dark : card.light;
  }

  function validColors() {
    if (variant === 'all-wild') return [];
    return state.side === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  }

  function playerName(pid) {
    return helpers.getPlayers().find((p) => p.id === pid)?.name || 'Játékos';
  }

  function setEvent(text, effect = null) {
    state.lastEvent = text;
    state.lastEffect = effect;
    state.eventSeq += 1;
  }

  function refillDrawPile() {
    if (drawPile.length > 0) return;
    if (discardPile.length <= 1) {
      drawPile.push(...buildDeck(variant));
      return;
    }
    const top = discardPile.pop();
    const recycled = shuffle(discardPile.splice(0, discardPile.length));
    drawPile.push(...recycled);
    discardPile.push(top);
  }

  function drawOne() {
    refillDrawPile();
    return drawPile.pop();
  }

  function activeOrder() {
    return state.order.filter((pid) => !state.eliminatedIds.has(pid));
  }

  function currentPlayerId() {
    const alive = activeOrder();
    if (alive.length === 0) return null;
    const idx = ((state.turnIdx % alive.length) + alive.length) % alive.length;
    state.turnIdx = idx;
    return alive[idx];
  }

  function advanceTurn(steps = 1) {
    const alive = activeOrder();
    if (alive.length === 0) return;
    state.turnIdx = ((state.turnIdx + state.direction * steps) % alive.length + alive.length) % alive.length;
  }

  function topCard() {
    return discardPile[discardPile.length - 1] || null;
  }

  function isPlayable(card) {
    const f = faceOf(card);
    if (variant === 'all-wild') {
      return state.pendingDraw === 0;
    }
    if (state.pendingDraw > 0) {
      if (variant === 'no-mercy') {
        return f.drawVal > 0 && f.drawVal >= state.minStackVal;
      }
      return false;
    }
    if (f.color === 'wild') return true;
    const top = topCard();
    if (!top) return true;
    const tf = faceOf(top);
    if (f.color === state.activeColor) return true;
    if (f.kind === 'num' && tf.kind === 'num' && f.label === tf.label) return true;
    if (f.kind !== 'num' && f.kind === tf.kind) return true;
    return false;
  }

  function checkElimination(pid) {
    if (variant !== 'no-mercy') return false;
    const hand = hands.get(pid);
    if (hand && hand.length >= 25) {
      state.eliminatedIds.add(pid);
      // Return eliminated player's hand to draw pile
      drawPile.unshift(...hand.splice(0, hand.length));
      const alive = activeOrder();
      if (alive.length === 1) {
        finishGame(alive[0], `${playerName(pid)} elérte a 25 lapot és KIESETT! ${playerName(alive[0])} maradt talpon utolsóként!`);
        return true;
      }
      setEvent(`KIESÉS! ${playerName(pid)} elérte a 25 lapot — nincs kegyelem!`, 'ko');
      return true;
    }
    return false;
  }

  function finishGame(winnerId, reason) {
    state.phase = 'game_over';
    state.winnerId = winnerId;
    state.winReason = reason;
    setEvent(reason, 'win');

    // Scoreboard points: winner +5, 2nd fewest +2, 3rd +1
    helpers.addScore(winnerId, 5);
    const others = state.order
      .filter((id) => id !== winnerId && !state.eliminatedIds.has(id))
      .sort((a, b) => (hands.get(a)?.length || 99) - (hands.get(b)?.length || 99));
    if (others[0]) helpers.addScore(others[0], 2);
    if (others[1]) helpers.addScore(others[1], 1);
    helpers.broadcast();
  }

  // Deal 7 cards each + flip starting discard card
  for (let i = 0; i < 7; i++) {
    for (const pid of order) {
      hands.get(pid).push(drawOne());
    }
  }
  let starter = drawOne();
  if (variant !== 'all-wild') {
    let guard = 0;
    while (faceOf(starter).color === 'wild' && guard++ < 25) {
      drawPile.unshift(starter);
      starter = drawOne();
    }
  }
  discardPile.push(starter);
  state.activeColor = variant === 'all-wild' ? 'wild' : faceOf(starter).color;

  function onAction(playerId, action, payload) {
    const me = helpers.getPlayers().find((p) => p.id === playerId);
    if (!me || state.phase !== 'playing') return { ok: false };

    if (action === 'call_uno') {
      const myHand = hands.get(playerId) || [];
      if (myHand.length <= 2 && !state.eliminatedIds.has(playerId)) {
        state.unoCalledIds.add(playerId);
        setEvent(`${me.name} felkiáltott: UNO!`, 'uno');
        helpers.broadcast();
        return { ok: true };
      }
      return { ok: false, error: 'UNO-t csak 1 vagy 2 lappal a kezedben kiálthatsz!' };
    }

    if (action === 'catch_uno') {
      const targetId = String(payload.targetId || '');
      if (targetId === playerId) return { ok: false };
      const tHand = hands.get(targetId);
      if (tHand && tHand.length === 1 && !state.unoCalledIds.has(targetId) && !state.eliminatedIds.has(targetId)) {
        tHand.push(drawOne(), drawOne());
        setEvent(`LEFÜLELVE! ${me.name} rajtakapta ${playerName(targetId)} játékost — +2 büntetőlap!`, 'big_draw');
        checkElimination(targetId);
        helpers.broadcast();
        return { ok: true };
      }
      return { ok: false, error: 'Most senkit sem lehet lefülelni.' };
    }

    if (action === 'force_next' && me.isHost) {
      const stuckId = currentPlayerId();
      if (!stuckId) return { ok: false };
      const hand = hands.get(stuckId);
      const count = state.pendingDraw > 0 ? state.pendingDraw : 1;
      state.pendingDraw = 0;
      state.minStackVal = 0;
      for (let i = 0; i < count; i++) hand.push(drawOne());
      state.unoCalledIds.delete(stuckId);
      const ko = checkElimination(stuckId);
      if (state.phase === 'game_over') return { ok: true };
      if (!ko) {
        setEvent(`A házigazda átugrotta ${playerName(stuckId)} körét (+${count} lap).`);
        advanceTurn(1);
      }
      helpers.broadcast();
      return { ok: true };
    }

    const curId = currentPlayerId();
    if (playerId !== curId) {
      return { ok: false, error: 'Most nem te jössz!' };
    }

    if (action === 'draw_card') {
      const hand = hands.get(playerId);
      if (state.pendingDraw > 0) {
        const count = state.pendingDraw;
        state.pendingDraw = 0;
        state.minStackVal = 0;
        for (let i = 0; i < count; i++) hand.push(drawOne());
        state.unoCalledIds.delete(playerId);
        const ko = checkElimination(playerId);
        if (state.phase === 'game_over') return { ok: true };
        if (!ko) {
          setEvent(`${me.name} felvett ${count} büntetőlapot!`, count >= 4 ? 'big_draw' : null);
          advanceTurn(1);
        }
        helpers.broadcast();
        return { ok: true };
      }

      if (variant === 'no-mercy') {
        // Compulsory draw until playable or eliminated (25 cards)
        let drawn = 0;
        while (drawn < 12) {
          const c = drawOne();
          hand.push(c);
          drawn += 1;
          state.unoCalledIds.delete(playerId);
          if (checkElimination(playerId)) {
            if (state.phase === 'game_over') return { ok: true };
            helpers.broadcast();
            return { ok: true };
          }
          if (isPlayable(c)) break;
        }
        setEvent(`${me.name} húzott ${drawn} lapot, amíg játszható nem jött.`);
        helpers.broadcast();
        return { ok: true };
      }

      // Standard single draw (Flip & All Wild)
      const c = drawOne();
      hand.push(c);
      state.unoCalledIds.delete(playerId);
      setEvent(`${me.name} húzott egy lapot.`);
      if (!isPlayable(c)) {
        advanceTurn(1);
      }
      helpers.broadcast();
      return { ok: true };
    }

    if (action === 'play_card') {
      const cardId = String(payload.cardId || '');
      const hand = hands.get(playerId);
      const idx = hand.findIndex((c) => c.id === cardId);
      if (idx < 0) return { ok: false, error: 'Ez a lap nincs a kezedben.' };

      const card = hand[idx];
      if (!isPlayable(card)) {
        return { ok: false, error: 'Ezt a lapot most nem teheted le!' };
      }

      const f = faceOf(card);
      const alive = activeOrder();
      const others = alive.filter((id) => id !== playerId);

      // Validate color choice for wilds (in no-mercy & flip)
      let chosenColor = state.activeColor;
      if (f.color === 'wild' && variant !== 'all-wild') {
        const reqColor = String(payload.chosenColor || '');
        if (!validColors().includes(reqColor)) {
          return { ok: false, error: 'Válassz színt a Joker laphoz!' };
        }
        chosenColor = reqColor;
      } else if (f.color !== 'wild') {
        chosenColor = f.color;
      }

      // Validate target player for 7-swap, wild_swap, wild_target_draw2
      const needsTarget =
        (variant === 'no-mercy' && f.kind === 'num' && f.label === '7' && others.length > 0) ||
        ((f.kind === 'wild_swap' || f.kind === 'wild_target_draw2') && others.length > 0);
      let targetId = null;
      if (needsTarget) {
        targetId = String(payload.targetPlayerId || '');
        if (!others.includes(targetId)) {
          return { ok: false, error: 'Válassz egy célpont játékost!' };
        }
      }

      // Remove played card & place on discard pile
      hand.splice(idx, 1);
      discardPile.push(card);
      if (variant !== 'all-wild') state.activeColor = chosenColor;

      // Discard All (No Mercy): drop every other card matching that color!
      let extraDropped = 0;
      if (f.kind === 'discard_all') {
        for (let i = hand.length - 1; i >= 0; i--) {
          if (faceOf(hand[i]).color === f.color) {
            discardPile.push(hand.splice(i, 1)[0]);
            extraDropped += 1;
          }
        }
      }

      // Reset UNO flag if hand > 1
      if (hand.length > 1) state.unoCalledIds.delete(playerId);

      // Immediate win check!
      if (hand.length === 0) {
        finishGame(playerId, `${me.name} lerakta az utolsó lapját és megnyerte a kört!`);
        return { ok: true };
      }

      // Apply card effects
      if (f.kind === 'flip' && variant === 'flip') {
        state.side = state.side === 'light' ? 'dark' : 'light';
        state.flipCount += 1;
        const newTopFace = faceOf(topCard());
        state.activeColor = newTopFace.color === 'wild' ? validColors()[0] : newTopFace.color;
        setEvent(`FLIP! ${me.name} átfordította az asztalt a ${state.side === 'dark' ? 'SÖTÉT' : 'VILÁGOS'} oldalra!`, 'flip');
        advanceTurn(1);
      } else if (f.kind === 'skip_all') {
        setEvent(`${me.name} kijátszotta: Mindenki kimarad! Újra ő jön!`, 'big_draw');
        // Turn stays on current player!
      } else if (f.kind === 'skip' || f.kind === 'wild_skip') {
        setEvent(`${me.name} kihagyta a következő játékost!`);
        advanceTurn(2);
      } else if (f.kind === 'wild_skip2') {
        setEvent(`${me.name} DUPLA KIMARADOT játszott ki — ketten ugranak!`, 'big_draw');
        advanceTurn(alive.length <= 2 ? 2 : 3);
      } else if (f.kind === 'reverse' || f.kind === 'wild_reverse') {
        if (alive.length === 2) {
          setEvent(`${me.name} megfordította — 2 főnél újra ő jön!`);
        } else {
          state.direction *= -1;
          setEvent(`${me.name} megfordította a játék irányát!`);
          advanceTurn(1);
        }
      } else if (f.kind === 'wild_reverse_draw4') {
        state.direction *= -1;
        state.pendingDraw += 4;
        state.minStackVal = Math.max(state.minStackVal, 4);
        setEvent(`${me.name}: Fordító +4 (${COLOR_HU[chosenColor]})! Halmozott büntetés: +${state.pendingDraw}`, 'big_draw');
        advanceTurn(1);
      } else if (variant === 'no-mercy' && f.drawVal > 0) {
        state.pendingDraw += f.drawVal;
        state.minStackVal = Math.max(state.minStackVal, f.drawVal);
        setEvent(
          `${me.name} ráemelt: +${f.drawVal}${f.color === 'wild' ? ` (${COLOR_HU[chosenColor]})` : ''}! Halmozott: +${state.pendingDraw} lap!`,
          'big_draw'
        );
        advanceTurn(1);
      } else if (f.kind === 'wild_draw_color') {
        // Flip Dark Side: next player draws until they hit chosenColor!
        advanceTurn(1);
        const victimId = currentPlayerId();
        const vHand = hands.get(victimId);
        let cnt = 0;
        while (cnt < 15) {
          const drawn = drawOne();
          vHand.push(drawn);
          cnt += 1;
          if (faceOf(drawn).color === chosenColor) break;
        }
        state.unoCalledIds.delete(victimId);
        setEvent(`${me.name}: Joker Színhúzó (${COLOR_HU[chosenColor]})! ${playerName(victimId)} ${cnt} lapot húzott!`, 'big_draw');
        advanceTurn(1);
      } else if (f.kind === 'wild_target_draw2' && targetId) {
        const tHand = hands.get(targetId);
        tHand.push(drawOne(), drawOne());
        state.unoCalledIds.delete(targetId);
        setEvent(`${me.name} Célzott +2-t adott ${playerName(targetId)} játékosnak!`, 'big_draw');
        advanceTurn(1);
      } else if ((f.kind === 'wild_swap' || (variant === 'no-mercy' && f.kind === 'num' && f.label === '7')) && targetId) {
        const otherHand = hands.get(targetId);
        hands.set(playerId, otherHand);
        hands.set(targetId, hand);
        state.unoCalledIds.delete(playerId);
        state.unoCalledIds.delete(targetId);
        setEvent(`KÉZCSERE! ${me.name} elcserélte a lapjait ${playerName(targetId)} játékossal!`, 'swap');
        advanceTurn(1);
      } else if (variant === 'no-mercy' && f.kind === 'num' && f.label === '0' && alive.length >= 2) {
        // 0-Pass: rotate all active hands in direction of play!
        const snapshot = alive.map((id) => hands.get(id));
        for (let i = 0; i < alive.length; i++) {
          const srcIdx = ((i - state.direction) % alive.length + alive.length) % alive.length;
          hands.set(alive[i], snapshot[srcIdx]);
          state.unoCalledIds.delete(alive[i]);
        }
        setEvent(`0-ÁS KÖRPASZ! Mindenki továbbadta a teljes kezét!`, 'swap');
        advanceTurn(1);
      } else if (f.drawVal > 0) {
        // Non-stacking immediate draw (Flip +1/+2/+5, All Wild +2/+4)
        advanceTurn(1);
        const victimId = currentPlayerId();
        const vHand = hands.get(victimId);
        for (let i = 0; i < f.drawVal; i++) vHand.push(drawOne());
        state.unoCalledIds.delete(victimId);
        setEvent(`${me.name}: +${f.drawVal} lap! ${playerName(victimId)} húz és kimarad!`, f.drawVal >= 4 ? 'big_draw' : null);
        advanceTurn(1);
      } else if (f.kind === 'discard_all') {
        setEvent(`${me.name} kidobta az összes ${COLOR_HU[f.color]} lapját (${extraDropped + 1} db)!`, 'discard_all');
        advanceTurn(1);
      } else if (f.color === 'wild' && variant !== 'all-wild') {
        setEvent(`${me.name} Jokerrel színt váltott: ${COLOR_HU[chosenColor]}!`);
        advanceTurn(1);
      } else {
        setEvent(`${me.name} kijátszotta: ${f.color !== 'wild' ? COLOR_HU[f.color] + ' ' : ''}${f.label}`);
        advanceTurn(1);
      }

      helpers.broadcast();
      return { ok: true };
    }

    return { ok: false };
  }

  function serializeCard(card) {
    const f = faceOf(card);
    return {
      id: card.id,
      color: f.color,
      kind: f.kind,
      label: f.label,
      drawVal: f.drawVal
    };
  }

  function buildCommonView() {
    const top = topCard();
    const seats = state.order.map((pid) => ({
      playerId: pid,
      cardCount: hands.get(pid)?.length || 0,
      eliminated: state.eliminatedIds.has(pid),
      unoCalled: state.unoCalledIds.has(pid),
      catchable: (hands.get(pid)?.length === 1) && !state.unoCalledIds.has(pid) && !state.eliminatedIds.has(pid)
    }));

    return {
      variant: state.variant,
      phase: state.phase,
      side: state.side,
      flipCount: state.flipCount,
      currentPlayerId: currentPlayerId(),
      direction: state.direction,
      activeColor: state.activeColor,
      validColors: validColors(),
      pendingDraw: state.pendingDraw,
      minStackVal: state.minStackVal,
      drawPileCount: drawPile.length,
      topCard: top ? serializeCard(top) : null,
      seats,
      winnerId: state.winnerId,
      winReason: state.winReason,
      lastEvent: state.lastEvent,
      lastEffect: state.lastEffect,
      eventSeq: state.eventSeq
    };
  }

  function getPlayerView(playerId) {
    const myHand = hands.get(playerId) || [];
    const isMyTurn = currentPlayerId() === playerId && state.phase === 'playing';
    return {
      ...buildCommonView(),
      isMyTurn,
      amEliminated: state.eliminatedIds.has(playerId),
      myUnoCalled: state.unoCalledIds.has(playerId),
      myHand: myHand.map((c) => ({
        ...serializeCard(c),
        playable: isMyTurn && isPlayable(c)
      }))
    };
  }

  function getHostView() {
    return buildCommonView();
  }

  return {
    onAction,
    getPlayerView,
    getHostView,
    cleanup() {}
  };
}

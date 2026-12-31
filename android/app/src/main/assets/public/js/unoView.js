/**
 * HÁZISZABÁLY — Animált UNO kártyaasztal mind a 3 UNO variánshoz:
 * 1. UNO: Kegyelem nélkül (no-mercy)
 * 2. UNO Flip! (flip — Világos/Sötét 3D átfordulás!)
 * 3. UNO: Csak Joker! (all-wild)
 */
import { renderStampSvg } from './stamps.js';
import { launchConfetti, screenShake, flashBanner } from './fx.js';

const COLOR_META = {
  red:    { hex: '#D9422B', name: 'Piros' },
  blue:   { hex: '#1D4ED8', name: 'Kék' },
  green:  { hex: '#1B6B46', name: 'Zöld' },
  yellow: { hex: '#D49B1A', name: 'Sárga' },
  pink:   { hex: '#DB2777', name: 'Magenta' },
  teal:   { hex: '#0D9488', name: 'Pávakék' },
  purple: { hex: '#7C3AED', name: 'Lila' },
  orange: { hex: '#EA580C', name: 'Narancs' },
  wild:   { hex: '#181614', name: 'Joker' }
};

const KIND_SUB = {
  skip: 'KIMARAD',
  reverse: 'FORDÍT',
  draw1: 'HÚZZ 1',
  draw2: 'HÚZZ 2',
  draw4: 'HÚZZ 4',
  draw5: 'HÚZZ 5',
  discard_all: 'MIND KIDOB',
  skip_all: 'MINDENKI',
  flip: 'FORDÍT!',
  wild: 'JOKER',
  wild_draw2: 'JOKER +2',
  wild_draw4: 'JOKER +4',
  wild_draw6: 'JOKER +6',
  wild_draw10: 'JOKER +10',
  wild_reverse_draw4: 'FORDÍT +4',
  wild_draw_color: 'SZÍNHÚZÓ',
  wild_skip: 'KIMARAD',
  wild_skip2: 'DUPLA',
  wild_reverse: 'FORDÍT',
  wild_target_draw2: 'CÉLZOTT',
  wild_swap: 'KÉZCSERE'
};

let lastEventSeqSeen = 0;
let pendingModal = null; // { card, needsColor, needsTarget, chosenColor }

export function isUnoGame(gameId) {
  return gameId === 'uno-no-mercy' || gameId === 'uno-flip' || gameId === 'uno-all-wild';
}

export function resetUnoUiState() {
  pendingModal = null;
  lastEventSeqSeen = 0;
}

function renderUnoCardHtml(card, opts = {}) {
  const { clickable = false, playable = false, big = false, darkSide = false, extraClass = '' } = opts;
  const cm = COLOR_META[card.color] || COLOR_META.wild;
  const sub = KIND_SUB[card.kind] || '';
  const tag = clickable ? 'button' : 'div';
  const isWild = card.color === 'wild';
  return `
    <${tag}
      ${clickable ? `type="button" data-uno-card="${card.id}"` : ''}
      class="uno-card ${big ? 'uno-card-big' : ''} ${darkSide ? 'uno-dark-card' : ''} ${isWild ? 'uno-wild-card' : ''} ${clickable ? (playable ? 'playable' : 'unplayable') : ''} ${extraClass}"
      style="--card-bg:${cm.hex}"
      ${clickable && !playable ? 'disabled' : ''}>
      <span class="uno-corner top">${card.label}</span>
      <span class="uno-oval">
        <span class="uno-center">${card.label}</span>
        ${sub ? `<span class="uno-sub">${sub}</span>` : ''}
      </span>
      <span class="uno-corner bot">${card.label}</span>
    </${tag}>
  `;
}

export function renderUnoView(appEl, s, ctx) {
  const gs = s.gameState;
  const { esc, findPlayer, renderTopbar, bindTopbar, sendAction, sound } = ctx;
  const isDark = gs.side === 'dark';

  // Trigger dramatic FX only once per new eventSeq
  if (gs.eventSeq && gs.eventSeq !== lastEventSeqSeen) {
    lastEventSeqSeen = gs.eventSeq;
    if (gs.lastEffect === 'flip') {
      flashBanner(isDark ? 'FLIP! SÖTÉT OLDAL!' : 'FLIP! VILÁGOS OLDAL!', 'dark');
      sound.reveal();
    } else if (gs.lastEffect === 'big_draw' || gs.lastEffect === 'ko') {
      screenShake();
      sound.buzz();
      if (gs.lastEffect === 'ko') flashBanner('25 LAP — KIESÉS!', 'danger');
    } else if (gs.lastEffect === 'uno') {
      launchConfetti(30);
      flashBanner('UNO!!', 'accent');
      sound.reveal();
    } else if (gs.lastEffect === 'swap') {
      flashBanner('KÉZCSERE!', 'accent');
      sound.reveal();
    } else if (gs.lastEffect === 'win') {
      launchConfetti(70);
      sound.reveal();
    }
  }

  const activeColorMeta = COLOR_META[gs.activeColor] || COLOR_META.wild;
  const curP = findPlayer(s.players, gs.currentPlayerId);
  const catchableSeats = (gs.seats || []).filter((st) => st.catchable && st.playerId !== s.me.id);
  const canShoutUno = !gs.amEliminated && gs.myHand.length <= 2 && !gs.myUnoCalled;

  // Build opponent & self seats strip
  const seatsHtml = (gs.seats || [])
    .map((st) => {
      const p = findPlayer(s.players, st.playerId);
      const isTurn = st.playerId === gs.currentPlayerId;
      const danger = gs.variant === 'no-mercy' && st.cardCount >= 18 && !st.eliminated;
      return `
        <div class="uno-seat ${isTurn ? 'active-turn' : ''} ${st.eliminated ? 'eliminated' : ''} ${danger ? 'danger-hand' : ''}">
          <div class="row" style="gap:5px">
            ${renderStampSvg(p.stamp, 'sm')}
            <span class="uno-seat-name">${esc(p.name)}</span>
          </div>
          <div class="row" style="gap:4px">
            ${st.eliminated ? '<span class="pill" style="background:var(--vermilion);color:#FFF">KIESETT</span>' : `<span class="uno-count">${st.cardCount} lap</span>`}
            ${st.unoCalled && st.cardCount === 1 ? '<span class="pill accent">UNO!</span>' : ''}
          </div>
        </div>
      `;
    })
    .join('');

  // Modal HTML (Color picker or Target Player picker)
  let modalHtml = '';
  if (pendingModal) {
    if (pendingModal.needsColor && !pendingModal.chosenColor) {
      modalHtml = `
        <div class="modal-backdrop" id="uno-modal-bg">
          <div class="modal-sheet card">
            <div class="kicker">JOKER SZÍNVÁLASZTÁS</div>
            <h2>Melyik szín jöjjön?</h2>
            <div class="uno-color-grid">
              ${(gs.validColors || [])
                .map((c) => {
                  const cm = COLOR_META[c];
                  return `<button type="button" class="uno-color-tile" data-pick-uno-color="${c}" style="background:${cm.hex}">${cm.name}</button>`;
                })
                .join('')}
            </div>
            <button type="button" class="btn btn-paper" id="uno-modal-cancel">Mégse</button>
          </div>
        </div>
      `;
    } else if (pendingModal.needsTarget) {
      const targets = (gs.seats || []).filter((st) => !st.eliminated && st.playerId !== s.me.id);
      const isSwap = pendingModal.card.kind === 'wild_swap' || pendingModal.card.label === '7';
      modalHtml = `
        <div class="modal-backdrop" id="uno-modal-bg">
          <div class="modal-sheet card">
            <div class="kicker">${isSwap ? 'KÉZCSERE CÉLPONT' : 'CÉLZOTT +2 LAP'}</div>
            <h2>${isSwap ? 'Kivel cseréled el a teljes kezedet?' : 'Kinek adsz 2 büntetőlapot?'}</h2>
            <div class="stack-sm">
              ${targets
                .map((st) => {
                  const p = findPlayer(s.players, st.playerId);
                  return `
                    <button type="button" class="vote-btn" data-pick-uno-target="${esc(p.id)}">
                      <span class="row">${renderStampSvg(p.stamp, 'sm')}<span>${esc(p.name)}</span></span>
                      <span class="pill">${st.cardCount} lap</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
            <button type="button" class="btn btn-paper" id="uno-modal-cancel">Mégse</button>
          </div>
        </div>
      `;
    }
  }

  const drawBtnLabel =
    gs.pendingDraw > 0
      ? `FELVÉTEL (+${gs.pendingDraw} lap)`
      : gs.variant === 'no-mercy'
      ? 'HÚZÁS (amíg jó nem jön)'
      : 'HÚZÁS (+1 lap)';

  appEl.innerHTML = `
    ${renderTopbar()}

    <div class="uno-arena ${isDark ? 'uno-dark-theme' : ''} ${gs.lastEffect === 'flip' ? 'uno-flip-anim' : ''}">
      <div class="uno-seats-strip">${seatsHtml}</div>

      <div class="uno-event-bar">
        <span>${esc(gs.lastEvent)}</span>
      </div>

      ${
        catchableSeats.length > 0
          ? `
        <div class="stack-sm">
          ${catchableSeats
            .map((st) => {
              const p = findPlayer(s.players, st.playerId);
              return `<button type="button" class="btn btn-primary uno-catch-btn" data-catch-uno="${esc(p.id)}">LEFÜLELÉS! ${esc(p.name)} elfelejtette az UNO-t! (+2 lap)</button>`;
            })
            .join('')}
        </div>
      `
          : ''
      }

      <div class="uno-table-center">
        <button type="button" class="uno-draw-deck ${gs.isMyTurn ? 'ready' : ''} ${gs.pendingDraw > 0 ? 'urgent-draw' : ''}"
          id="uno-draw-btn" ${gs.isMyTurn ? '' : 'disabled'}>
          <span class="uno-deck-top">${gs.pendingDraw > 0 ? `+${gs.pendingDraw}` : 'UNO'}</span>
          <span class="uno-deck-sub">${gs.drawPileCount} lap</span>
        </button>

        <div class="uno-discard-wrap">
          ${gs.topCard ? renderUnoCardHtml(gs.topCard, { big: true, darkSide: isDark, extraClass: 'uno-card-slam' }) : ''}
        </div>
      </div>

      <div class="row-between uno-status-row">
        <div class="row" style="gap:6px">
          <span class="uno-color-dot" style="background:${activeColorMeta.hex}"></span>
          <strong>${gs.variant === 'all-wild' ? 'Minden lap Joker' : activeColorMeta.name}</strong>
          ${gs.variant === 'flip' ? `<span class="pill ${isDark ? 'ink' : ''}">${isDark ? 'SÖTÉT OLDAL' : 'VILÁGOS OLDAL'}</span>` : ''}
        </div>
        <span class="pill">${gs.direction === 1 ? '↻ Óramutató' : '↺ Visszafelé'}</span>
      </div>

      ${
        gs.amEliminated
          ? `<div class="card ink-invert" style="text-align:center"><h3>Kiestél a körből (25 lap)!</h3><p class="muted">Nézd végig, ki marad talpon utolsóként!</p></div>`
          : `
        <div class="uno-turn-banner ${gs.isMyTurn ? 'my-turn' : ''}">
          <strong>${gs.isMyTurn ? (gs.pendingDraw > 0 ? `TE JÖSSZ! Rakj rá +${gs.minStackVal} vagy nagyobb lapot, vagy húzz ${gs.pendingDraw} lapot!` : 'TE JÖSSZ! Bökj egy kiemelt lapra vagy húzz!') : `Most ${esc(curP.name)} következik…`}</strong>
          ${!gs.isMyTurn && s.me.isHost ? `<div style="margin-top:6px"><button type="button" class="icon-btn" id="uno-force-skip">Kör átugrása (házigazda)</button></div>` : ''}
        </div>

        <div class="row-between" style="gap:8px">
          <button type="button" class="btn ${gs.pendingDraw > 0 ? 'btn-primary' : 'btn-paper'} btn-sm" style="flex:1" id="uno-draw-btn-2" ${gs.isMyTurn ? '' : 'disabled'}>
            ${drawBtnLabel}
          </button>
          <button type="button" class="btn ${canShoutUno ? 'btn-primary uno-shout-pulse' : 'btn-paper'} btn-sm" id="uno-shout-btn" ${canShoutUno ? '' : 'disabled'}>
            ${gs.myUnoCalled ? 'UNO! ✓' : 'UNO!'}
          </button>
        </div>

        <div class="uno-hand-label row-between">
          <span class="kicker">A KEZED (${gs.myHand.length} lap${gs.variant === 'no-mercy' ? ' / 25 max' : ''})</span>
          ${gs.variant === 'no-mercy' && gs.myHand.length >= 18 ? `<span class="pill" style="background:var(--vermilion);color:#FFF">VESZÉLY!</span>` : ''}
        </div>
        <div class="uno-hand-tray">
          ${gs.myHand.map((c) => renderUnoCardHtml(c, { clickable: true, playable: c.playable, darkSide: isDark })).join('')}
        </div>
      `
      }
    </div>

    ${modalHtml}
  `;

  bindTopbar();

  const doDraw = () => {
    sound.click();
    pendingModal = null;
    sendAction('draw_card');
  };
  appEl.querySelector('#uno-draw-btn')?.addEventListener('click', doDraw);
  appEl.querySelector('#uno-draw-btn-2')?.addEventListener('click', doDraw);

  appEl.querySelector('#uno-shout-btn')?.addEventListener('click', () => {
    sound.reveal();
    sendAction('call_uno');
  });

  appEl.querySelector('#uno-force-skip')?.addEventListener('click', () => {
    sound.click();
    sendAction('force_next');
  });

  appEl.querySelectorAll('[data-catch-uno]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.buzz();
      sendAction('catch_uno', { targetId: btn.dataset.catchUno });
    });
  });

  appEl.querySelectorAll('[data-uno-card]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = gs.myHand.find((c) => c.id === btn.dataset.unoCard);
      if (!card || !card.playable) return;
      sound.click();

      const aliveOthers = (gs.seats || []).filter((st) => !st.eliminated && st.playerId !== s.me.id);
      const needsColor = card.color === 'wild' && gs.variant !== 'all-wild';
      const needsTarget =
        aliveOthers.length > 0 &&
        ((gs.variant === 'no-mercy' && card.kind === 'num' && card.label === '7') ||
          card.kind === 'wild_swap' ||
          card.kind === 'wild_target_draw2');

      if (needsColor || needsTarget) {
        pendingModal = { card, needsColor, needsTarget, chosenColor: null };
        renderUnoView(appEl, s, ctx);
        return;
      }

      sendAction('play_card', { cardId: card.id });
    });
  });

  appEl.querySelectorAll('[data-pick-uno-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.confirm();
      if (!pendingModal) return;
      pendingModal.chosenColor = btn.dataset.pickUnoColor;
      if (pendingModal.needsTarget) {
        renderUnoView(appEl, s, ctx);
      } else {
        const { card, chosenColor } = pendingModal;
        pendingModal = null;
        sendAction('play_card', { cardId: card.id, chosenColor });
      }
    });
  });

  appEl.querySelectorAll('[data-pick-uno-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.confirm();
      if (!pendingModal) return;
      const { card, chosenColor } = pendingModal;
      const targetPlayerId = btn.dataset.pickUnoTarget;
      pendingModal = null;
      sendAction('play_card', { cardId: card.id, chosenColor, targetPlayerId });
    });
  });

  appEl.querySelector('#uno-modal-cancel')?.addEventListener('click', () => {
    sound.click();
    pendingModal = null;
    renderUnoView(appEl, s, ctx);
  });
}

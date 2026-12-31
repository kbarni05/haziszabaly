/**
 * HÁZISZABÁLY — A 7 új buli/feles társasjáték telefonos nézetei.
 * (Törött telefon, Ki a legvalószínűbb?, Kamuszótár, Imposztor, Homlokra!, Kalapjáték, Csattanó)
 */
import { renderStampSvg } from './stamps.js';
import { mountDrawingCanvas } from './canvas.js';

export function shotBanner(shotsMode, title, text) {
  if (!shotsMode) return '';
  return `
    <div class="shot-callout">
      <div class="kicker" style="color:var(--vermilion)">FELES / KORTY SZABÁLY · ${title}</div>
      <div class="shot-text">${text}</div>
    </div>
  `;
}

export function computeExtraViewKey(s) {
  const gs = s.gameState;
  if (s.gameId === 'broken-phone') {
    return `bp:${gs.phase}:${gs.stepIndex}:${gs.hasSubmitted ? 1 : 0}:${gs.galleryIndex}`;
  }
  if (s.gameId === 'most-likely') {
    return `ml:${gs.round}:${gs.phase}`;
  }
  if (s.gameId === 'drinktionary') {
    return `dr:${gs.round}:${gs.phase}:${gs.myFake ? 1 : 0}`;
  }
  if (s.gameId === 'impostor') {
    const turnKey = gs.phase === 'clues' ? (gs.currentTurnPlayerId === s.me.id ? 'myturn' : 'wait') : '';
    return `imp:${gs.round}:${gs.phase}:${turnKey}`;
  }
  if (s.gameId === 'heads-up') {
    return `hu:${gs.phase}:${gs.turnIndex}:${gs.isMyTurn ? 1 : 0}`;
  }
  if (s.gameId === 'fishbowl') {
    return `fb:${gs.phase}:${gs.roundNum}:${gs.activePlayerId || ''}:${gs.hasSubmittedSlips ? 1 : 0}`;
  }
  if (s.gameId === 'quiplash') {
    const doneCnt = (gs.myPrompts || []).filter((p) => p.myAnswer != null).length;
    return `qp:${gs.phase}:${gs.battleIndex}:${doneCnt}`;
  }
  return null;
}

export function patchExtraView(appEl, s, ctx) {
  const gs = s.gameState;
  const { esc, findPlayer } = ctx;

  if (s.gameId === 'broken-phone') {
    const el = appEl.querySelector('[data-bp-sub]');
    if (el) el.textContent = `${gs.submittedCount} / ${gs.expectedCount} kész`;
    if (gs.phase === 'gallery') {
      appEl.querySelectorAll('[data-breaker-btn]').forEach((btn) => {
        const aid = btn.dataset.breakerBtn;
        const cnt = (gs.breakerCounts && gs.breakerCounts[aid]) || 0;
        btn.classList.toggle('picked', gs.myBreakerVote === aid);
        const badge = btn.querySelector('[data-bcnt]');
        if (badge) badge.textContent = cnt > 0 ? `${cnt} szavazat` : 'Ő törte el!';
      });
    }
    return true;
  }

  if (s.gameId === 'most-likely') {
    const el = appEl.querySelector('[data-ml-votes]');
    if (el) el.textContent = `${gs.voteCount} / ${gs.expectedCount} szavazat`;
    appEl.querySelectorAll('[data-ml-target]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.mlTarget === gs.myVote);
    });
    return true;
  }

  if (s.gameId === 'drinktionary') {
    const fEl = appEl.querySelector('[data-dr-fakes]');
    if (fEl) fEl.textContent = `${gs.fakeCount} / ${gs.expectedCount} kamu jelentés`;
    const vEl = appEl.querySelector('[data-dr-votes]');
    if (vEl) vEl.textContent = `${gs.voteCount} / ${gs.expectedCount} szavazat`;
    appEl.querySelectorAll('[data-dr-opt]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.drOpt === gs.myVote);
    });
    return true;
  }

  if (s.gameId === 'impostor') {
    const clEl = appEl.querySelector('[data-imp-clues]');
    if (clEl) {
      clEl.innerHTML = ctx.renderClueFeed(gs.clues, s.players);
    }
    const turnEl = appEl.querySelector('[data-imp-turn]');
    if (turnEl && gs.currentTurnPlayerId) {
      turnEl.textContent = `Most ${findPlayer(s.players, gs.currentTurnPlayerId).name} ad nyomot…`;
    }
    const vEl = appEl.querySelector('[data-imp-votes]');
    if (vEl) vEl.textContent = `${gs.voteCount} / ${gs.expectedCount} szavazat`;
    appEl.querySelectorAll('[data-imp-target]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.impTarget === gs.myVote);
    });
    return true;
  }

  if (s.gameId === 'heads-up') {
    const cardEl = appEl.querySelector('[data-hu-card]');
    if (cardEl && gs.currentCard) cardEl.textContent = gs.currentCard;
    const scoreEl = appEl.querySelector('[data-hu-live]');
    if (scoreEl) scoreEl.textContent = `Talált: ${gs.liveCorrect} · Passz: ${gs.liveSkipped}`;
    appEl.querySelectorAll('[data-hu-deck]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.huDeck === gs.selectedDeckId);
    });
    return true;
  }

  if (s.gameId === 'fishbowl') {
    const slipEl = appEl.querySelector('[data-fb-slip]');
    if (slipEl && gs.currentSlip) slipEl.textContent = gs.currentSlip;
    const remEl = appEl.querySelector('[data-fb-rem]');
    if (remEl) remEl.textContent = `Kalapban: ${gs.bowlRemaining} cetli`;
    const subEl = appEl.querySelector('[data-fb-sub]');
    if (subEl) subEl.textContent = `${gs.slipsSubmittedCount} / ${gs.expectedCount} fő bedobta`;
    const tsEl = appEl.querySelector('[data-fb-scores]');
    if (tsEl) tsEl.innerHTML = `<span class="pill" style="border-color:var(--vermilion);color:var(--vermilion)">Cinóber: ${gs.teamScores.red}</span> <span class="pill" style="border-color:var(--cobalt);color:var(--cobalt)">Kobalt: ${gs.teamScores.blue}</span>`;
    const gotEl = appEl.querySelector('[data-fb-got]');
    if (gotEl) gotEl.textContent = `${gs.turnGotCount} találat ebben a körben`;
    return true;
  }

  if (s.gameId === 'quiplash') {
    const wEl = appEl.querySelector('[data-qp-writers]');
    if (wEl) wEl.textContent = `${gs.doneWritersCount} / ${gs.expectedWriters} játékos kész`;
    const vEl = appEl.querySelector('[data-qp-votes]');
    if (vEl) vEl.textContent = `${gs.voteCount} / ${gs.expectedVoters} szavazat`;
    appEl.querySelectorAll('[data-qp-side]').forEach((btn) => {
      btn.classList.toggle('picked', btn.dataset.qpSide === gs.myVote);
    });
    return true;
  }

  return false;
}

export function renderExtraGame(appEl, s, ui, ctx) {
  const gs = s.gameState;
  const { esc, findPlayer, renderTopbar, bindTopbar, renderTimerStrip, sendAction, sound, renderClueFeed } = ctx;

  /* ========================================================================
     5. TÖRÖTT TELEFON (Telestrations / Gartic Phone)
     ======================================================================== */
  if (s.gameId === 'broken-phone') {
    let body = '';
    if (gs.phase === 'step') {
      const mode = gs.stepMode;
      const totalMs = mode === 'draw' ? 60000 : 40000;
      if (gs.hasSubmitted) {
        body = `
          <div class="card accent-top" style="text-align:center">
            <div class="kicker">LÉPÉS ${gs.stepIndex + 1} / ${gs.totalSteps} · BEADVA</div>
            <h2>Továbbadtad a füzetet!</h2>
            <p class="muted">Várjuk, hogy mindenki elkészüljön a saját oldalával.</p>
            ${renderTimerStrip(gs.deadline, totalMs)}
            <div class="pill" style="align-self:center" data-bp-sub>${gs.submittedCount} / ${gs.expectedCount} kész</div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" style="align-self:center" data-force-next>Tovább ugrás</button>` : ''}
          </div>
        `;
      } else if (mode === 'write') {
        body = `
          <div class="card accent-top">
            <div class="row-between">
              <span class="kicker">1. LÉPÉS · INDÍTÓ MONDAT</span>
              <span class="pill" data-bp-sub>${gs.submittedCount} / ${gs.expectedCount}</span>
            </div>
            <h2>Írj egy elborult rajzolható mondatot!</h2>
            <p class="muted">A következő játékosnak ezt kell majd megrajzolnia a telefonján.</p>
            ${renderTimerStrip(gs.deadline, totalMs)}
            <form id="bp-text-form" class="stack">
              <input id="bp-text-input" class="input" type="text" maxlength="80" autocomplete="off"
                placeholder="Pl. Egy részeg galamb eltéved a metróban…" required>
              <div class="btn-row">
                <button type="button" class="btn btn-paper" id="bp-idea-btn">Kérek ötletet</button>
                <button type="submit" class="btn btn-primary">Mehet!</button>
              </div>
            </form>
          </div>
        `;
      } else if (mode === 'draw') {
        body = `
          <div class="card accent-top">
            <div class="row-between">
              <span class="kicker">LÉPÉS ${gs.stepIndex + 1} / ${gs.totalSteps} · RAJZD LE!</span>
              <span class="pill" data-bp-sub>${gs.submittedCount} / ${gs.expectedCount}</span>
            </div>
            <div class="clue-banner">
              <div class="kicker">EZT KELL MEGRAJZOLNOD</div>
              <div class="clue-big">„${esc(gs.prevEntry?.content || 'Valami megmagyarázhatatlan')}”</div>
            </div>
            ${renderTimerStrip(gs.deadline, totalMs)}
            <div id="bp-canvas-mount" class="stack"></div>
            <button type="button" class="btn btn-primary" id="bp-submit-draw">Kész a rajz!</button>
          </div>
        `;
      } else {
        body = `
          <div class="card accent-top">
            <div class="row-between">
              <span class="kicker">LÉPÉS ${gs.stepIndex + 1} / ${gs.totalSteps} · MI VAN A KÉPEN?</span>
              <span class="pill" data-bp-sub>${gs.submittedCount} / ${gs.expectedCount}</span>
            </div>
            ${renderTimerStrip(gs.deadline, totalMs)}
            ${
              gs.prevEntry?.content
                ? `<img class="artwork-img" src="${gs.prevEntry.content}" alt="Előző rajz">`
                : `<div class="artwork-img" style="display:flex;align-items:center;justify-content:center;color:var(--ink-faint)">(Üres rajz!)</div>`
            }
            <form id="bp-text-form" class="stack">
              <label class="field-label" for="bp-text-input">Tippeld meg, mi lehetett az eredeti mondat:</label>
              <input id="bp-text-input" class="input" type="text" maxlength="80" autocomplete="off"
                placeholder="Írd le, mit látsz ezen a mesterművön…" required>
              <button type="submit" class="btn btn-primary">Tipp továbbadása</button>
            </form>
          </div>
        `;
      }
    } else if (gs.phase === 'gallery') {
      const chain = gs.currentChain;
      const owner = chain ? findPlayer(s.players, chain.ownerId) : null;
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">LÁNC-MOZI ${gs.galleryIndex + 1} / ${gs.totalChains}</span>
            <span class="pill accent">${owner ? esc(owner.name) + ' füzete' : ''}</span>
          </div>
          ${shotBanner(s.shotsMode, 'LÁNCBONTÓ FELES', 'Szavazzatok alább, ki törte el legdurvábban ezt a láncot — a „nyertes” iszik egy felest!')}
          <div class="stack">
            ${(chain?.entries || [])
              .map((e, i) => {
                const author = findPlayer(s.players, e.authorId);
                const cnt = (gs.breakerCounts && gs.breakerCounts[e.authorId]) || 0;
                return `
                  <div class="chain-link">
                    <div class="row-between">
                      <div class="row" style="gap:6px">
                        ${renderStampSvg(author.stamp, 'sm')}
                        <strong>${esc(author.name)}</strong>
                        <span class="faint">(${i === 0 ? 'Indító mondat' : e.type === 'draw' ? 'Rajz' : 'Tipp'})</span>
                      </div>
                      ${
                        i > 0
                          ? `<button type="button" class="icon-btn ${gs.myBreakerVote === e.authorId ? 'picked-pill' : ''}" data-breaker-btn="${esc(e.authorId)}"><span data-bcnt>${cnt > 0 ? `${cnt} szavazat` : 'Ő törte el!'}</span></button>`
                          : ''
                      }
                    </div>
                    ${
                      e.type === 'draw'
                        ? e.content
                          ? `<img class="artwork-img" src="${e.content}" alt="Lánc rajz">`
                          : `<div class="faint">(Nem érkezett rajz)</div>`
                        : `<div class="chain-quote">„${esc(e.content)}”</div>`
                    }
                  </div>
                `;
              })
              .join('')}
          </div>
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" data-bp-next>${gs.galleryIndex + 1 >= gs.totalChains ? 'Végeredmény' : 'Következő füzet'}</button>`
              : '<div class="faint" style="text-align:center">A házigazda lapoz a következő füzetre…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();

    appEl.querySelector('#bp-idea-btn')?.addEventListener('click', () => {
      sound.click();
      const inp = appEl.querySelector('#bp-text-input');
      if (inp) inp.value = gs.randomIdea || 'Egy részeg galamb eltéved a metróban';
    });
    appEl.querySelector('#bp-text-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = appEl.querySelector('#bp-text-input').value.trim();
      if (!text) return;
      sound.confirm();
      sendAction('submit_step', { text });
    });
    const mount = appEl.querySelector('#bp-canvas-mount');
    if (mount) {
      ui.canvasApi = mountDrawingCanvas(mount);
      appEl.querySelector('#bp-submit-draw')?.addEventListener('click', () => {
        sound.confirm();
        ui.canvasAutoSubmitted = true;
        sendAction('submit_step', { imageData: ui.canvasApi.exportDataUrl() });
      });
    }
    appEl.querySelectorAll('[data-breaker-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('vote_breaker', { authorId: btn.dataset.breakerBtn });
      });
    });
    appEl.querySelector('[data-bp-next]')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_chain');
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    return true;
  }

  /* ========================================================================
     6. KI A LEGVALÓSZÍNŰBB? (Most Likely To / Blind Vote)
     ======================================================================== */
  if (s.gameId === 'most-likely') {
    let body = '';
    if (gs.phase === 'vote') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · VAK SZAVAZÁS</span>
            <span class="pill" data-ml-votes>${gs.voteCount} / ${gs.expectedCount} szavazat</span>
          </div>
          <h2>${esc(gs.prompt)}</h2>
          ${renderTimerStrip(gs.deadline, 35000)}
          <div class="stack-sm">
            ${s.players
              .map(
                (p) => `
              <button type="button" class="vote-btn ${gs.myVote === p.id ? 'picked' : ''}" data-ml-target="${esc(p.id)}">
                <span class="row">${renderStampSvg(p.stamp, 'sm')}<span>${esc(p.name)}</span></span>
                <span class="mono" style="font-size:0.8rem">${gs.myVote === p.id ? 'KIVÁLASZTVA' : 'RÁ SZAVAZOK'}</span>
              </button>
            `
              )
              .join('')}
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Lapok felfordítása</button>` : ''}
        </div>
      `;
    } else if (gs.phase === 'reveal') {
      const sum = gs.summary;
      const leaderNames = (sum.leaders || []).map((id) => findPlayer(s.players, id).name).join(' és ');
      const drinkerNames = (sum.drinkers || []).map((id) => findPlayer(s.players, id).name).join(', ');
      const shotText = sum.maxVotes === 0
        ? 'Senki sem szavazott — mindenki megúszta!'
        : sum.isTie
        ? `DÖNTETLEN (${leaderNames})! Mindenki iszik egy felest, aki rájuk szavazott: ${drinkerNames}!`
        : `${leaderNames} nyerte a kör szavazását — igyon egy felest!`;

      body = `
        <div class="card accent-top">
          <div class="kicker">EREDMÉNY · ${esc(gs.prompt)}</div>
          <h2>${sum.maxVotes > 0 ? (sum.isTie ? `Holtverseny: ${esc(leaderNames)}!` : `${esc(leaderNames)} a legvalószínűbb!`) : 'Nem érkezett szavazat'}</h2>
          ${shotBanner(s.shotsMode, sum.isTie ? 'DÖNTETLEN!' : 'FELES!', esc(shotText))}
          <div class="stack-sm">
            ${(sum.breakdown || [])
              .map((row) => {
                const p = findPlayer(s.players, row.playerId);
                const vNames = row.voters.map((vid) => findPlayer(s.players, vid).name).join(', ');
                return `
                  <div class="player-row">
                    <div class="row">
                      ${renderStampSvg(p.stamp, 'sm')}
                      <div>
                        <strong>${esc(p.name)}</strong>
                        <div class="faint">Rá szavazott: ${esc(vNames)}</div>
                      </div>
                    </div>
                    <span class="score-tag">${row.count} sz.</span>
                  </div>
                `;
              })
              .join('')}
          </div>
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő kérdés'}</button>`
              : '<div class="faint" style="text-align:center">A házigazda indítja a következő kérdést…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelectorAll('[data-ml-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('vote', { targetId: btn.dataset.mlTarget });
      });
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_round');
    });
    return true;
  }

  /* ========================================================================
     7. KAMUSZÓTÁR (Drinktionary / Balderdash Lite)
     ======================================================================== */
  if (s.gameId === 'drinktionary') {
    let body = '';
    if (gs.phase === 'write') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · KAMU DEFINÍCIÓ</span>
            <span class="pill" data-dr-fakes>${gs.fakeCount} / ${gs.expectedCount} kész</span>
          </div>
          <div class="clue-banner">
            <div class="kicker">VALÓDI RITKA MAGYAR SZÓ</div>
            <div class="clue-big">${esc(gs.word)}</div>
          </div>
          ${renderTimerStrip(gs.deadline, 55000)}
          ${
            gs.myFake
              ? `
            <div class="card soft-accent" style="box-shadow:none">
              <div class="kicker">A TE KAMU JELENTÉSED</div>
              <strong>„${esc(gs.myFake)}”</strong>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Szavazás indítása</button>` : ''}
          `
              : `
            <form id="dr-fake-form" class="stack">
              <label class="field-label" for="dr-fake-input">Írj egy meggyőző, szótárszerű kamu jelentést:</label>
              <input id="dr-fake-input" class="input" type="text" maxlength="120" autocomplete="off"
                placeholder="Pl. Régi falusi eszköz, amivel a…" required>
              <button type="submit" class="btn btn-primary">Kamu jelentés beküldése</button>
            </form>
          `
          }
        </div>
      `;
    } else if (gs.phase === 'vote') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">MELYIK AZ IGAZI JELENTÉS? · ${esc(gs.word)}</span>
            <span class="pill" data-dr-votes>${gs.voteCount} / ${gs.expectedCount}</span>
          </div>
          ${renderTimerStrip(gs.deadline, 40000)}
          <div class="stack-sm">
            ${(gs.publicOptions || [])
              .map((o) => {
                const mine = o.id === gs.myOwnOptionId;
                return `
                  <button type="button" class="plaque-btn ${gs.myVote === o.id ? 'picked' : ''}" data-dr-opt="${esc(o.id)}" ${mine ? 'disabled' : ''}>
                    <span>${esc(o.text)}</span>
                    ${mine ? '<span class="faint" style="font-family:var(--font-mono);font-size:0.72rem">A TE KAMUD</span>' : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Eredmény mutatása</button>` : ''}
        </div>
      `;
    } else if (gs.phase === 'reveal') {
      const sum = gs.summary;
      const wrongNames = (sum.wrongVoters || []).map((id) => findPlayer(s.players, id).name);
      const handoutParts = Object.entries(sum.shotsHandedOut || {}).map(
        ([pid, cnt]) => `${findPlayer(s.players, pid).name} kioszt ${cnt} felest`
      );
      const shotLine = [
        wrongNames.length ? `Rosszul tippelt (iszik 1 felest): ${wrongNames.join(', ')}.` : 'Mindenki eltalálta az igazit!',
        handoutParts.length ? `Átverés bónusz: ${handoutParts.join(' · ')}.` : ''
      ]
        .filter(Boolean)
        .join(' ');

      body = `
        <div class="card accent-top">
          <div class="kicker">IGAZI SZÓTÁRI JELENTÉS · ${esc(sum.word)}</div>
          <h2>${esc(sum.realDef)}</h2>
          ${shotBanner(s.shotsMode, 'KAMUSZÓTÁR', esc(shotLine))}
          <div class="stack-sm">
            ${sum.options
              .map((o) => {
                const author = o.authorId ? findPlayer(s.players, o.authorId) : null;
                const vNames = o.voters.map((vid) => findPlayer(s.players, vid).name);
                return `
                  <div class="plaque-btn ${o.isReal ? 'real-reveal' : ''}" style="cursor:default">
                    <div class="row-between">
                      <span class="pill ${o.isReal ? 'accent' : ''}">${o.isReal ? 'IGAZI JELENTÉS' : author ? `Kamu: ${esc(author.name)}` : 'Kamu'}</span>
                      ${vNames.length ? `<span class="mono" style="font-size:0.78rem">${vNames.length} sz.</span>` : ''}
                    </div>
                    <div style="margin-top:4px">${esc(o.text)}</div>
                    ${vNames.length ? `<div class="faint" style="font-family:var(--font-sans)">Bedőlt / tippelt: ${esc(vNames.join(', '))}</div>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő szó'}</button>`
              : '<div class="faint" style="text-align:center">Várakozás a házigazdára…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelector('#dr-fake-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = appEl.querySelector('#dr-fake-input').value.trim();
      if (!text) return;
      sound.confirm();
      sendAction('submit_fake', { text });
    });
    appEl.querySelectorAll('[data-dr-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('vote_def', { optionId: btn.dataset.drOpt });
      });
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_round');
    });
    return true;
  }

  /* ========================================================================
     8. IMPOSZTOR (Undercover Word Pair)
     ======================================================================== */
  if (s.gameId === 'impostor') {
    let body = '';
    if (gs.phase === 'clues') {
      const isMyTurn = gs.currentTurnPlayerId === s.me.id;
      const curP = findPlayer(s.players, gs.currentTurnPlayerId);
      body = `
        <div class="card ink-invert">
          <div class="kicker">KÖR ${gs.round} / ${gs.totalRounds} · A TE TITKOS SZAVAD</div>
          <h1 style="font-size:2.2rem">${esc(gs.myWord)}</h1>
          <p class="muted">Nem tudhatod biztosan, te vagy-e az Imposztor — figyeld a többiek egyszavas nyomait!</p>
        </div>

        <div class="card accent-top">
          ${renderTimerStrip(gs.deadline, 35000)}
          ${
            isMyTurn
              ? `
            <form id="imp-clue-form" class="stack">
              <label class="field-label" for="imp-clue-input">Te jössz! Adj egy 1-szavas nyomot:</label>
              <input id="imp-clue-input" class="input" type="text" maxlength="30" autocomplete="off"
                placeholder="Egyetlen szó a szavadról…" required>
              <button type="submit" class="btn btn-primary">Nyom beküldése</button>
            </form>
          `
              : `
            <div class="row">
              ${renderStampSvg(curP.stamp)}
              <strong data-imp-turn>Most ${esc(curP.name)} ad nyomot…</strong>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Tovább ugrás</button>` : ''}
          `
          }
        </div>

        <div class="card">
          <div class="kicker">EDDIGI NYOMOK</div>
          <div class="clue-feed" data-imp-clues>${renderClueFeed(gs.clues, s.players)}</div>
        </div>
      `;
    } else if (gs.phase === 'vote') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">KISZAVAZÁS · KI AZ IMPOSZTOR?</span>
            <span class="pill" data-imp-votes>${gs.voteCount} / ${gs.expectedCount}</span>
          </div>
          <p class="muted">A te szavad: <strong>${esc(gs.myWord)}</strong>. Beszéljétek meg, ki lógott ki a sorból!</p>
          ${renderTimerStrip(gs.deadline, 65000)}
          <div class="stack-sm">
            ${s.players
              .filter((p) => p.id !== s.me.id)
              .map(
                (p) => `
              <button type="button" class="vote-btn ${gs.myVote === p.id ? 'picked' : ''}" data-imp-target="${esc(p.id)}">
                <span class="row">${renderStampSvg(p.stamp, 'sm')}<span>${esc(p.name)}</span></span>
                <span class="mono" style="font-size:0.8rem">${gs.myVote === p.id ? 'KIVÁLASZTVA' : 'KISZAVAZOM'}</span>
              </button>
            `
              )
              .join('')}
          </div>
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Szavazás lezárása</button>` : ''}
        </div>
        <div class="card">
          <div class="kicker">ELHANGZOTT NYOMOK</div>
          <div class="clue-feed">${renderClueFeed(gs.clues, s.players)}</div>
        </div>
      `;
    } else if (gs.phase === 'round_result') {
      const sum = gs.summary;
      const imp = findPlayer(s.players, sum.impostorId);
      const elim = sum.eliminatedId ? findPlayer(s.players, sum.eliminatedId) : null;
      const shotMsg = sum.sniped
        ? `Lekapcsoltátok az Imposztort! ${imp.name} iszik egy felest!`
        : `${elim ? `${elim.name} ártatlan volt!` : 'Döntetlen lett!'} ${imp.name} megúszta — MINDENKI MÁS iszik egy felest!`;

      body = `
        <div class="card accent-top">
          <div class="kicker">IMPOSZTOR LELEPLEZÉS</div>
          <h2>${sum.sniped ? `${esc(imp.name)} lebukott!` : `${esc(imp.name)} átvert mindenkit!`}</h2>
          <div class="btn-row">
            <div class="pole-box"><div class="faint">Civilek szava</div><strong>${esc(sum.civilWord)}</strong></div>
            <div class="pole-box"><div class="faint">Imposztor szava</div><strong style="color:var(--vermilion)">${esc(sum.impostorWord)}</strong></div>
          </div>
          ${shotBanner(s.shotsMode, sum.sniped ? 'ELKAPVA!' : 'ÁRTATLAN ESSE KI!', esc(shotMsg))}
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" data-next-round>${gs.round >= gs.totalRounds ? 'Végeredmény' : 'Következő kör'}</button>`
              : '<div class="faint" style="text-align:center">Várakozás a házigazdára…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelector('#imp-clue-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const text = appEl.querySelector('#imp-clue-input').value.trim();
      if (!text) return;
      sound.confirm();
      sendAction('submit_clue', { text });
    });
    appEl.querySelectorAll('[data-imp-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('vote', { targetId: btn.dataset.impTarget });
      });
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    appEl.querySelector('[data-next-round]')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_round');
    });
    return true;
  }

  /* ========================================================================
     9. HOMLOKRA! (Heads Up! / Charades 60s)
     ======================================================================== */
  if (s.gameId === 'heads-up') {
    const activeP = findPlayer(s.players, gs.activePlayerId);
    let body = '';

    if (gs.phase === 'pick_deck') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">MENET ${gs.turnIndex + 1} / ${gs.totalTurns}</span>
            <span class="pill accent">${esc(activeP.name)} jön!</span>
          </div>
          <h2>${gs.isMyTurn ? 'Válassz paklit és emeld a homlokodhoz a telefont!' : `${esc(activeP.name)} hamarosan a homlokához emeli a telefonját!`}</h2>
          <div class="stack-sm">
            ${(gs.decks || [])
              .map(
                (d) => `
              <button type="button" class="game-card ${d.id === gs.selectedDeckId ? 'selected' : ''}" data-hu-deck="${esc(d.id)}" ${gs.isMyTurn || s.me.isHost ? '' : 'disabled'}>
                <div class="row-between">
                  <strong>${esc(d.title)}</strong>
                  <span class="pill">${d.count} kártya</span>
                </div>
              </button>
            `
              )
              .join('')}
          </div>
          ${
            gs.isMyTurn || s.me.isHost
              ? `<button type="button" class="btn btn-primary big-action-btn" id="hu-start-btn">HOMLOKRA! INDÍTÁS (60 mp)</button>`
              : '<div class="faint" style="text-align:center">Készüljetek a körülírásra és mutogatásra!</div>'
          }
        </div>
      `;
    } else if (gs.phase === 'playing') {
      body = `
        <div class="card ink-invert" style="text-align:center;gap:16px">
          <div class="row-between">
            <span class="kicker">${esc(activeP.name)} · HOMLOKRA!</span>
            <span class="pill accent" data-hu-live>Talált: ${gs.liveCorrect} · Passz: ${gs.liveSkipped}</span>
          </div>
          ${renderTimerStrip(gs.deadline, 60000)}
          <div class="forehead-word" data-hu-card>${esc(gs.currentCard || '…')}</div>
          ${
            gs.isMyTurn || s.me.isHost
              ? `
            <div class="btn-row">
              <button type="button" class="btn big-action-btn" style="background:var(--vermilion);color:#FFFDF7" id="hu-skip-btn">PASSZ<br><span style="font-size:0.75rem;font-family:var(--font-mono)">(1 korty)</span></button>
              <button type="button" class="btn big-action-btn" style="background:var(--forest);color:#FFFDF7" id="hu-ok-btn">TALÁLT!<br><span style="font-size:0.75rem;font-family:var(--font-mono)">(+1 pont)</span></button>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Menet lezárása</button>` : ''}
          `
              : `<p class="muted">Írjátok körül vagy mutogassátok el hangosan <strong>${esc(activeP.name)}</strong> számára! (A szót tilos kimondani!)</p>`
          }
        </div>
      `;
    } else if (gs.phase === 'turn_result') {
      const sum = gs.turnSummary;
      const p = findPlayer(s.players, sum.playerId);
      body = `
        <div class="card accent-top">
          <div class="kicker">MENET VÉGE · ${esc(p.name)}</div>
          <h2>${sum.correctCount} találat · ${sum.skippedCount} passz</h2>
          ${shotBanner(
            s.shotsMode,
            'KORTYOK',
            sum.skippedCount > 0
              ? `${esc(p.name)} ${sum.skippedCount} kártyát passzolt = ${sum.skippedCount} korty!`
              : `Egyetlen passz sem volt — tiszta menet!`
          )}
          ${
            sum.correctCards.length
              ? `<div><div class="field-label">Kitalálva</div><div class="muted">${esc(sum.correctCards.join(' · '))}</div></div>`
              : ''
          }
          ${
            sum.skippedCards.length
              ? `<div><div class="field-label">Passzolva</div><div class="faint">${esc(sum.skippedCards.join(' · '))}</div></div>`
              : ''
          }
          ${
            s.me.isHost || gs.isMyTurn
              ? `<button type="button" class="btn btn-primary" id="hu-next-btn">${gs.turnIndex + 1 >= gs.totalTurns ? 'Végeredmény' : 'Következő játékos'}</button>`
              : '<div class="faint" style="text-align:center">Várakozás a következő játékosra…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelectorAll('[data-hu-deck]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('select_deck', { deckId: btn.dataset.huDeck });
      });
    });
    appEl.querySelector('#hu-start-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('start_turn');
    });
    appEl.querySelector('#hu-ok-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('card_correct');
    });
    appEl.querySelector('#hu-skip-btn')?.addEventListener('click', () => {
      sound.buzz();
      sendAction('card_skip');
    });
    appEl.querySelector('#hu-next-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_turn');
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    return true;
  }

  /* ========================================================================
     10. KALAPJÁTÉK (Celebrity / Fishbowl 3 Rounds)
     ======================================================================== */
  if (s.gameId === 'fishbowl') {
    const redNames = (gs.teams.red || []).map((id) => findPlayer(s.players, id).name).join(', ');
    const blueNames = (gs.teams.blue || []).map((id) => findPlayer(s.players, id).name).join(', ');
    const teamHeader = `
      <div class="row-between" data-fb-scores>
        <span class="pill" style="border-color:var(--vermilion);color:var(--vermilion)">Cinóber: ${gs.teamScores.red}</span>
        <span class="pill" style="border-color:var(--cobalt);color:var(--cobalt)">Kobalt: ${gs.teamScores.blue}</span>
      </div>
    `;
    let body = '';

    if (gs.phase === 'slips') {
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">CETLIK A KALAPBA</span>
            <span class="pill" data-fb-sub>${gs.slipsSubmittedCount} / ${gs.expectedCount} fő bedobta</span>
          </div>
          <div class="btn-row">
            <div class="pole-box" style="border-color:var(--vermilion)"><div class="faint">Cinóber csapat</div>${esc(redNames || '—')}</div>
            <div class="pole-box" style="border-color:var(--cobalt)"><div class="faint">Kobalt csapat</div>${esc(blueNames || '—')}</div>
          </div>
          ${
            gs.hasSubmittedSlips
              ? `
            <div class="card soft-accent" style="box-shadow:none;text-align:center">
              <strong>A 3 cetlid bekerült a kalapba!</strong>
              <p class="muted">Várjuk a többieket…</p>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Indítás a meglévőkkel</button>` : ''}
          `
              : `
            <form id="fb-slips-form" class="stack">
              <p class="muted">Írj be 3 híres nevet, belső poént vagy vicces kifejezést! Mindhárom fordulóban ezeket fogjátok húzni:</p>
              <input class="input" id="fb-s1" maxlength="40" placeholder="1. cetli (pl. Puskás Öcsi)" required>
              <input class="input" id="fb-s2" maxlength="40" placeholder="2. cetli (pl. 4-6-os villamos)" required>
              <input class="input" id="fb-s3" maxlength="40" placeholder="3. cetli (pl. Kovászos uborka)" required>
              <div class="btn-row">
                <button type="button" class="btn btn-paper" id="fb-fill-btn">3 ötlet kitöltése</button>
                <button type="submit" class="btn btn-primary">Kalapba dobom!</button>
              </div>
            </form>
          `
          }
        </div>
      `;
    } else if (gs.phase === 'ready_turn') {
      const actP = findPlayer(s.players, gs.activePlayerId);
      const teamLabel = gs.activeTeam === 'red' ? 'Cinóber csapat' : 'Kobalt csapat';
      body = `
        <div class="card accent-top">
          ${teamHeader}
          <div class="kicker">${esc(gs.roundTitle)} · <span data-fb-rem>Kalapban: ${gs.bowlRemaining} cetli</span></div>
          <h2>${esc(actP.name)} jön! (${teamLabel})</h2>
          <p class="muted">${esc(gs.roundDesc)}</p>
          ${
            gs.isMyTurn || s.me.isHost
              ? `<button type="button" class="btn btn-primary big-action-btn" id="fb-start-btn">45 MP INDÍTÁSA!</button>`
              : `<div class="faint" style="text-align:center">${esc(actP.name)} indítja a 45 másodpercet — készüljetek a találgatásra!</div>`
          }
        </div>
      `;
    } else if (gs.phase === 'active_turn') {
      const actP = findPlayer(s.players, gs.activePlayerId);
      body = `
        <div class="card ${gs.isMyTurn ? 'ink-invert' : 'accent-top'}">
          ${teamHeader}
          <div class="row-between">
            <span class="kicker">${esc(gs.roundTitle)}</span>
            <span class="pill" data-fb-rem>Kalapban: ${gs.bowlRemaining}</span>
          </div>
          ${renderTimerStrip(gs.deadline, 45000)}
          ${
            gs.isMyTurn
              ? `
            <div class="forehead-word" data-fb-slip>${esc(gs.currentSlip || '…')}</div>
            <p class="muted" style="text-align:center">${esc(gs.roundDesc)}</p>
            <div class="btn-row">
              <button type="button" class="btn big-action-btn" style="background:var(--paper);color:var(--ink)" id="fb-pass-btn">PASSZ</button>
              <button type="button" class="btn big-action-btn" style="background:var(--forest);color:#FFFDF7" id="fb-got-btn">MEGVAN! +1</button>
            </div>
          `
              : `
            <h2>${esc(actP.name)} magyaráz / mutogat!</h2>
            <p class="muted">${esc(gs.roundDesc)}</p>
            <div class="big-readout" data-fb-got>${gs.turnGotCount} találat ebben a körben</div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Kör vége</button>` : ''}
          `
          }
        </div>
      `;
    } else if (gs.phase === 'round_pause') {
      body = `
        <div class="card accent-top" style="text-align:center">
          ${teamHeader}
          <div class="kicker">KIÜRÜLT A KALAP!</div>
          <h2>Vége a(z) ${gs.roundNum}. fordulónak!</h2>
          <p class="muted">Mind a(z) ${gs.totalSlips} cetli visszakerül a kalapba a következő, még nehezebb fordulóra!</p>
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" id="fb-next-round-btn">${gs.roundNum + 1}. forduló indítása</button>`
              : '<div class="faint">A házigazda indítja a következő fordulót…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelector('#fb-fill-btn')?.addEventListener('click', () => {
      sound.click();
      const samples = gs.sampleSlips || ['Lángos', 'Shrek', '4-6-os villamos'];
      appEl.querySelector('#fb-s1').value = samples[0] || '';
      appEl.querySelector('#fb-s2').value = samples[1] || '';
      appEl.querySelector('#fb-s3').value = samples[2] || '';
    });
    appEl.querySelector('#fb-slips-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const slips = [
        appEl.querySelector('#fb-s1').value.trim(),
        appEl.querySelector('#fb-s2').value.trim(),
        appEl.querySelector('#fb-s3').value.trim()
      ];
      sound.confirm();
      sendAction('submit_slips', { slips });
    });
    appEl.querySelector('#fb-start-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('start_turn');
    });
    appEl.querySelector('#fb-got-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('slip_got');
    });
    appEl.querySelector('#fb-pass-btn')?.addEventListener('click', () => {
      sound.click();
      sendAction('slip_pass');
    });
    appEl.querySelector('#fb-next-round-btn')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_fishbowl_round');
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    return true;
  }

  /* ========================================================================
     11. CSATTANÓ (Quiplash Poénpárbaj)
     ======================================================================== */
  if (s.gameId === 'quiplash') {
    let body = '';
    if (gs.phase === 'write') {
      const pending = (gs.myPrompts || []).filter((p) => p.myAnswer == null);
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">POÉNÍRÁS · 2 FELVETÉS</span>
            <span class="pill" data-qp-writers>${gs.doneWritersCount} / ${gs.expectedWriters} kész</span>
          </div>
          ${renderTimerStrip(gs.deadline, 70000)}
          ${
            pending.length === 0
              ? `
            <div class="card soft-accent" style="box-shadow:none;text-align:center">
              <strong>Mindkét poénod beküldve!</strong>
              <p class="muted">Várjuk a többieket, utána jönnek az 1v1 párbajok…</p>
            </div>
            ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Párbajok indítása</button>` : ''}
          `
              : `
            <div class="stack">
              ${(gs.myPrompts || [])
                .map((pr, idx) =>
                  pr.myAnswer != null
                    ? `<div class="player-row"><div><div class="faint">${esc(pr.prompt)}</div><strong>„${esc(pr.myAnswer)}”</strong></div><span class="pill accent">Kész</span></div>`
                    : `
                  <form class="stack" data-qp-form="${esc(pr.id)}">
                    <label class="field-label">${idx + 1}. felvetés:</label>
                    <h3>${esc(pr.prompt)}</h3>
                    <input class="input" type="text" maxlength="90" autocomplete="off" placeholder="Írd ide a legütősebb poénod…" required>
                    <button type="submit" class="btn btn-primary">Beküldés</button>
                  </form>
                `
                )
                .join('<hr class="divider">')}
            </div>
          `
          }
        </div>
      `;
    } else if (gs.phase === 'battle_vote') {
      const b = gs.currentBattle;
      body = `
        <div class="card accent-top">
          <div class="row-between">
            <span class="kicker">PÁRBAJ ${gs.battleIndex + 1} / ${gs.totalBattles}</span>
            <span class="pill" data-qp-votes>${gs.voteCount} / ${gs.expectedVoters} szavazat</span>
          </div>
          <h2>${esc(b.prompt)}</h2>
          ${renderTimerStrip(gs.deadline, 30000)}
          ${
            gs.isDuelist
              ? `
            <p class="muted" style="text-align:center">Ebben a párbajban te is benne vagy — a többiek most szavaznak!</p>
            <div class="stack-sm">
              <div class="plaque-btn" style="cursor:default">„${esc(b.answerA)}”</div>
              <div class="plaque-btn" style="cursor:default">„${esc(b.answerB)}”</div>
            </div>
          `
              : `
            <div class="stack-sm">
              <button type="button" class="plaque-btn ${gs.myVote === 'A' ? 'picked' : ''}" data-qp-side="A">„${esc(b.answerA)}”</button>
              <button type="button" class="plaque-btn ${gs.myVote === 'B' ? 'picked' : ''}" data-qp-side="B">„${esc(b.answerB)}”</button>
            </div>
          `
          }
          ${s.me.isHost ? `<button type="button" class="btn btn-paper btn-sm" data-force-next>Eredmény mutatása</button>` : ''}
        </div>
      `;
    } else if (gs.phase === 'battle_result') {
      const sum = gs.summary;
      const pA = findPlayer(s.players, sum.playerA);
      const pB = findPlayer(s.players, sum.playerB);
      let shotMsg = 'Döntetlen párbaj — mindketten megúszták!';
      if (sum.fullShotLoserId) {
        shotMsg = `KÍNOS CSÖND (0 szavazat)! ${findPlayer(s.players, sum.fullShotLoserId).name} iszik egy TELJES FELEST!`;
      } else if (sum.sipLoserId) {
        shotMsg = `${findPlayer(s.players, sum.sipLoserId).name} alulmaradt — igyon 1 kortyot!`;
      }

      body = `
        <div class="card accent-top">
          <div class="kicker">PÁRBAJ EREDMÉNY · ${esc(sum.prompt)}</div>
          ${shotBanner(s.shotsMode, sum.fullShotLoserId ? 'BUKOTT POÉN!' : 'PÁRBAJ', esc(shotMsg))}
          <div class="stack-sm">
            <div class="plaque-btn ${sum.quipWinner === 'A' ? 'real-reveal' : ''}" style="cursor:default">
              <div class="row-between">
                <strong>${esc(pA.name)}</strong>
                <span class="pill ${sum.quipWinner === 'A' ? 'accent' : ''}">${sum.votersA.length} szavazat (+${sum.ptsA} p)</span>
              </div>
              <div style="margin-top:4px">„${esc(sum.answerA)}”</div>
            </div>
            <div class="plaque-btn ${sum.quipWinner === 'B' ? 'real-reveal' : ''}" style="cursor:default">
              <div class="row-between">
                <strong>${esc(pB.name)}</strong>
                <span class="pill ${sum.quipWinner === 'B' ? 'accent' : ''}">${sum.votersB.length} szavazat (+${sum.ptsB} p)</span>
              </div>
              <div style="margin-top:4px">„${esc(sum.answerB)}”</div>
            </div>
          </div>
          ${
            s.me.isHost
              ? `<button type="button" class="btn btn-primary" data-qp-next>${gs.battleIndex + 1 >= gs.totalBattles ? 'Végeredmény' : 'Következő párbaj'}</button>`
              : '<div class="faint" style="text-align:center">Várakozás a házigazdára…</div>'
          }
        </div>
      `;
    }

    appEl.innerHTML = `${renderTopbar()}${body}`;
    bindTopbar();
    appEl.querySelectorAll('[data-qp-form]').forEach((form) => {
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const inp = form.querySelector('input');
        const text = inp.value.trim();
        if (!text) return;
        sound.confirm();
        sendAction('submit_quip', { matchupId: form.dataset.qpForm, text });
      });
    });
    appEl.querySelectorAll('[data-qp-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.click();
        sendAction('vote_quip', { side: btn.dataset.qpSide });
      });
    });
    appEl.querySelector('[data-qp-next]')?.addEventListener('click', () => {
      sound.confirm();
      sendAction('next_battle');
    });
    appEl.querySelector('[data-force-next]')?.addEventListener('click', () => {
      sound.click();
      sendAction('force_next');
    });
    return true;
  }

  return false;
}

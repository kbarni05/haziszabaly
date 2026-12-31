import { GameNet } from './net.js';
import { renderStampSvg } from './stamps.js';
import { renderDialSvg } from './dial.js';

const root = document.getElementById('host-app');
const params = new URLSearchParams(location.search);
let requestedRoom = (params.get('room') || '').trim().toUpperCase();

let serverInfo = null;
let hostState = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function findPlayer(players, id) {
  return (players || []).find((p) => p.id === id) || { name: 'Ismeretlen', stamp: { shape: 'sun', hex: '#181614' }, score: 0 };
}

const net = new GameNet({
  onOpen() {
    if (requestedRoom) {
      net.send({ type: 'join_room', roomCode: requestedRoom, asHostDisplay: true });
    } else {
      net.send({ type: 'create_room', asHostDisplay: true });
    }
  },
  onMessage(msg) {
    if (msg.type === 'room_created') {
      requestedRoom = msg.roomCode;
      history.replaceState(null, '', `/host?room=${encodeURIComponent(msg.roomCode)}`);
      return;
    }
    if (msg.type === 'error') {
      // Room no longer exists -> create fresh room cleanly
      requestedRoom = '';
      net.send({ type: 'create_room', asHostDisplay: true });
      return;
    }
    if (msg.type === 'host_state') {
      hostState = msg;
      render();
    }
  }
});

function renderLeaderboard(players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  if (sorted.length === 0) {
    return `<p class="muted">Még senki sem csatlakozott. Olvassátok be a QR-kódot a telefonotokkal!</p>`;
  }
  return `
    <div class="player-grid">
      ${sorted
        .map(
          (p, i) => `
        <div class="player-row ${p.connected ? '' : 'offline'}">
          <div class="player-meta">
            <span class="mono" style="font-weight:900;width:22px">${i + 1}.</span>
            ${renderStampSvg(p.stamp)}
            <div>
              <div class="player-name">${esc(p.name)}</div>
              ${p.isHost ? '<span class="pill accent">Házigazda</span>' : ''}
            </div>
          </div>
          <span class="score-tag">${p.score} p</span>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

function renderGameStage(s) {
  const gs = s.gameState;
  if (!gs) {
    const selected = s.games.find((g) => g.id === s.selectedGameId) || s.games[0];
    return `
      <div class="card accent-top">
        <div class="kicker">KIVÁLASZTOTT JÁTÉK</div>
        <h1>${esc(selected.title)}</h1>
        <p class="muted" style="font-size:1.1rem">${esc(selected.tagline)}</p>
        <hr class="divider">
        <ul class="rules-list" style="font-size:1rem">
          ${selected.rules.map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
      </div>
    `;
  }

  if (gs.phase === 'game_over') {
    const champ = [...s.players].sort((a, b) => b.score - a.score)[0];
    return `
      <div class="card ink-invert" style="padding:36px;text-align:center;align-items:center">
        <div class="kicker">MENET VÉGE</div>
        ${champ ? renderStampSvg(champ.stamp, 'lg') : ''}
        <h1 style="font-size:2.8rem">${champ ? `${esc(champ.name)} az élen!` : 'Vége a menetnek'}</h1>
        <p class="muted" style="font-size:1.2rem">${champ ? `${champ.score} ponttal` : ''}</p>
      </div>
    `;
  }

  if (s.gameId === 'uno-no-mercy' || s.gameId === 'uno-flip' || s.gameId === 'uno-all-wild') {
    const curP = findPlayer(s.players, gs.currentPlayerId);
    const isDark = gs.side === 'dark';
    return `
      <div class="card accent-top ${isDark ? 'ink-invert' : ''}">
        <div class="row-between">
          <span class="kicker">${esc(s.gameMeta?.title || 'UNO')} ${gs.variant === 'flip' ? (isDark ? '· SÖTÉT OLDAL' : '· VILÁGOS OLDAL') : ''}</span>
          <span class="pill accent">${gs.direction === 1 ? '↻ Óramutató' : '↺ Visszafelé'}</span>
        </div>
        <h2>${esc(gs.lastEvent)}</h2>
        <div class="row" style="justify-content:center;gap:24px;padding:12px 0">
          <div class="big-readout" style="min-width:120px;font-size:2.4rem">${esc(gs.topCard?.label || 'UNO')}</div>
          <div class="stack-sm">
            <div>Soron következő: <strong>${esc(curP.name)}</strong></div>
            <div>Húzópakli: <strong class="mono">${gs.drawPileCount} lap</strong></div>
            ${gs.pendingDraw > 0 ? `<span class="pill accent">HALMOZOTT: +${gs.pendingDraw} LAP!</span>` : ''}
          </div>
        </div>
        <div class="uno-seats-strip">
          ${(gs.seats || [])
            .map((st) => {
              const p = findPlayer(s.players, st.playerId);
              return `<div class="uno-seat ${st.playerId === gs.currentPlayerId ? 'active-turn' : ''} ${st.eliminated ? 'eliminated' : ''}"><strong>${esc(p.name)}</strong> <span class="mono">${st.eliminated ? 'KIESETT' : st.cardCount + ' lap'}</span></div>`;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  if (s.gameId === 'cover-story') {
    return `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">FEDŐSZTORI · KÖR ${gs.round} / ${gs.totalRounds}</span>
          <span class="pill accent">${esc(gs.board.title)}</span>
        </div>
        <div class="grid-4x4" style="grid-template-columns:repeat(4,1fr)">
          ${gs.board.items
            .map((item, idx) => `<div class="board-tile ${gs.secretIndex === idx ? 'secret' : ''}" style="min-height:66px;font-size:0.95rem">${esc(item)}</div>`)
            .join('')}
        </div>
        ${
          gs.clues.length
            ? `
          <hr class="divider">
          <div class="kicker">ELHANGZOTT NYOMOK</div>
          <div class="clue-feed">
            ${gs.clues
              .map((c) => {
                const p = findPlayer(s.players, c.playerId);
                return `<div class="clue-item"><strong>${esc(p.name)}</strong><span class="clue-word">„${esc(c.text)}”</span></div>`;
              })
              .join('')}
          </div>
        `
            : ''
        }
        ${gs.summary ? `<div class="card soft-accent" style="box-shadow:none"><h2>${esc(gs.summary.headline)}</h2><p>${esc(gs.summary.subline)}</p></div>` : ''}
      </div>
    `;
  }

  if (s.gameId === 'dial-in') {
    const b = findPlayer(s.players, gs.broadcasterId);
    const markers = gs.summary
      ? gs.summary.results
          .filter((r) => r.value != null)
          .map((r) => {
            const p = findPlayer(s.players, r.playerId);
            return { value: r.value, color: p.stamp.hex, label: p.name };
          })
      : [];
    return `
      <div class="card accent-top">
        <div class="row-between">
          <span class="kicker">RÁHANGOLÓ · KÖR ${gs.round} / ${gs.totalRounds}</span>
          <span class="pill accent">Rádiós: ${esc(b.name)}</span>
        </div>
        ${gs.clue ? `<div class="clue-banner"><div class="kicker">NYOM</div><div class="clue-big">„${esc(gs.clue)}”</div></div>` : '<h2>A Rádiós gondolkodik a nyomon…</h2>'}
        <div class="dial-wrap">
          ${renderDialSvg({ target: gs.target, markers })}
          <div class="spectrum-poles">
            <div class="pole-box">← ${esc(gs.spectrum[0])}</div>
            <div class="pole-box right">${esc(gs.spectrum[1])} →</div>
          </div>
        </div>
      </div>
    `;
  }

  if (s.gameId === 'counterfeit') {
    return `
      <div class="card accent-top">
        <div class="kicker">HAMISÍTVÁNY · ${gs.phase === 'draw' ? 'ALKOTÁS FOLYAMATBAN' : `KIÁLLÍTÁS ${gs.showcaseIndex + 1} / ${gs.totalArtworks}`}</div>
        ${
          gs.phase === 'draw'
            ? `<h1>Mindenki rajzol a telefonján!</h1><p class="muted" style="font-size:1.2rem">${gs.submittedCount} / ${gs.totalArtworks} alkotás elkészült.</p>`
            : `
          ${gs.artworkImage ? `<img class="artwork-img" style="max-height:380px" src="${gs.artworkImage}" alt="Kiállított mű">` : ''}
          ${
            gs.publicOptions
              ? `<div class="stack-sm">${gs.publicOptions.map((o) => `<div class="plaque-btn">„${esc(o.text)}”</div>`).join('')}</div>`
              : gs.summary
              ? `<div class="card soft-accent" style="box-shadow:none"><div class="kicker">EREDETI FELADAT</div><h2>„${esc(gs.summary.realPrompt)}”</h2></div>`
              : `<p class="muted">Kamucímek gyűjtése: ${gs.fakeTitleCount} / ${gs.expectedCount}</p>`
          }
        `
        }
      </div>
    `;
  }

  if (s.gameId === 'under-pressure') {
    return `
      <div class="card accent-top">
        <div class="kicker">NYOMÁS ALATT · KÖR ${gs.round} / ${gs.totalRounds}</div>
        ${
          gs.mode === 'clock'
            ? `<h1>Belső óra: <span class="mono">${(gs.targetMs / 1000).toFixed(2).replace('.', ',')} mp</span></h1>`
            : gs.mode === 'nerve'
            ? `<h1>${esc(gs.nerveLabel)}</h1><div class="big-readout curtain">+${gs.nerveCurrentPts} pont</div><div class="pressure-meter"><div class="pressure-fill" style="width:${gs.nerveProgress}%"></div></div>`
            : `<h1>${esc(gs.questionText || '')}</h1>`
        }
        ${
          gs.summary && gs.summary.mode === 'estimate'
            ? `<div class="big-readout">${gs.summary.question.answer} ${esc(gs.summary.question.unit)}</div><p class="muted">${esc(gs.summary.question.note)}</p>`
            : ''
        }
      </div>
    `;
  }

  if (s.gameId === 'most-likely') {
    return `
      <div class="card accent-top">
        <div class="kicker">KI A LEGVALÓSZÍNŰBB? · KÖR ${gs.round} / ${gs.totalRounds}</div>
        <h1>${esc(gs.prompt)}</h1>
        ${
          gs.summary
            ? `<div class="shot-callout"><strong>${gs.summary.isTie ? 'DÖNTETLEN!' : 'FELES!'}</strong> ${esc((gs.summary.drinkers || []).map((id) => findPlayer(s.players, id).name).join(', '))}</div>`
            : `<p class="muted">Szavazatok: ${gs.voteCount} / ${gs.expectedCount}</p>`
        }
      </div>
    `;
  }

  if (s.gameId === 'drinktionary') {
    return `
      <div class="card accent-top">
        <div class="kicker">KAMUSZÓTÁR · KÖR ${gs.round} / ${gs.totalRounds}</div>
        <h1>${esc(gs.word)}</h1>
        ${
          gs.publicOptions
            ? `<div class="stack-sm">${gs.publicOptions.map((o) => `<div class="plaque-btn">${esc(o.text)}</div>`).join('')}</div>`
            : gs.summary
            ? `<div class="card soft-accent" style="box-shadow:none"><div class="kicker">IGAZI JELENTÉS</div><h2>${esc(gs.summary.realDef)}</h2></div>`
            : `<p class="muted">Kamu jelentések: ${gs.fakeCount} / ${gs.expectedCount}</p>`
        }
      </div>
    `;
  }

  if (s.gameId === 'impostor') {
    return `
      <div class="card accent-top">
        <div class="kicker">IMPOSZTOR · KÖR ${gs.round} / ${gs.totalRounds}</div>
        ${
          gs.summary
            ? `<h1>${gs.summary.sniped ? 'Az Imposztor lebukott!' : 'Az Imposztor megúszta!'}</h1><p class="muted">Civilek: <strong>${esc(gs.summary.civilWord)}</strong> · Imposztor: <strong>${esc(gs.summary.impostorWord)}</strong></p>`
            : `<div class="clue-feed">${(gs.clues || []).map((c) => `<div class="clue-item"><strong>${esc(findPlayer(s.players, c.playerId).name)}</strong><span class="clue-word">„${esc(c.text)}”</span></div>`).join('') || '<p class="muted">Nyomok gyűjtése folyamatban…</p>'}</div>`
        }
      </div>
    `;
  }

  if (s.gameId === 'broken-phone') {
    return `
      <div class="card accent-top">
        <div class="kicker">TÖRÖTT TELEFON</div>
        ${
          gs.phase === 'step'
            ? `<h1>Lépés ${gs.stepIndex + 1} / ${gs.totalSteps}</h1><p class="muted">${gs.submittedCount} / ${gs.expectedCount} fő végzett.</p>`
            : `<div class="stack">${(gs.currentChain?.entries || []).map((e) => e.type === 'draw' && e.content ? `<img class="artwork-img" style="max-height:240px" src="${e.content}">` : `<div class="plaque-btn">„${esc(e.content || '')}”</div>`).join('')}</div>`
        }
      </div>
    `;
  }

  if (s.gameId === 'heads-up') {
    return `
      <div class="card accent-top">
        <div class="kicker">HOMLOKRA! · ${esc(findPlayer(s.players, gs.activePlayerId).name)}</div>
        ${gs.currentCard ? `<div class="forehead-word">${esc(gs.currentCard)}</div>` : `<h1>Készüljetek a 60 másodperces menetre!</h1>`}
      </div>
    `;
  }

  if (s.gameId === 'fishbowl') {
    return `
      <div class="card accent-top">
        <div class="kicker">KALAPJÁTÉK · ${esc(gs.roundTitle)}</div>
        <div class="row-between"><h2>Cinóber: ${gs.teamScores.red}</h2><h2>Kobalt: ${gs.teamScores.blue}</h2></div>
        <p class="muted">${esc(gs.roundDesc)} · Kalapban: ${gs.bowlRemaining} cetli</p>
      </div>
    `;
  }

  if (s.gameId === 'quiplash') {
    return `
      <div class="card accent-top">
        <div class="kicker">CSATTANÓ · PÁRBAJ ${gs.battleIndex + 1} / ${gs.totalBattles}</div>
        ${
          gs.currentBattle
            ? `<h2>${esc(gs.currentBattle.prompt)}</h2><div class="btn-row"><div class="plaque-btn">„${esc(gs.currentBattle.answerA)}”</div><div class="plaque-btn">„${esc(gs.currentBattle.answerB)}”</div></div>`
            : gs.summary
            ? `<h2>${esc(gs.summary.prompt)}</h2><p class="muted">„${esc(gs.summary.answerA)}” (${gs.summary.votersA.length}) vs. „${esc(gs.summary.answerB)}” (${gs.summary.votersB.length})</p>`
            : `<h1>Poénok írása…</h1><p class="muted">${gs.doneWritersCount} / ${gs.expectedWriters} játékos kész</p>`
        }
      </div>
    `;
  }

  return '';
}

function render() {
  if (!hostState) return;
  const s = hostState;
  const accent =
    s.gameMeta?.accent ||
    s.games.find((g) => g.id === s.selectedGameId)?.accent ||
    'vermilion';
  document.body.setAttribute('data-accent', accent);

  const joinUrl = serverInfo?.baseUrl
    ? `${serverInfo.baseUrl}/?room=${s.roomCode}`
    : `${location.origin}/?room=${s.roomCode}`;

  root.innerHTML = `
    <div class="host-header">
      <div>
        <div class="kicker">HÁZISZABÁLY · KÖZÖS ASZTALI KIJELZŐ</div>
        <h1>${s.gameMeta ? esc(s.gameMeta.title) : 'Csatlakozz a telefonodról!'}</h1>
      </div>
      <div class="row" style="gap:20px">
        <div style="text-align:right">
          <div class="kicker">SZOBAKÓD</div>
          <div class="host-code-huge">${esc(s.roomCode)}</div>
          <div class="mono faint">${esc(serverInfo?.baseUrl || location.origin)}</div>
        </div>
        <div class="qr-box" style="width:110px;height:110px;padding:6px">
          <img src="/api/qr?room=${encodeURIComponent(s.roomCode)}" alt="QR-kód">
        </div>
      </div>
    </div>

    <div class="host-grid">
      <div class="stack">
        ${renderGameStage(s)}
      </div>
      <div class="stack">
        ${
          !s.gameId
            ? `
          <div class="card" style="align-items:center;text-align:center">
            <div class="kicker">OLVASD BE A KAMERÁDDAL (ANDROID / iOS)</div>
            <div class="qr-box host-qr-lg">
              <img src="/api/qr?room=${encodeURIComponent(s.roomCode)}" alt="QR-kód">
            </div>
            <div class="mono" style="font-size:0.9rem;word-break:break-all">${esc(joinUrl)}</div>
          </div>
        `
            : ''
        }
        <div class="card">
          <div class="row-between">
            <div class="kicker">JÁTÉKOSOK ÉS PONTOK</div>
            <span class="pill">${s.players.filter((p) => p.connected).length} fő</span>
          </div>
          ${renderLeaderboard(s.players)}
        </div>
      </div>
    </div>
  `;
}

fetch('/api/info', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((info) => {
    serverInfo = info;
    net.connect();
  })
  .catch(() => net.connect());

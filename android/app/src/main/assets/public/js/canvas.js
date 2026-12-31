/**
 * Érintésbarát risográf rajzvászon iOS Safari és Android Chrome telefonokra.
 */
const INKS = [
  { id: 'ink', hex: '#181614', label: 'Szén' },
  { id: 'vermilion', hex: '#D9422B', label: 'Cinóber' },
  { id: 'cobalt', hex: '#1D4ED8', label: 'Kobalt' },
  { id: 'forest', hex: '#1B6B46', label: 'Erdőzöld' },
  { id: 'ochre', hex: '#C58311', label: 'Okker' },
  { id: 'paper', hex: '#FFFDF7', label: 'Radír' }
];

const SIZES = [3, 7, 15];

export function mountDrawingCanvas(container, onInteraction) {
  container.innerHTML = `
    <div class="canvas-frame">
      <canvas width="640" height="480"></canvas>
    </div>
    <div class="draw-toolbar">
      <div class="tool-group" data-inks>
        ${INKS.map(
          (c, i) => `
          <button type="button" class="ink-dot ${i === 0 ? 'active' : ''}"
            data-color="${c.hex}" title="${c.label}"
            style="background:${c.hex};${c.id === 'paper' ? 'border-style:dashed;' : ''}"></button>
        `
        ).join('')}
      </div>
      <div class="tool-group">
        ${SIZES.map(
          (s, i) => `
          <button type="button" class="size-btn ${i === 1 ? 'active' : ''}" data-size="${s}" title="Ecsetméret">
            <span style="width:${Math.min(s + 3, 18)}px;height:${Math.min(s + 3, 18)}px;border-radius:50%;background:currentColor;display:block"></span>
          </button>
        `
        ).join('')}
        <button type="button" class="icon-btn" data-undo title="Visszavonás">↩</button>
        <button type="button" class="icon-btn danger" data-clear title="Törlés">Töröl</button>
      </div>
    </div>
  `;

  const canvas = container.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  let color = INKS[0].hex;
  let lineWidth = SIZES[1];
  let strokes = [];
  let activeStroke = null;
  let drawing = false;

  function redraw() {
    ctx.fillStyle = '#FFFDF7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const stroke of strokes) {
      if (stroke.pts.length === 0) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.pts.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke.pts[0].x, stroke.pts[0].y, stroke.size / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.pts[0].x, stroke.pts[0].y);
      for (let i = 1; i < stroke.pts.length - 1; i++) {
        const midX = (stroke.pts[i].x + stroke.pts[i + 1].x) / 2;
        const midY = (stroke.pts[i].y + stroke.pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke.pts[i].x, stroke.pts[i].y, midX, midY);
      }
      const last = stroke.pts[stroke.pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
  }

  function getPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * canvas.width,
      y: ((ev.clientY - rect.top) / rect.height) * canvas.height
    };
  }

  canvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    drawing = true;
    const pt = getPoint(ev);
    activeStroke = { color, size: lineWidth, pts: [pt] };
    strokes.push(activeStroke);
    if (strokes.length > 120) strokes.shift();
    redraw();
    if (onInteraction) onInteraction();
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!drawing || !activeStroke) return;
    ev.preventDefault();
    const pt = getPoint(ev);
    const prev = activeStroke.pts[activeStroke.pts.length - 1];
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    if (dist > 2.2) {
      activeStroke.pts.push(pt);
      redraw();
    }
  });

  function stopDraw(ev) {
    if (!drawing) return;
    drawing = false;
    activeStroke = null;
    try {
      canvas.releasePointerCapture(ev.pointerId);
    } catch {}
  }

  canvas.addEventListener('pointerup', stopDraw);
  canvas.addEventListener('pointercancel', stopDraw);

  container.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      color = btn.dataset.color;
      container.querySelectorAll('[data-color]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  container.querySelectorAll('[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      lineWidth = Number(btn.dataset.size);
      container.querySelectorAll('[data-size]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  container.querySelector('[data-undo]').addEventListener('click', () => {
    strokes.pop();
    redraw();
  });

  container.querySelector('[data-clear]').addEventListener('click', () => {
    strokes = [];
    redraw();
  });

  redraw();

  return {
    exportDataUrl() {
      // Export compact 480x360 PNG/JPEG for instant LAN transfer
      const out = document.createElement('canvas');
      out.width = 480;
      out.height = 360;
      const octx = out.getContext('2d');
      octx.fillStyle = '#FFFDF7';
      octx.fillRect(0, 0, 480, 360);
      octx.drawImage(canvas, 0, 0, 480, 360);
      return out.toDataURL('image/jpeg', 0.82);
    },
    hasDrawn() {
      return strokes.length > 0;
    }
  };
}

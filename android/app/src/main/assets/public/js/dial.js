/**
 * RÁHANGOLÓ — Tapintható, félkörös risográf frekvenciatárcsa (SVG).
 */

function valueToAngleRad(val) {
  // 0 => 180 deg (left), 100 => 0 deg (right)
  return Math.PI * (1 - val / 100);
}

function polarToCartesian(cx, cy, r, angleRad) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy - r * Math.sin(angleRad)
  };
}

function wedgePath(cx, cy, r, vStart, vEnd) {
  const a1 = valueToAngleRad(Math.max(0, vStart));
  const a2 = valueToAngleRad(Math.min(100, vEnd));
  const p1 = polarToCartesian(cx, cy, r, a1);
  const p2 = polarToCartesian(cx, cy, r, a2);
  const largeArc = Math.abs(a1 - a2) > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} Z`;
}

export function renderDialSvg({
  target = null,
  needleValue = null,
  markers = [], // [{ value, color, label }]
  interactive = false,
  id = 'dial-svg'
}) {
  const cx = 180;
  const cy = 172;
  const r = 148;

  // Engraved ticks every 5 units
  let ticks = '';
  for (let v = 0; v <= 100; v += 5) {
    const rad = valueToAngleRad(v);
    const major = v % 25 === 0;
    const p1 = polarToCartesian(cx, cy, r - (major ? 14 : 7), rad);
    const p2 = polarToCartesian(cx, cy, r, rad);
    ticks += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="#181614" stroke-width="${major ? 2.4 : 1.2}" opacity="${major ? 0.85 : 0.35}"/>`;
  }

  let targetWedges = '';
  if (typeof target === 'number') {
    targetWedges = `
      <path d="${wedgePath(cx, cy, r, target - 17, target + 17)}" fill="#E7D19A"/>
      <path d="${wedgePath(cx, cy, r, target - 10, target + 10)}" fill="#1D4ED8" opacity="0.82"/>
      <path d="${wedgePath(cx, cy, r, target - 4, target + 4)}" fill="#D9422B"/>
    `;
  }

  let markerLines = '';
  for (const m of markers) {
    if (typeof m.value !== 'number') continue;
    const rad = valueToAngleRad(m.value);
    const tip = polarToCartesian(cx, cy, r - 6, rad);
    const badge = polarToCartesian(cx, cy, r + 14, rad);
    markerLines += `
      <line x1="${cx}" y1="${cy}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="${m.color || '#181614'}" stroke-width="3" stroke-linecap="round"/>
      <circle cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="5" fill="${m.color || '#181614'}" stroke="#FFFDF7" stroke-width="1.5"/>
      <circle cx="${badge.x.toFixed(1)}" cy="${badge.y.toFixed(1)}" r="7" fill="${m.color || '#181614'}" stroke="#181614" stroke-width="1.5"/>
    `;
  }

  let needleSvg = '';
  if (typeof needleValue === 'number') {
    const rad = valueToAngleRad(needleValue);
    const tip = polarToCartesian(cx, cy, r - 10, rad);
    needleSvg = `
      <g data-needle>
        <line x1="${cx}" y1="${cy}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="#181614" stroke-width="5" stroke-linecap="round"/>
        <circle cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="7" fill="#D9422B" stroke="#181614" stroke-width="2.5"/>
      </g>
    `;
  }

  return `
    <svg id="${id}" class="dial-svg" viewBox="0 0 360 198" ${interactive ? 'data-interactive="1"' : ''}>
      <!-- Outer semicircle paper face -->
      <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z" fill="#FFFDF7" stroke="#181614" stroke-width="3"/>
      <!-- Target zones (if visible) -->
      ${targetWedges}
      <!-- Inner trim arc -->
      <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#181614" stroke-width="3"/>
      ${ticks}
      <!-- Player markers on reveal -->
      ${markerLines}
      <!-- Active needle -->
      ${needleSvg}
      <!-- Baseline + Brass pivot -->
      <line x1="${cx - r - 6}" y1="${cy}" x2="${cx + r + 6}" y2="${cy}" stroke="#181614" stroke-width="3" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="13" fill="#181614"/>
      <circle cx="${cx}" cy="${cy}" r="5" fill="#F4C46A"/>
    </svg>
  `;
}

export function bindInteractiveDial(svgEl, onChange) {
  let dragging = false;
  let lastInt = -1;

  function updateFromPointer(ev) {
    const rect = svgEl.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 360;
    const y = ((ev.clientY - rect.top) / rect.height) * 198;
    const dx = x - 180;
    const dy = 172 - y;
    let angle = Math.atan2(Math.max(0, dy), dx); // 0..PI
    const val = Math.round(Math.max(0, Math.min(100, (1 - angle / Math.PI) * 100)));

    // Move needle directly without full DOM rebuild
    const rad = valueToAngleRad(val);
    const tip = polarToCartesian(180, 172, 138, rad);
    const needleGroup = svgEl.querySelector('[data-needle]');
    if (needleGroup) {
      const line = needleGroup.querySelector('line');
      const circle = needleGroup.querySelector('circle');
      if (line) {
        line.setAttribute('x2', tip.x.toFixed(1));
        line.setAttribute('y2', tip.y.toFixed(1));
      }
      if (circle) {
        circle.setAttribute('cx', tip.x.toFixed(1));
        circle.setAttribute('cy', tip.y.toFixed(1));
      }
    }

    if (val !== lastInt) {
      lastInt = val;
      onChange(val);
    }
  }

  svgEl.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    svgEl.setPointerCapture(ev.pointerId);
    dragging = true;
    updateFromPointer(ev);
  });

  svgEl.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    ev.preventDefault();
    updateFromPointer(ev);
  });

  function stop(ev) {
    if (!dragging) return;
    dragging = false;
    try {
      svgEl.releasePointerCapture(ev.pointerId);
    } catch {}
  }

  svgEl.addEventListener('pointerup', stop);
  svgEl.addEventListener('pointercancel', stop);
}

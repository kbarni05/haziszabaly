/**
 * 60fps könnyűsúlyú vizuális effekt motor: risográf papír-konfetti, képernyőrázás, akció-villanás.
 */
const PALETTE = ['#D9422B', '#1D4ED8', '#1B6B46', '#C58311', '#181614', '#E11D48', '#0D9488'];

export function launchConfetti(count = 48) {
  let canvas = document.getElementById('fx-confetti-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'fx-confetti-canvas';
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:1200;';
    document.body.appendChild(canvas);
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const particles = Array.from({ length: count }, () => ({
    x: w * (0.2 + Math.random() * 0.6),
    y: h * 0.28 + (Math.random() - 0.5) * 60,
    vx: (Math.random() - 0.5) * 11,
    vy: -6 - Math.random() * 9,
    size: 6 + Math.random() * 7,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.28,
    color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    life: 1
  }));

  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, w, h);
    let alive = 0;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.36;
      p.vx *= 0.99;
      p.rot += p.vrot;
      p.life -= 0.012;
      if (p.life > 0 && p.y < h + 40) {
        alive++;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
        ctx.restore();
      }
    }
    frame++;
    if (alive > 0 && frame < 130) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }
  requestAnimationFrame(tick);
}

export function screenShake() {
  const el = document.getElementById('app');
  if (!el) return;
  el.classList.remove('fx-shake');
  void el.offsetWidth;
  el.classList.add('fx-shake');
  setTimeout(() => el.classList.remove('fx-shake'), 480);
}

export function flashBanner(text, variant = 'accent') {
  const old = document.querySelector('.fx-flash-pill');
  if (old) old.remove();
  const div = document.createElement('div');
  div.className = `fx-flash-pill ${variant}`;
  div.textContent = text;
  document.body.appendChild(div);
  setTimeout(() => {
    div.classList.add('out');
    setTimeout(() => div.remove(), 260);
  }, 1450);
}

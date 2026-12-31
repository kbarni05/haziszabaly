/**
 * Tapintható hanghatások (Web Audio API), Android rezgés és ébrentartás (Wake Lock).
 * Külső hangfájlok nélkül működik 100%-ban offline LAN-on is.
 */
class SoundEngine {
  constructor() {
    this.muted = localStorage.getItem('hs_muted') === '1';
    this.ctx = null;
    this.wakeLock = null;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('hs_muted', this.muted ? '1' : '0');
    if (!this.muted) this.click();
    return this.muted;
  }

  vibrate(pattern) {
    if (this.muted) return;
    if (navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch {}
    }
  }

  tone(freq, duration = 0.08, type = 'triangle', gainVal = 0.12, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  click() {
    this.tone(420, 0.045, 'triangle', 0.09);
    this.vibrate(10);
  }

  tick() {
    this.tone(760, 0.028, 'sine', 0.05);
  }

  confirm() {
    this.tone(520, 0.07, 'triangle', 0.11, 0);
    this.tone(740, 0.11, 'triangle', 0.11, 0.06);
    this.vibrate([12, 24, 14]);
  }

  reveal() {
    this.tone(392, 0.14, 'triangle', 0.11, 0);
    this.tone(494, 0.14, 'triangle', 0.11, 0.08);
    this.tone(587, 0.22, 'triangle', 0.13, 0.16);
    this.vibrate([18, 30, 25]);
  }

  buzz() {
    this.tone(150, 0.22, 'sawtooth', 0.14, 0);
    this.tone(110, 0.26, 'sawtooth', 0.12, 0.1);
    this.vibrate([40, 30, 60]);
  }

  async requestWakeLock() {
    if (!('wakeLock' in navigator) || this.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      this.wakeLock.addEventListener('release', () => {
        this.wakeLock = null;
      });
    } catch {}
  }
}

export const sound = new SoundEngine();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    sound.requestWakeLock();
  }
});

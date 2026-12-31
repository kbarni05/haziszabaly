/**
 * Kézzel rajzolt risográf / fametszet stílusú geometriai játékos-pecsétek (SVG).
 */
export const STAMP_SHAPES = ['sun', 'diamond', 'clover', 'arch', 'star', 'eye', 'bolt', 'wave', 'crown', 'spiral'];

export const STAMP_COLORS = [
  { id: 'vermilion', hex: '#D9422B', name: 'Cinóber' },
  { id: 'cobalt', hex: '#1D4ED8', name: 'Kobalt' },
  { id: 'forest', hex: '#1E6B45', name: 'Erdőzöld' },
  { id: 'ochre', hex: '#C78A16', name: 'Okker' },
  { id: 'plum', hex: '#7A2E6D', name: 'Szilva' },
  { id: 'teal', hex: '#0F6E78', name: 'Pávakék' },
  { id: 'rust', hex: '#A4421F', name: 'Rozsda' },
  { id: 'ink', hex: '#262320', name: 'Szén' }
];

const PATHS = {
  sun: `<circle cx="16" cy="16" r="6" fill="currentColor"/><path d="M16 2v5M16 25v5M2 16h5M25 16h5M6.1 6.1l3.5 3.5M22.4 22.4l3.5 3.5M25.9 6.1l-3.5 3.5M9.6 22.4l-3.5 3.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`,
  diamond: `<polygon points="16,3 29,16 16,29 3,16" fill="currentColor"/><polygon points="16,10 22,16 16,22 10,16" fill="#FFFDF7"/>`,
  clover: `<circle cx="16" cy="10" r="5.5" fill="currentColor"/><circle cx="16" cy="22" r="5.5" fill="currentColor"/><circle cx="10" cy="16" r="5.5" fill="currentColor"/><circle cx="22" cy="16" r="5.5" fill="currentColor"/><circle cx="16" cy="16" r="3" fill="#FFFDF7"/>`,
  arch: `<path d="M5 27V15a11 11 0 0 1 22 0v12H5z" fill="currentColor"/><path d="M11 27v-8a5 5 0 0 1 10 0v8H11z" fill="#FFFDF7"/>`,
  star: `<polygon points="16,2.5 19.6,11.6 29.5,12.2 21.8,18.5 24.3,28.2 16,22.8 7.7,28.2 10.2,18.5 2.5,12.2 12.4,11.6" fill="currentColor"/>`,
  eye: `<path d="M2.5 16C6 9.5 10.8 6.5 16 6.5S26 9.5 29.5 16C26 22.5 21.2 25.5 16 25.5S6 22.5 2.5 16z" fill="currentColor"/><circle cx="16" cy="16" r="4.8" fill="#FFFDF7"/><circle cx="16" cy="16" r="2.2" fill="currentColor"/>`,
  bolt: `<polygon points="18,2 6,18 15,18 13,30 26,13 17,13" fill="currentColor"/>`,
  wave: `<path d="M3 12c3.5-4.5 6.5-4.5 10 0s6.5 4.5 10 0 4.5-3 6-1" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/><path d="M3 21c3.5-4.5 6.5-4.5 10 0s6.5 4.5 10 0 4.5-3 6-1" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>`,
  crown: `<path d="M4 25L6 10l6.5 6L16 7l3.5 9L26 10l2 15H4z" fill="currentColor"/>`,
  spiral: `<path d="M16 16a2 2 0 1 1 2-2 4.5 4.5 0 1 1-4.5 4.5A7.5 7.5 0 1 1 21 11a10.5 10.5 0 1 1-11 10" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`
};

export function renderStampSvg(stamp, sizeClass = '') {
  const shape = stamp?.shape && PATHS[stamp.shape] ? stamp.shape : 'sun';
  const hex = stamp?.hex || '#181614';
  return `<span class="stamp ${sizeClass}" style="color:${hex}" aria-hidden="true"><svg viewBox="0 0 32 32">${PATHS[shape]}</svg></span>`;
}

// icons.js — Iconos vectoriales clínicos inline para Hospital TC & RM 3.0T

function escAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const ICONS = {
  hospital:
    '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-4h6v4"/><path d="M12 8v5"/><path d="M9.5 10.5h5"/>',
  ct:
    '<circle cx="12" cy="11" r="8"/><circle cx="12" cy="11" r="4"/><path d="M5 21h14"/><path d="M9 18l1-3h4l1 3"/>',
  mri:
    '<rect x="3" y="4" width="18" height="14" rx="4"/><circle cx="12" cy="11" r="4.2"/><path d="M6 21h12"/><path d="M8 18v3"/><path d="M16 18v3"/>',
  brain:
    '<path d="M12 4a3.5 3.5 0 0 0-3.5 3.2A3.2 3.2 0 0 0 5 10.3a3.3 3.3 0 0 0 .8 5.2A3.3 3.3 0 0 0 9 19.5c1.3 0 2.4-.7 3-1.8.6 1.1 1.7 1.8 3 1.8a3.3 3.3 0 0 0 3.2-4 3.3 3.3 0 0 0 .8-5.2 3.2 3.2 0 0 0-3.5-3.1A3.5 3.5 0 0 0 12 4Z"/><path d="M12 4.5v13.2"/><path d="M8.5 9.5c1 .4 1.8.2 2.4-.4"/><path d="M15.5 9.5c-1 .4-1.8.2-2.4-.4"/><path d="M8 14c1.1-.3 2 0 2.6.6"/><path d="M16 14c-1.1-.3-2 0-2.6.6"/>',
  clipboard:
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6v-2a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v2Z"/><path d="M9 10h6"/><path d="M9 14h6"/><path d="M9 18h4"/>',
  coat:
    '<path d="M8 3l4 3 4-3 4 3 1.5 7-3.5 1V21H6v-7l-3.5-1L4 6l4-3Z"/><path d="M12 6v15"/><path d="M9 3l3 5 3-5"/><path d="M15 14h2"/>',
  plugins:
    '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 13v8"/><path d="M13 17h8"/>',
  help:
    '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 0 1 5 1c0 1.8-2.5 2.1-2.5 3.5"/><line x1="12" y1="17.2" x2="12.01" y2="17.2"/>',
  volumeOn:
    '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  volumeOff:
    '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>',
  close:
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  eye:
    '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  reset:
    '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>',
  check:
    '<polyline points="20 6 9 17 4 12"/>',
  shield:
    '<path d="M12 2l7 3v6c0 5-3 8.8-7 11-4-2.2-7-6-7-11V5l7-3Z"/><polyline points="9 12 11 14 15 10"/>',
  headphones:
    '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3v5Z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3v5Z"/>',
  laser:
    '<line x1="2" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="3" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="21"/>',
  target:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  play:
    '<polygon points="6 4 20 12 6 20 6 4"/>',
  arrowRight:
    '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  chevronLeft:
    '<polyline points="15 18 9 12 15 6"/>',
  chevronRight:
    '<polyline points="9 18 15 12 9 6"/>',
  trash:
    '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  spark:
    '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  database:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>',
  syringe:
    '<path d="M18 2l4 4"/><path d="M17 7l3-3"/><path d="M19 9L8.7 19.3a2 2 0 0 1-2.8 0l-1.2-1.2a2 2 0 0 1 0-2.8L15 5"/><path d="M9 11l4 4"/><path d="M12 8l4 4"/><path d="M5 19l-3 3"/>',
  timer:
    '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/><path d="M12 2v3"/>',
  trophy:
    '<path d="M6 9H4a2 2 0 0 1-2-2V5h4"/><path d="M18 9h2a2 2 0 0 0 2-2V5h-4"/><path d="M6 4h12v6a6 6 0 0 1-12 0V4Z"/><path d="M12 16v5"/><path d="M8 21h8"/>',
  layers:
    '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
  sliders:
    '<line x1="21" y1="4" x2="14" y2="4"/><line x1="10" y1="4" x2="3" y2="4"/><line x1="21" y1="12" x2="12" y2="12"/><line x1="8" y1="12" x2="3" y2="12"/><line x1="21" y1="20" x2="16" y2="20"/><line x1="12" y1="20" x2="3" y2="20"/><line x1="14" y1="2" x2="14" y2="6"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="16" y1="18" x2="16" y2="22"/>',
  alert:
    '<path d="M10.3 3.8L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17.2" x2="12.01" y2="17.2"/>',
};

export function icon(name, cls = 'ui-ico') {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(ICONS, name)) {
    return '';
  }
  const className = typeof cls === 'string' && cls.trim() ? ` class="${escAttr(cls.trim())}"` : '';
  return `<svg${className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

// MRITissueTable.js — Quantitative MRI relaxometry table for 1.5T and 3.0T

export const TISSUE_IDS = {
  AIR: 0,
  CSF: 1,
  GM: 2,
  WM: 3,
  FAT: 4,
  MUSCLE: 5,
  SKIN: 6,
  BONE_CORTICAL: 7,
  MARROW: 8,
  VITREOUS: 9,
  BLOOD: 10,
  DEEP_GM: 11,
  LENS: 12,
};

// Relaxometry values (T1/T2/T2* in ms, PD normalized 0..1, chemical shift in ppm)
export const MRI_TISSUE_TABLE = [
  { id: 0,  key: 'AIR',           label: 'Aire',                  pd: 0.00, t1_15T: 1,    t1_3T: 1,    t2: 1,    t2s_15T: 1,    t2s_3T: 1,    csPpm: 0.0,  isFat: false },
  { id: 1,  key: 'CSF',           label: 'LCR',                   pd: 1.00, t1_15T: 4000, t1_3T: 4300, t2: 2000, t2s_15T: 1500, t2s_3T: 1200, csPpm: 0.0,  isFat: false },
  { id: 2,  key: 'GM',            label: 'Sustancia gris',        pd: 0.82, t1_15T: 1100, t1_3T: 1600, t2: 95,   t2s_15T: 70,   t2s_3T: 55,   csPpm: 0.0,  isFat: false },
  { id: 3,  key: 'WM',            label: 'Sustancia blanca',      pd: 0.68, t1_15T: 760,  t1_3T: 1080, t2: 75,   t2s_15T: 60,   t2s_3T: 48,   csPpm: 0.0,  isFat: false },
  { id: 4,  key: 'FAT',           label: 'Grasa',                 pd: 0.95, t1_15T: 260,  t1_3T: 370,  t2: 85,   t2s_15T: 60,   t2s_3T: 45,   csPpm: -3.4, isFat: true },
  { id: 5,  key: 'MUSCLE',        label: 'Músculo',               pd: 0.72, t1_15T: 1000, t1_3T: 1420, t2: 45,   t2s_15T: 30,   t2s_3T: 25,   csPpm: 0.0,  isFat: false },
  { id: 6,  key: 'SKIN',          label: 'Piel / Escalpe',        pd: 0.70, t1_15T: 600,  t1_3T: 850,  t2: 50,   t2s_15T: 35,   t2s_3T: 28,   csPpm: 0.0,  isFat: false },
  { id: 7,  key: 'BONE_CORTICAL', label: 'Hueso cortical',        pd: 0.05, t1_15T: 1000, t1_3T: 1200, t2: 1,    t2s_15T: 0.5,  t2s_3T: 0.4,  csPpm: 0.0,  isFat: false },
  { id: 8,  key: 'MARROW',        label: 'Médula ósea (diploe)',  pd: 0.90, t1_15T: 370,  t1_3T: 550,  t2: 80,   t2s_15T: 40,   t2s_3T: 30,   csPpm: -3.4, isFat: true },
  { id: 9,  key: 'VITREOUS',      label: 'Humor vítreo',          pd: 0.98, t1_15T: 3800, t1_3T: 4100, t2: 1500, t2s_15T: 1000, t2s_3T: 800,  csPpm: 0.0,  isFat: false },
  { id: 10, key: 'BLOOD',         label: 'Sangre / Seno venoso',  pd: 0.85, t1_15T: 1200, t1_3T: 1650, t2: 250,  t2s_15T: 50,   t2s_3T: 30,   csPpm: 0.0,  isFat: false },
  { id: 11, key: 'DEEP_GM',       label: 'Núcleos profundos',     pd: 0.78, t1_15T: 1000, t1_3T: 1400, t2: 80,   t2s_15T: 50,   t2s_3T: 40,   csPpm: 0.0,  isFat: false },
  { id: 12, key: 'LENS',          label: 'Cristalino',            pd: 0.60, t1_15T: 900,  t1_3T: 1100, t2: 40,   t2s_15T: 30,   t2s_3T: 25,   csPpm: 0.0,  isFat: false },
];

export function getTissueT1(tissue, b0 = 1.5) {
  if (!tissue) return 1000;
  return Number(b0) >= 2.2 ? tissue.t1_3T : tissue.t1_15T;
}

export function getTissueT2Star(tissue, b0 = 1.5) {
  if (!tissue) return 50;
  return Number(b0) >= 2.2 ? tissue.t2s_3T : tissue.t2s_15T;
}

export function getTissueByKey(key) {
  return MRI_TISSUE_TABLE.find((t) => t.key === key) || MRI_TISSUE_TABLE[0];
}

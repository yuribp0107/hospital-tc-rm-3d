// MRISignalEngine.js — Steady-state MRI pulse sequence equations & signal LUT builder
import { MRI_TISSUE_TABLE, getTissueT1, getTissueT2Star } from './MRITissueTable.js';

export const SEQUENCE_FAMILIES = [
  'SE',
  'TSE',
  'SSFSE',
  'IRSE',
  'IRTSE',
  'FLAIR',
  'STIR',
  'GRE',
  'BSSFP',
];

export function nullInversionTimeMs(t1Ms, trMs = 9000) {
  const t1 = Math.max(10, Number(t1Ms) || 1000);
  const tr = Math.max(t1 * 0.25, Number(trMs) || 9000);
  const denom = 1 + Math.exp(-tr / t1);
  return Math.max(10, t1 * Math.log(2 / denom));
}

export function computeTissueSignal(tissue, protocol = {}, b0 = 1.5) {
  if (!tissue || tissue.pd <= 0) return 0;

  const family = String(protocol.family || 'SE').toUpperCase();
  const T1 = Math.max(1, getTissueT1(tissue, b0));
  const T2 = Math.max(0.5, tissue.t2 || 50);
  const T2s = Math.max(0.2, getTissueT2Star(tissue, b0));

  const tr = Math.max(1, Number(protocol.tr) || 1000);
  const te = Math.max(0.1, Number(protocol.teEff ?? protocol.te) || 15);
  const ti = Math.max(0, Number(protocol.ti) || 0);
  const flipDeg = Math.max(1, Math.min(180, Number(protocol.flipDeg) || 90));
  const etl = Math.max(1, Number(protocol.etl) || 1);

  const E1 = Math.exp(-tr / T1);
  const E2 = Math.exp(-tr / T2);
  const decayT2 = Math.exp(-te / T2);
  const decayT2s = Math.exp(-te / T2s);

  let sig = 0;
  switch (family) {
    case 'SE':
    case 'TSE':
    case 'SSFSE': {
      const recovery = Math.max(0, 1 - 2 * Math.exp(-Math.max(0, tr - te * 0.5) / T1) + E1);
      sig = tissue.pd * recovery * decayT2;
      if ((family === 'TSE' || family === 'SSFSE') && etl >= 4 && tissue.isFat) {
        sig *= 1.15; // J-coupling bright fat on fast spin echo trains
      }
      break;
    }
    case 'IRSE':
    case 'IRTSE':
    case 'FLAIR':
    case 'STIR': {
      // Magnitude inversion recovery reconstruction: |1 - 2*exp(-TI/T1) + exp(-TR/T1)|
      const irFactor = Math.abs(1 - 2 * Math.exp(-ti / T1) + E1);
      sig = tissue.pd * irFactor * decayT2;
      if ((family === 'IRTSE' || family === 'FLAIR') && etl >= 4 && tissue.isFat) {
        sig *= 1.1;
      }
      break;
    }
    case 'GRE': {
      const a = (flipDeg * Math.PI) / 180;
      const denom = Math.max(1e-6, 1 - Math.cos(a) * E1);
      sig = tissue.pd * ((Math.sin(a) * (1 - E1)) / denom) * decayT2s;
      break;
    }
    case 'BSSFP': {
      const a = (flipDeg * Math.PI) / 180;
      const denom = Math.max(1e-6, 1 - (E1 - E2) * Math.cos(a) - E1 * E2);
      sig = tissue.pd * ((Math.sin(a) * (1 - E1)) / denom) * decayT2;
      break;
    }
    default: {
      const recovery = Math.max(0, 1 - E1);
      sig = tissue.pd * recovery * decayT2;
      break;
    }
  }

  return Number.isFinite(sig) ? Math.max(0, sig) : 0;
}

export function buildSignalLUT(protocol = {}, b0 = 1.5, tissueTable = MRI_TISSUE_TABLE) {
  const count = tissueTable.length;
  const waterLut = new Float32Array(count);
  const fatLut = new Float32Array(count);
  const combinedLut = new Float32Array(count);

  const fatSat = String(protocol.fatSat || 'NONE').toUpperCase();
  const fatAtten = fatSat === 'SPAIR' ? 0.08 : (fatSat === 'CHESS' ? 0.15 : 1.0);

  for (let i = 0; i < count; i++) {
    const t = tissueTable[i];
    const base = computeTissueSignal(t, protocol, b0);
    if (t.isFat) {
      fatLut[i] = base * fatAtten;
      waterLut[i] = 0;
    } else {
      waterLut[i] = base;
      fatLut[i] = 0;
    }
    combinedLut[i] = waterLut[i] + fatLut[i];
  }

  return { waterLut, fatLut, combinedLut };
}

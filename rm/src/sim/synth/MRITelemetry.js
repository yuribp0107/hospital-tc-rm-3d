// MRITelemetry.js — Real-time MRI physics trade-offs (Voxel, Rel. SNR, TA, SAR, B1+rms, IEC warnings)
import { getTissueT1, TISSUE_IDS, MRI_TISSUE_TABLE } from './MRITissueTable.js';
import { nullInversionTimeMs } from './MRISignalEngine.js';
import { describeObliquity } from './MRIGeometry.js';

const BASELINE = {
  b0: 1.5,
  fovReadMm: 200,
  fovPhaseMm: 200,
  matrixRead: 128,
  matrixPhase: 129,
  thicknessMm: 5.0,
  nex: 1,
  bwHzPx: 250,
};

const V_REF = (BASELINE.fovReadMm / BASELINE.matrixRead) * (BASELINE.fovPhaseMm / BASELINE.matrixPhase) * BASELINE.thicknessMm;

// Typical adult head envelope extents along LPS cardinal directions (mm)
const HEAD_EXTENT_MM = {
  RL: 162,
  AP: 204,
  HF: 215,
};

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function computeTelemetry(protocol = {}, prescription = {}, b0 = 1.5) {
  const fieldB0 = Number(b0) >= 2.2 ? 3.0 : 1.5;
  const family = String(protocol.family || 'SE').toUpperCase();

  const fovReadMm = Math.max(40, Number(prescription.fovReadMm ?? protocol.fovReadMm) || 230);
  const fovPhaseMm = Math.max(40, Number(prescription.fovPhaseMm ?? protocol.fovPhaseMm) || 230);
  const matrixRead = Math.max(32, Math.round(Number(protocol.matrixRead) || 128));
  const matrixPhase = Math.max(32, Math.round(Number(protocol.matrixPhase) || 128));
  const slices = Math.max(1, Math.round(Number(prescription.slices ?? protocol.slices) || 1));
  const thicknessMm = Math.max(0.5, Number(prescription.thicknessMm ?? protocol.thicknessMm) || 5.0);

  const tr = Math.max(1, Number(protocol.tr) || 1000);
  const te = Math.max(0.1, Number(protocol.teEff ?? protocol.te) || 15);
  const ti = Math.max(0, Number(protocol.ti) || 0);
  const flipDeg = Math.max(1, Math.min(180, Number(protocol.flipDeg) || 90));
  const etl = Math.max(1, Math.round(Number(protocol.etl) || 1));
  const esp = Math.max(2, Number(protocol.esp) || (family === 'SE' || family === 'IRSE' ? te : 9));
  const nex = Math.max(1, Number(protocol.nex) || 1);
  const bwHzPx = Math.max(20, Number(protocol.bwHzPx) || BASELINE.bwHzPx);

  const phaseOversampling = Boolean(protocol.phaseOversampling);
  const osFactor = phaseOversampling ? 2.0 : 1.0;
  const halfFourier = Boolean(protocol.halfFourier);
  const pfFactor = halfFourier ? 0.625 : 1.0;
  const parallelR = Math.max(1, Math.min(4, Number(protocol.parallelR) || 1));
  const gFactor = parallelR > 1 ? 1 + 0.1 * (parallelR - 1) : 1.0;

  // Voxel dimensions & volume
  const dx = fovReadMm / matrixRead;
  const dy = fovPhaseMm / matrixPhase;
  const dz = thicknessMm;
  const voxelMm3 = dx * dy * dz;

  // Relative SNR calibrated to Corsmed baseline (200x200, 128x129, 5mm, 1.5T -> 100%; 230x230 -> 132%)
  const bwTerm = BASELINE.bwHzPx / bwHzPx;
  const snrRelPct =
    100 *
    (fieldB0 / BASELINE.b0) *
    (voxelMm3 / V_REF) *
    Math.sqrt(
      ((matrixRead * matrixPhase) / (BASELINE.matrixRead * BASELINE.matrixPhase)) *
        nex *
        osFactor *
        pfFactor *
        bwTerm /
        (parallelR * gFactor * gFactor)
    );

  // Interleaved multi-slice scheduling per TR
  let effectiveEtl = etl;
  let slicesPerTr = 1;
  if (family === 'GRE' || family === 'BSSFP') {
    slicesPerTr = 1;
    effectiveEtl = 1;
  } else if (family === 'SSFSE') {
    slicesPerTr = 1;
    effectiveEtl = Math.max(1, Math.ceil(matrixPhase * pfFactor));
  } else if (family === 'SE') {
    const slotMs = te + 20;
    slicesPerTr = Math.max(1, Math.floor(tr / slotMs));
    effectiveEtl = 1;
  } else if (family === 'TSE') {
    const slotMs = etl * esp + 20;
    slicesPerTr = Math.max(1, Math.floor(tr / slotMs));
  } else {
    // IRSE, IRTSE, FLAIR, STIR
    const invOverhead = ti > 0 ? Math.min(ti * 0.12, 140) : 0;
    const slotMs = etl * esp + 30 + invOverhead;
    slicesPerTr = Math.max(1, Math.floor(tr / slotMs));
  }

  const concatenations = slices === 1 ? 1 : Math.ceil(slices / slicesPerTr);
  const peLines = Math.ceil(matrixPhase * osFactor * pfFactor);
  const taSec = (tr / 1000) * (peLines / Math.max(1, effectiveEtl)) * (nex / parallelR) * concatenations;

  // RF power estimation (calibrated to Corsmed: FLAIR 1sl -> 0.27 uT / 0.006 W/kg; SE 1sl -> 0.32 uT / 0.009 W/kg)
  let sumAlpha2 = flipDeg * flipDeg;
  if (family === 'SE') {
    sumAlpha2 = 90 * 90 + 180 * 180;
  } else if (family === 'TSE' || family === 'SSFSE') {
    sumAlpha2 = 90 * 90 + effectiveEtl * 180 * 180;
  } else if (family === 'IRSE') {
    sumAlpha2 = 180 * 180 + 90 * 90 + 180 * 180;
  } else if (family === 'FLAIR' || family === 'STIR' || family === 'IRTSE') {
    sumAlpha2 = 180 * 180 + 90 * 90 + effectiveEtl * 180 * 180;
  }
  if (protocol.fatSat === 'SPAIR' || protocol.fatSat === 'CHESS') {
    sumAlpha2 += 110 * 110;
  }

  const rfSlicesPerTr = Math.max(1, Math.ceil(slices / concatenations));
  const b1rmsUT = 0.095 * Math.sqrt((rfSlicesPerTr * sumAlpha2) / tr);
  const sarWkg = 0.085 * Math.pow(fieldB0 / 1.5, 2) * b1rmsUT * b1rmsUT;

  const iecMode = sarWkg <= 3.2 ? 'NORMAL' : (sarWkg <= 4.0 ? 'FIRST_LEVEL' : 'BLOCKED');

  // Plane orientation description
  const orientationInfo = prescription?.n
    ? describeObliquity(prescription)
    : { label: String(prescription?.plane || 'TRA'), primaryPlane: String(prescription?.plane || 'TRA') };

  // Clinical warnings
  const warnings = [];
  const foldover = String(prescription?.foldover || 'RL').toUpperCase();
  const minHeadMm = HEAD_EXTENT_MM[foldover] || 165;
  if (!phaseOversampling && fovPhaseMm < minHeadMm) {
    warnings.push({
      level: 'warn',
      code: 'ALIASING',
      message: `FOV de fase (${Math.round(fovPhaseMm)} mm en ${foldover}) menor que el diámetro cefálico (~${minHeadMm} mm): riesgo de plegamiento (aliasing).`,
    });
  }

  if (iecMode === 'FIRST_LEVEL') {
    warnings.push({
      level: 'warn',
      code: 'SAR_FIRST_LEVEL',
      message: `SAR ${sarWkg.toFixed(2)} W/kg supera Modo Normal (3,2 W/kg): operando en Primer Nivel Controlado IEC.`,
    });
  } else if (iecMode === 'BLOCKED') {
    warnings.push({
      level: 'danger',
      code: 'SAR_BLOCKED',
      message: `SAR ${sarWkg.toFixed(2)} W/kg excede el límite IEC de cabeza (4,0 W/kg): reduce cortes, ETL o pasa a 1,5 T.`,
    });
  }

  if (family === 'FLAIR') {
    const csfT1 = getTissueT1(MRI_TISSUE_TABLE[TISSUE_IDS.CSF], fieldB0);
    const idealTi = Math.round(nullInversionTimeMs(csfT1, tr));
    if (Math.abs(ti - idealTi) > 450) {
      warnings.push({
        level: 'info',
        code: 'TI_FLAIR',
        message: `TI actual (${Math.round(ti)} ms) alejado de la anulación de LCR a ${fieldB0.toFixed(1)} T (~${idealTi} ms).`,
      });
    }
  } else if (family === 'STIR') {
    const fatT1 = getTissueT1(MRI_TISSUE_TABLE[TISSUE_IDS.FAT], fieldB0);
    const idealTi = Math.round(nullInversionTimeMs(fatT1, tr));
    if (Math.abs(ti - idealTi) > 45) {
      warnings.push({
        level: 'info',
        code: 'TI_STIR',
        message: `TI actual (${Math.round(ti)} ms) alejado de la anulación de grasa a ${fieldB0.toFixed(1)} T (~${idealTi} ms).`,
      });
    }
  }

  // Rough simulation time estimate for UI display
  const simMsEst = slices * (Math.max(matrixRead, matrixPhase) > 256 ? 90 : 25);
  const simEstimateLabel = simMsEst < 15000 ? '0-1 min' : formatDuration(simMsEst / 1000);

  return {
    b0: fieldB0,
    voxelMm: [Number(dx.toFixed(2)), Number(dy.toFixed(2)), Number(dz.toFixed(2))],
    voxelLabel: `${dx.toFixed(2)} × ${dy.toFixed(2)} × ${dz.toFixed(2)} mm³`,
    voxelMm3: Number(voxelMm3.toFixed(2)),
    snrRelPct: Number(snrRelPct.toFixed(2)),
    snrRoundedPct: Math.round(snrRelPct),
    taSec: Math.round(taSec),
    taLabel: formatDuration(taSec),
    simEstimateLabel,
    slicesPerTr,
    concatenations,
    peLines,
    espMs: Number(esp.toFixed(1)),
    b1rmsUT: Number(b1rmsUT.toFixed(6)),
    b1rmsLabel: `${b1rmsUT.toFixed(2)} µT`,
    sarWkg: Number(sarWkg.toFixed(6)),
    sarLabel: `${sarWkg.toFixed(3)} W/kg`,
    iecMode,
    orientationLabel: orientationInfo.label,
    warnings,
  };
}

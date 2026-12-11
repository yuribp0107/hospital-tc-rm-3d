// MRIBrainVolumes.js — Adaptador compatible de retroceso sobre MRIVolumeMPR para Encéfalo Chris 3.0T
import { MRI_BRAIN_VOLUMES } from './MRIDatasets.js';
import {
  createVolumeFromBuffer,
  extractVolumeFromMosaicRGBA as extractMosaicMPR,
  sampleVolumeRAS,
  rotateVec3RAS,
  computePlaneBasisRAS,
  computeSequenceSignal,
  renderLocalizerPixels,
  renderObliquePixels,
  hasLoadedAnatomyVolume,
  getLoadedAnatomyVolume,
  preloadAnatomyVolumes,
  getCachedAnatomyLocalizerCanvas,
} from './MRIVolumeMPR.js';

export { rotateVec3RAS, computeSequenceSignal };

export function createBrainVolumeFromBuffer(data, meta = MRI_BRAIN_VOLUMES) {
  return createVolumeFromBuffer(data, meta);
}

export function extractVolumeFromMosaicRGBA(rgba, width, height, meta = MRI_BRAIN_VOLUMES) {
  return extractMosaicMPR(rgba, width, height, meta);
}

export function sampleBrainVolumeRAS(vol, xRas, yRas, zRas) {
  return sampleVolumeRAS(vol, xRas, yRas, zRas);
}

export function computeBrainPlaneBasis(planeMode = 'AXIAL', sagAngleDeg = 0, corAngleDeg = 0, axAngleDeg = 0) {
  return computePlaneBasisRAS(planeMode, sagAngleDeg, corAngleDeg, axAngleDeg);
}

export function renderBrainLocalizerPixels(
  vol,
  planeKey = 'AX',
  slicePosMm = 0,
  width = 220,
  height = 220,
  fovMm = MRI_BRAIN_VOLUMES.localizerFovMm
) {
  return renderLocalizerPixels(vol, planeKey, slicePosMm, width, height, fovMm);
}

export function renderBrainObliquePixels({
  t1Vol,
  t2Vol,
  planeMode = 'AXIAL',
  sagAngleDeg = 0,
  corAngleDeg = 0,
  axAngleDeg = 0,
  centerNorm = { x: 0.5, y: 0.5, z: 0.5 },
  spanUMm = 220,
  spanVMm = 200,
  phaseAlongU = true,
  sequenceType = 'T2 TSE',
  enableWrap = false,
  sliceOffsetMm = 0,
  width = 210,
  height = 210,
  fovLocalizerMm = MRI_BRAIN_VOLUMES.localizerFovMm,
} = {}) {
  const vol1 = t1Vol || t2Vol;
  const vol2 = t2Vol || t1Vol;
  return renderObliquePixels({
    vol1,
    vol2,
    planeMode,
    sagAngleDeg,
    corAngleDeg,
    axAngleDeg,
    centerNorm,
    spanUMm,
    spanVMm,
    phaseAlongU,
    sequenceType,
    enableWrap,
    sliceOffsetMm,
    width,
    height,
    fovLocalizerMm,
  });
}

export function hasLoadedBrainVolume(key = 't1') {
  return hasLoadedAnatomyVolume('brain', key);
}

export function getLoadedBrainVolume(key = 't1') {
  return getLoadedAnatomyVolume('brain', key);
}

export function preloadBrainVolumes(onLoad) {
  const cb = typeof onLoad === 'function' ? (_anat, key, vol) => onLoad(key, vol) : undefined;
  preloadAnatomyVolumes('brain', cb);
}

export function getCachedBrainLocalizerCanvas(planeKey, sliceIdx, slicePosMm, renderSize = 220) {
  return getCachedAnatomyLocalizerCanvas('brain', planeKey, sliceIdx, slicePosMm, renderSize);
}

// synth.worker.js — Module Web Worker baking 3D brain phantom and synthesizing k-space MRI series
import { buildBrainPhantom } from './MRIBrainPhantom.js';
import { MRI_TISSUE_TABLE } from './MRITissueTable.js';
import { synthesizeSeries } from './MRIKSpaceReconstructor.js';

let phantom = null;
let cancelledJobId = null;

self.onmessage = (evt) => {
  const msg = evt?.data;
  if (!msg || !msg.type) return;

  if (msg.type === 'init') {
    const t0 = performance.now();
    try {
      phantom = buildBrainPhantom({
        voxelMm: msg.voxelMm || 1.2,
        seed: msg.seed ?? 1337,
        onProgress: (progress) => {
          self.postMessage({ type: 'init_progress', progress });
        },
      });
      const bakeMs = Math.round(performance.now() - t0);
      self.postMessage({
        type: 'ready',
        dims: phantom.dims,
        voxelMm: phantom.voxelMm,
        bakeMs,
      });
    } catch (err) {
      self.postMessage({
        type: 'init_error',
        error: err?.message || String(err),
      });
    }
    return;
  }

  if (msg.type === 'cancel') {
    cancelledJobId = msg.jobId || null;
    return;
  }

  if (msg.type === 'acquire') {
    const jobId = msg.jobId;
    if (!phantom) {
      self.postMessage({ type: 'error', jobId, error: 'Fantoma cerebral 3D aún no inicializado.' });
      return;
    }

    try {
      const result = synthesizeSeries({
        phantom,
        tissueTable: MRI_TISSUE_TABLE,
        protocol: msg.protocol,
        prescription: msg.prescription,
        b0: msg.b0 ?? 1.5,
        displayN: msg.displayN ?? 256,
        seed: msg.seed ?? 42,
        onSlice: (slice, total) => {
          if (cancelledJobId === jobId) {
            throw new Error('CANCELLED');
          }
          self.postMessage({ type: 'progress', jobId, slice, total });
        },
      });

      const transferables = result.slices.map((s) => s.buffer);
      self.postMessage({ type: 'done', jobId, result }, transferables);
    } catch (err) {
      if (err?.message === 'CANCELLED') {
        self.postMessage({ type: 'cancelled', jobId });
      } else {
        self.postMessage({ type: 'error', jobId, error: err?.message || String(err) });
      }
    }
  }
};

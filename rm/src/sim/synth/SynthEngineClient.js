// SynthEngineClient.js — Promise wrapper over synth.worker.js with real Chris 3.0T phantom & main-thread fallback
import { buildBrainPhantom, loadBrainPhantomFromUrl } from './MRIBrainPhantom.js';
import { MRI_TISSUE_TABLE } from './MRITissueTable.js';
import { getSlicePlanes } from './MRIGeometry.js';
import { buildSignalLUT } from './MRISignalEngine.js';
import { computeTelemetry } from './MRITelemetry.js';
import { createRng, synthesizeSlice, computeAutoWindow } from './MRIKSpaceReconstructor.js';

const DEFAULT_REAL_PHANTOM_URL = new URL('../../../assets/phantoms/chris_brain_labels.bin.gz', import.meta.url).href;

export class SynthEngineClient {
  constructor({ forceFallback = false } = {}) {
    this._forceFallback = Boolean(forceFallback);
    this._worker = null;
    this._ready = false;
    this._initPromise = null;
    this._fallbackPhantom = null;
    this._nextJobId = 1;
    this._pendingJobs = new Map();
    this._cancelledJobs = new Set();
  }

  get isReady() {
    return this._ready;
  }

  get usingWorker() {
    return Boolean(this._worker);
  }

  init({ mode = 'real', phantomUrl = DEFAULT_REAL_PHANTOM_URL, voxelMm = 1.2, seed = 1337, onProgress } = {}) {
    if (this._initPromise) return this._initPromise;

    this._initPromise = new Promise((resolve, reject) => {
      const canUseWorker = !this._forceFallback && typeof Worker !== 'undefined';
      if (canUseWorker) {
        try {
          const worker = new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' });
          this._worker = worker;

          const onMessage = (evt) => {
            const msg = evt?.data;
            if (!msg) return;

            if (msg.type === 'init_progress') {
              onProgress?.(msg.progress);
            } else if (msg.type === 'ready') {
              this._ready = true;
              resolve({
                dims: msg.dims,
                voxelMm: msg.voxelMm,
                source: msg.source || 'procedural',
                bakeMs: msg.bakeMs,
                worker: true,
              });
            } else if (msg.type === 'init_error') {
              this._fallbackToMainThread({ mode, phantomUrl, voxelMm, seed, onProgress }).then(resolve, reject);
            } else if (msg.type === 'progress') {
              const job = this._pendingJobs.get(msg.jobId);
              job?.onProgress?.(msg.slice, msg.total);
            } else if (msg.type === 'done') {
              const job = this._pendingJobs.get(msg.jobId);
              if (job) {
                this._pendingJobs.delete(msg.jobId);
                job.resolve(msg.result);
              }
            } else if (msg.type === 'cancelled') {
              const job = this._pendingJobs.get(msg.jobId);
              if (job) {
                this._pendingJobs.delete(msg.jobId);
                job.reject(new Error('CANCELLED'));
              }
            } else if (msg.type === 'error') {
              const job = this._pendingJobs.get(msg.jobId);
              if (job) {
                this._pendingJobs.delete(msg.jobId);
                job.reject(new Error(msg.error || 'Worker acquisition error'));
              }
            }
          };

          worker.onmessage = onMessage;
          worker.onerror = () => {
            if (!this._ready) {
              this._worker?.terminate?.();
              this._worker = null;
              this._fallbackToMainThread({ mode, phantomUrl, voxelMm, seed, onProgress }).then(resolve, reject);
            }
          };

          worker.postMessage({ type: 'init', mode, phantomUrl, voxelMm, seed });
          return;
        } catch (_) {
          this._worker = null;
        }
      }

      this._fallbackToMainThread({ mode, phantomUrl, voxelMm, seed, onProgress }).then(resolve, reject);
    });

    return this._initPromise;
  }

  async reinit(options = {}) {
    this.dispose();
    return this.init(options);
  }

  async _fallbackToMainThread({ mode, phantomUrl, voxelMm, seed, onProgress }) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._fallbackPhantom = null;
    if (mode !== 'procedural' && phantomUrl) {
      try {
        this._fallbackPhantom = await loadBrainPhantomFromUrl(phantomUrl, { onProgress });
      } catch (_) {
        this._fallbackPhantom = null;
      }
    }
    if (!this._fallbackPhantom) {
      this._fallbackPhantom = buildBrainPhantom({ voxelMm, seed, onProgress });
      this._fallbackPhantom.source = 'procedural';
    }
    const bakeMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    this._ready = true;
    return {
      dims: this._fallbackPhantom.dims,
      voxelMm: this._fallbackPhantom.voxelMm,
      source: this._fallbackPhantom.source || 'procedural',
      bakeMs,
      worker: false,
    };
  }

  async acquire({ protocol, prescription, b0 = 1.5, displayN = 256, seed = 42, onProgress } = {}) {
    if (!this._ready) {
      await this.init();
    }

    const jobId = `job_${this._nextJobId++}`;
    if (this._worker) {
      return new Promise((resolve, reject) => {
        this._pendingJobs.set(jobId, { resolve, reject, onProgress });
        this._worker.postMessage({
          type: 'acquire',
          jobId,
          protocol,
          prescription,
          b0,
          displayN,
          seed,
        });
      });
    }

    const phantom = this._fallbackPhantom;
    const lut = buildSignalLUT(protocol, b0, MRI_TISSUE_TABLE);
    const telemetry = computeTelemetry(protocol, prescription, b0);
    const planes = getSlicePlanes(prescription);
    const slices = [];

    for (let i = 0; i < planes.length; i++) {
      if (this._cancelledJobs.has(jobId)) {
        this._cancelledJobs.delete(jobId);
        throw new Error('CANCELLED');
      }
      const sliceRng = createRng((seed + i * 7919) >>> 0);
      const buf = synthesizeSlice({
        phantom,
        lut,
        slicePlane: planes[i],
        protocol,
        b0,
        displayN,
        snrRelPct: telemetry.snrRelPct,
        rng: sliceRng,
      });
      slices.push(buf);
      onProgress?.(i + 1, planes.length);
      if (i + 1 < planes.length) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const centerIdx = Math.floor(slices.length / 2);
    return {
      slices,
      displayN,
      planes,
      telemetry,
      autoWindow: computeAutoWindow(slices[centerIdx] || slices[0]),
      b0: Number(b0) >= 2.2 ? 3.0 : 1.5,
      timestamp: new Date().toISOString(),
    };
  }

  cancelAll() {
    for (const [jobId, job] of this._pendingJobs.entries()) {
      this._worker?.postMessage({ type: 'cancel', jobId });
      this._cancelledJobs.add(jobId);
      job.reject(new Error('CANCELLED'));
    }
    this._pendingJobs.clear();
  }

  dispose() {
    this.cancelAll();
    this._worker?.terminate?.();
    this._worker = null;
    this._fallbackPhantom = null;
    this._ready = false;
    this._initPromise = null;
  }
}

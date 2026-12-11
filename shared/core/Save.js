// Save.js — persistencia unificada v2 (TC, RM PosiCoil, RM Planificador y Rayos X) en localStorage
import { STORAGE_KEY, SCHEMA_VERSION } from './constants.js';

const KEY = STORAGE_KEY;
const VALID_DIFFICULTIES = new Set(['free', 'residente', 'urgencia']);

const DEFAULT_PREFS = () => ({
  cameraPreset: 'standard',
  lightingPreset: 'clinical_day',
  hudCompact: false,
  difficulty: 'free',
  labCoat: false,
  muted: false,
});

const DEFAULT_DATA = () => ({
  schemaVersion: SCHEMA_VERSION,
  coins: 0,
  xp: 0,
  bestScores: {}, // { [caseId]: { score, stars } }
  completed: [],
  bestStreak: 0,
  shiftRuns: 0,
  mriPosScores: {}, // { [caseId]: { score, stars } }
  mriPosCompleted: [],
  mriPlanScores: {}, // { [caseId]: { score, stars } }
  mriPlanCompleted: [],
  rxScores: {}, // { [caseId]: { score, stars, pct } }
  rxCompleted: [],
  uiPlugins: {
    enabled: {},
    prefs: DEFAULT_PREFS(),
  },
});

function isPlainObject(val) {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

export const RANKS = [
  { minXp: 0, title: 'Estudiante' },
  { minXp: 1500, title: 'Residente' },
  { minXp: 3500, title: 'Tecnólogo TC' },
  { minXp: 6500, title: 'Especialista TC' },
  { minXp: 10500, title: 'Jefe de Radiología' },
];

export class Save {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage || null;
    this.data = this._load();
  }

  _load() {
    try {
      if (!this.storage || typeof this.storage.getItem !== 'function') {
        return DEFAULT_DATA();
      }
      const raw = this.storage.getItem(KEY);
      if (!raw) return DEFAULT_DATA();
      const parsed = JSON.parse(raw);
      if (!isPlainObject(parsed)) return DEFAULT_DATA();

      const rawPlugins = isPlainObject(parsed.uiPlugins) ? parsed.uiPlugins : {};
      const rawEnabled = isPlainObject(rawPlugins.enabled) ? rawPlugins.enabled : {};
      const rawPrefs = isPlainObject(rawPlugins.prefs) ? rawPlugins.prefs : {};
      const defaultPrefs = DEFAULT_PREFS();

      const enabled = {};
      for (const [k, v] of Object.entries(rawEnabled)) {
        if (typeof v === 'boolean') enabled[k] = v;
      }

      const rawDifficulty = typeof rawPrefs.difficulty === 'string' ? rawPrefs.difficulty.trim() : '';

      return {
        schemaVersion: SCHEMA_VERSION,
        coins: Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
        xp: Number.isFinite(parsed.xp) ? Math.max(0, Math.floor(parsed.xp)) : 0,
        bestScores: isPlainObject(parsed.bestScores) ? parsed.bestScores : {},
        completed: Array.isArray(parsed.completed) ? parsed.completed : [],
        bestStreak: Number.isFinite(parsed.bestStreak) ? Math.max(0, Math.floor(parsed.bestStreak)) : 0,
        shiftRuns: Number.isFinite(parsed.shiftRuns) ? Math.max(0, Math.floor(parsed.shiftRuns)) : 0,
        mriPosScores: isPlainObject(parsed.mriPosScores) ? parsed.mriPosScores : {},
        mriPosCompleted: Array.isArray(parsed.mriPosCompleted) ? parsed.mriPosCompleted : [],
        mriPlanScores: isPlainObject(parsed.mriPlanScores) ? parsed.mriPlanScores : {},
        mriPlanCompleted: Array.isArray(parsed.mriPlanCompleted) ? parsed.mriPlanCompleted : [],
        rxScores: isPlainObject(parsed.rxScores) ? parsed.rxScores : {},
        rxCompleted: Array.isArray(parsed.rxCompleted) ? parsed.rxCompleted : [],
        uiPlugins: {
          enabled,
          prefs: {
            cameraPreset: typeof rawPrefs.cameraPreset === 'string' && rawPrefs.cameraPreset.trim()
              ? rawPrefs.cameraPreset.trim()
              : defaultPrefs.cameraPreset,
            lightingPreset: typeof rawPrefs.lightingPreset === 'string' && rawPrefs.lightingPreset.trim()
              ? rawPrefs.lightingPreset.trim()
              : defaultPrefs.lightingPreset,
            hudCompact: typeof rawPrefs.hudCompact === 'boolean'
              ? rawPrefs.hudCompact
              : defaultPrefs.hudCompact,
            difficulty: VALID_DIFFICULTIES.has(rawDifficulty)
              ? rawDifficulty
              : defaultPrefs.difficulty,
            labCoat: typeof rawPrefs.labCoat === 'boolean'
              ? rawPrefs.labCoat
              : defaultPrefs.labCoat,
            muted: typeof rawPrefs.muted === 'boolean'
              ? rawPrefs.muted
              : defaultPrefs.muted,
          },
        },
      };
    } catch (_) {
      return DEFAULT_DATA();
    }
  }

  _persist() {
    try {
      if (!this.storage || typeof this.storage.setItem !== 'function') return;
      this.data.schemaVersion = SCHEMA_VERSION;
      this.storage.setItem(KEY, JSON.stringify(this.data));
    } catch (_) {}
  }

  reload() {
    this.data = this._load();
    return this.data;
  }

  addCoins(n) {
    const v = Math.max(0, Math.round(n || 0));
    this.data.coins += v;
    this._persist();
    return this.data.coins;
  }

  addXp(n) {
    const v = Math.max(0, Math.round(n || 0));
    this.data.xp += v;
    this._persist();
    return this.data.xp;
  }

  getRank() {
    let rank = RANKS[0].title;
    for (const r of RANKS) {
      if (this.data.xp >= r.minXp) rank = r.title;
    }
    return rank;
  }

  getBest(caseId) {
    return this.data.bestScores[caseId] || null;
  }

  getCompletedCount() {
    return this.data.completed.length;
  }

  recordShiftRun() {
    this.data.shiftRuns += 1;
    this._persist();
    return this.data.shiftRuns;
  }

  recordStreak(streak) {
    const s = Math.max(0, Math.floor(streak || 0));
    const isNewBest = s > this.data.bestStreak;
    if (isNewBest) {
      this.data.bestStreak = s;
      this._persist();
    }
    return isNewBest;
  }

  submitCaseResult(caseId, score, stars) {
    const prev = this.data.bestScores[caseId];
    const isNewRecord = !prev || score > prev.score;
    this.data.bestScores[caseId] = {
      score: prev ? Math.max(prev.score, score) : score,
      stars: prev ? Math.max(prev.stars, stars) : stars,
    };
    if (!this.data.completed.includes(caseId)) {
      this.data.completed.push(caseId);
    }
    this._persist();
    return isNewRecord;
  }

  submitMRIResult(track, caseId, score, stars) {
    if (!caseId || (track !== 'posicoil' && track !== 'planificador')) {
      return false;
    }
    const scoresKey = track === 'posicoil' ? 'mriPosScores' : 'mriPlanScores';
    const completedKey = track === 'posicoil' ? 'mriPosCompleted' : 'mriPlanCompleted';

    const safeScore = Number.isFinite(Number(score)) ? Math.max(0, Math.round(Number(score))) : 0;
    const safeStars = Number.isFinite(Number(stars)) ? Math.max(0, Math.min(3, Math.round(Number(stars)))) : 0;

    const prev = this.data[scoresKey][caseId];
    const isNewRecord = !prev || safeScore > prev.score;
    this.data[scoresKey][caseId] = {
      score: prev ? Math.max(prev.score, safeScore) : safeScore,
      stars: prev ? Math.max(prev.stars, safeStars) : safeStars,
    };
    if (!this.data[completedKey].includes(caseId)) {
      this.data[completedKey].push(caseId);
    }
    this._persist();
    return isNewRecord;
  }

  getMRIBest(track, caseId) {
    if (!caseId) return null;
    if (track === 'posicoil') return this.data.mriPosScores[caseId] || null;
    if (track === 'planificador') return this.data.mriPlanScores[caseId] || null;
    return null;
  }

  submitRXResult(caseId, score, stars, pct) {
    if (!caseId || typeof caseId !== 'string') return false;
    if (!isPlainObject(this.data.rxScores)) this.data.rxScores = {};
    if (!Array.isArray(this.data.rxCompleted)) this.data.rxCompleted = [];

    const safeScore = Number.isFinite(Number(score)) ? Math.max(0, Math.round(Number(score))) : 0;
    const safeStars = Number.isFinite(Number(stars)) ? Math.max(0, Math.min(3, Math.round(Number(stars)))) : 0;
    const rawPct = pct !== undefined && pct !== null && Number.isFinite(Number(pct))
      ? Number(pct)
      : safeScore / 10;
    const safePct = Math.max(0, Math.min(100, Math.round(rawPct)));

    const prev = this.data.rxScores[caseId];
    const prevScore = Number.isFinite(Number(prev?.score)) ? Number(prev.score) : -1;
    const prevStars = Number.isFinite(Number(prev?.stars)) ? Number(prev.stars) : 0;
    const prevPct = Number.isFinite(Number(prev?.pct)) ? Number(prev.pct) : 0;

    const isNewRecord = !prev || safeScore > prevScore;
    this.data.rxScores[caseId] = {
      score: prev ? Math.max(prevScore, safeScore) : safeScore,
      stars: prev ? Math.max(prevStars, safeStars) : safeStars,
      pct: prev ? Math.max(prevPct, safePct) : safePct,
    };
    if (!this.data.rxCompleted.includes(caseId)) {
      this.data.rxCompleted.push(caseId);
    }
    this._persist();
    return isNewRecord;
  }

  getRXBest(caseId) {
    if (!caseId) return null;
    return this.data.rxScores?.[caseId] || null;
  }

  getProgressSummary({ ctTotal = 10, mriPosTotal = 14, mriPlanTotal = 19, rxTotal = 2 } = {}) {
    const ctCompleted = Array.isArray(this.data.completed) ? this.data.completed.length : 0;
    const mriPosCompleted = Array.isArray(this.data.mriPosCompleted) ? this.data.mriPosCompleted.length : 0;
    const mriPlanCompleted = Array.isArray(this.data.mriPlanCompleted) ? this.data.mriPlanCompleted.length : 0;
    const rxCompleted = Array.isArray(this.data.rxCompleted) ? this.data.rxCompleted.length : 0;

    const safeCtTotal = Math.max(0, Number(ctTotal) || 0);
    const safeMriPosTotal = Math.max(0, Number(mriPosTotal) || 0);
    const safeMriPlanTotal = Math.max(0, Number(mriPlanTotal) || 0);
    const safeRxTotal = Math.max(0, Number(rxTotal) || 0);

    const totalCompleted = ctCompleted + mriPosCompleted + mriPlanCompleted + rxCompleted;
    const totalCases = safeCtTotal + safeMriPosTotal + safeMriPlanTotal + safeRxTotal;
    const completionPct = totalCases > 0 ? Math.min(100, Math.round((totalCompleted / totalCases) * 100)) : 0;

    return {
      ctCompleted,
      ctTotal: safeCtTotal,
      mriPosCompleted,
      mriPosTotal: safeMriPosTotal,
      mriPlanCompleted,
      mriPlanTotal: safeMriPlanTotal,
      rxCompleted,
      rxTotal: safeRxTotal,
      totalCompleted,
      totalCases,
      completionPct,
    };
  }

  isPluginEnabled(pluginId, defaultEnabled = true) {
    if (!pluginId) return Boolean(defaultEnabled);
    const map = this.data.uiPlugins?.enabled;
    if (map && Object.prototype.hasOwnProperty.call(map, pluginId)) {
      return Boolean(map[pluginId]);
    }
    return Boolean(defaultEnabled);
  }

  setPluginEnabled(pluginId, enabled) {
    if (!pluginId || typeof pluginId !== 'string') return false;
    if (!isPlainObject(this.data.uiPlugins)) {
      this.data.uiPlugins = { enabled: {}, prefs: DEFAULT_PREFS() };
    }
    if (!isPlainObject(this.data.uiPlugins.enabled)) {
      this.data.uiPlugins.enabled = {};
    }
    this.data.uiPlugins.enabled[pluginId] = Boolean(enabled);
    this._persist();
    return this.data.uiPlugins.enabled[pluginId];
  }

  getPluginPrefs() {
    return {
      ...DEFAULT_PREFS(),
      ...(isPlainObject(this.data.uiPlugins?.prefs) ? this.data.uiPlugins.prefs : {}),
    };
  }

  setPluginPrefs(patch) {
    if (!isPlainObject(this.data.uiPlugins)) {
      this.data.uiPlugins = { enabled: {}, prefs: DEFAULT_PREFS() };
    }
    if (!isPlainObject(this.data.uiPlugins.prefs)) {
      this.data.uiPlugins.prefs = DEFAULT_PREFS();
    }
    if (isPlainObject(patch)) {
      if (typeof patch.cameraPreset === 'string' && patch.cameraPreset.trim()) {
        this.data.uiPlugins.prefs.cameraPreset = patch.cameraPreset.trim();
      }
      if (typeof patch.lightingPreset === 'string' && patch.lightingPreset.trim()) {
        this.data.uiPlugins.prefs.lightingPreset = patch.lightingPreset.trim();
      }
      if (typeof patch.hudCompact === 'boolean') {
        this.data.uiPlugins.prefs.hudCompact = patch.hudCompact;
      }
      if (typeof patch.difficulty === 'string' && VALID_DIFFICULTIES.has(patch.difficulty.trim())) {
        this.data.uiPlugins.prefs.difficulty = patch.difficulty.trim();
      }
      if (typeof patch.labCoat === 'boolean') {
        this.data.uiPlugins.prefs.labCoat = patch.labCoat;
      }
      if (typeof patch.muted === 'boolean') {
        this.data.uiPlugins.prefs.muted = patch.muted;
      }
      this._persist();
    }
    return this.getPluginPrefs();
  }
}

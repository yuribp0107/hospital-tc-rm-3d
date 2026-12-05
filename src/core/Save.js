// Save.js — persistencia de progreso, monedas, XP, rachas de guardia y récords en localStorage

const KEY = 'simuladorTcRoblox.v1';

const DEFAULT_DATA = () => ({
  coins: 0,
  xp: 0,
  bestScores: {}, // { [caseId]: { score, stars } }
  completed: [],
  bestStreak: 0,
  shiftRuns: 0,
});

export const RANKS = [
  { minXp: 0, title: 'Estudiante' },
  { minXp: 1500, title: 'Residente' },
  { minXp: 3500, title: 'Tecnólogo TC' },
  { minXp: 6500, title: 'Especialista TC' },
  { minXp: 10500, title: 'Jefe de Radiología' },
];

export class Save {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return DEFAULT_DATA();
      const parsed = JSON.parse(raw);
      return {
        coins: Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
        xp: Number.isFinite(parsed.xp) ? Math.max(0, Math.floor(parsed.xp)) : 0,
        bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
        completed: Array.isArray(parsed.completed) ? parsed.completed : [],
        bestStreak: Number.isFinite(parsed.bestStreak) ? Math.max(0, Math.floor(parsed.bestStreak)) : 0,
        shiftRuns: Number.isFinite(parsed.shiftRuns) ? Math.max(0, Math.floor(parsed.shiftRuns)) : 0,
      };
    } catch (_) {
      return DEFAULT_DATA();
    }
  }

  _persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (_) {}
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
}

// ProgressTrackerPlugin.js — Bitácora clínica unificada (45 casos: TC + RM + Rayos X), progreso de rango y exportación JSON
import { computeRankProgress } from '../uiPluginMath.js';
import { RANKS } from '../../core/Save.js';
import {
  CT_CATALOG,
  MRI_POS_CATALOG,
  MRI_PLAN_CATALOG,
  RX_CATALOG,
} from '../../worklist/CatalogManifest.js';
import { buildWorklistEntryUrl } from '../../worklist/ServiceWorklist.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStars(stars) {
  const n = Math.max(0, Math.min(3, Math.round(Number(stars) || 0)));
  return '⭐'.repeat(n) + '☆'.repeat(3 - n);
}

function getSafeSummary(save) {
  const ctTotal = CT_CATALOG.length;
  const mriPosTotal = MRI_POS_CATALOG.length;
  const mriPlanTotal = MRI_PLAN_CATALOG.length;
  const rxTotal = RX_CATALOG.length;
  if (typeof save?.getProgressSummary === 'function') {
    return save.getProgressSummary({ ctTotal, mriPosTotal, mriPlanTotal, rxTotal });
  }
  const d = save?.data || {};
  const ctCompleted = Array.isArray(d.completed) ? d.completed.length : 0;
  const mriPosCompleted = Array.isArray(d.mriPosCompleted) ? d.mriPosCompleted.length : 0;
  const mriPlanCompleted = Array.isArray(d.mriPlanCompleted) ? d.mriPlanCompleted.length : 0;
  const rxCompleted = Array.isArray(d.rxCompleted) ? d.rxCompleted.length : 0;
  const totalCompleted = ctCompleted + mriPosCompleted + mriPlanCompleted + rxCompleted;
  const totalCases = ctTotal + mriPosTotal + mriPlanTotal + rxTotal;
  return {
    ctCompleted,
    ctTotal,
    mriPosCompleted,
    mriPosTotal,
    mriPlanCompleted,
    mriPlanTotal,
    rxCompleted,
    rxTotal,
    totalCompleted,
    totalCases,
    completionPct: totalCases > 0 ? Math.round((totalCompleted / totalCases) * 100) : 0,
  };
}

export function createProgressTrackerPlugin() {
  let api = null;
  let enabled = true;
  let isOpen = false;
  let activeTab = 'ct'; // 'ct' | 'mri_pos' | 'mri_plan' | 'rx'

  let backdropEl = null;
  let rankBannerEl = null;
  let summaryEl = null;
  let tabsEl = null;
  let listEl = null;
  let onKeyDownBound = null;

  function openModal() {
    if (!enabled || !backdropEl) return;
    isOpen = true;
    renderContent();
    backdropEl.classList.remove('hidden');
  }

  function closeModal() {
    if (!backdropEl) return;
    isOpen = false;
    backdropEl.classList.add('hidden');
  }

  function exportReport() {
    const save = api?.save;
    const d = save?.data || {};
    const summary = getSafeSummary(save);
    const rankProgress = computeRankProgress(d.xp || 0, RANKS);

    const payload = {
      app: 'Hospital TC, RM 3.0T & Rayos X 3D',
      exportedAt: new Date().toISOString(),
      rank: rankProgress.currentRank,
      xp: d.xp || 0,
      coins: d.coins || 0,
      bestStreak: d.bestStreak || 0,
      shiftRuns: d.shiftRuns || 0,
      rankProgress,
      summary,
      tracks: {
        ct: CT_CATALOG.map((c) => ({
          id: c.id,
          index: c.index,
          title: c.title,
          completed: Array.isArray(d.completed) && d.completed.includes(c.id),
          best: d.bestScores?.[c.id] || null,
        })),
        mriPosicoil: MRI_POS_CATALOG.map((c) => ({
          id: c.id,
          index: c.index,
          title: c.title,
          completed: Array.isArray(d.mriPosCompleted) && d.mriPosCompleted.includes(c.id),
          best: d.mriPosScores?.[c.id] || null,
        })),
        mriPlanificador: MRI_PLAN_CATALOG.map((c) => ({
          id: c.id,
          index: c.index,
          title: c.title,
          completed: Array.isArray(d.mriPlanCompleted) && d.mriPlanCompleted.includes(c.id),
          best: d.mriPlanScores?.[c.id] || null,
        })),
        rx: RX_CATALOG.map((c) => ({
          id: c.id,
          index: c.index,
          title: c.title,
          completed: Array.isArray(d.rxCompleted) && d.rxCompleted.includes(c.id),
          best: d.rxScores?.[c.id] || null,
        })),
      },
    };

    try {
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bitacora-hospital-imagenologia-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      api?.audio?.play?.('beep');
      api?.notify?.('📥 Reporte clínico exportado (.json)', 2600);
    } catch (_) {
      api?.notify?.('⚠️ No se pudo exportar el reporte en este navegador.', 2600);
    }
  }

  function renderRankBanner(save) {
    if (!rankBannerEl) return;
    const d = save?.data || {};
    const xp = Number(d.xp) || 0;
    const coins = Number(d.coins) || 0;
    const bestStreak = Number(d.bestStreak) || 0;
    const shiftRuns = Number(d.shiftRuns) || 0;
    const rp = computeRankProgress(xp, RANKS);
    const pct = Math.max(0, Math.min(100, Math.round(rp.progressPct || 0)));

    const nextText = rp.isMaxRank
      ? '🏆 Rango máximo alcanzado'
      : `Faltan ${rp.xpToNext} XP para ${rp.nextRank} (${pct}%)`;

    rankBannerEl.innerHTML = `
      <div class="uip-prog-rank-top">
        <div>
          <span class="uip-prog-rank-kicker">RANGO CLÍNICO ACTUAL</span>
          <div class="uip-prog-rank-name">${esc(rp.currentRank || save?.getRank?.() || 'Estudiante')}</div>
        </div>
        <div class="uip-prog-rank-pills">
          <span class="uip-prog-stat-pill is-xp">⚡ ${xp} XP</span>
          <span class="uip-prog-stat-pill is-coin">🪙 ${coins}</span>
        </div>
      </div>
      <div class="uip-prog-bar-wrap">
        <div class="uip-prog-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="uip-prog-bar-fill" style="width:${pct}%"></div>
        </div>
        <div class="uip-prog-rank-meta">
          <span>${esc(nextText)}</span>
          <span>🔥 Racha máx.: <strong>${bestStreak}</strong> · 🏥 Guardias: <strong>${shiftRuns}</strong></span>
        </div>
      </div>
    `;
  }

  function renderSummary(summary) {
    if (!summaryEl) return;
    summaryEl.innerHTML = `
      <div class="uip-prog-metric is-total">
        <span>Total Clínico</span>
        <strong>${summary.totalCompleted}/${summary.totalCases}</strong>
        <small>${summary.completionPct}% completado</small>
      </div>
      <div class="uip-prog-metric is-ct">
        <span>☢️ Tomografía TC</span>
        <strong>${summary.ctCompleted}/${summary.ctTotal}</strong>
        <small>Protocolos TC</small>
      </div>
      <div class="uip-prog-metric is-rm">
        <span>🧲 RM PosiCoil</span>
        <strong>${summary.mriPosCompleted}/${summary.mriPosTotal}</strong>
        <small>Bobinas 3.0T</small>
      </div>
      <div class="uip-prog-metric is-rm">
        <span>🧠 Planificador RM</span>
        <strong>${summary.mriPlanCompleted}/${summary.mriPlanTotal}</strong>
        <small>Triplanar 3.0T</small>
      </div>
      <div class="uip-prog-metric is-ct">
        <span>🦴 Rayos X</span>
        <strong>${summary.rxCompleted}/${summary.rxTotal}</strong>
        <small>Posicionamiento 3D</small>
      </div>
    `;
  }

  function renderTabs(summary) {
    if (!tabsEl) return;
    const defs = [
      { id: 'ct', label: `☢️ TC (${summary.ctTotal})`, count: `${summary.ctCompleted}/${summary.ctTotal}` },
      { id: 'mri_pos', label: `🧲 RM PosiCoil (${summary.mriPosTotal})`, count: `${summary.mriPosCompleted}/${summary.mriPosTotal}` },
      { id: 'mri_plan', label: `🧠 RM Planificador (${summary.mriPlanTotal})`, count: `${summary.mriPlanCompleted}/${summary.mriPlanTotal}` },
      { id: 'rx', label: `🦴 Rayos X (${summary.rxTotal})`, count: `${summary.rxCompleted}/${summary.rxTotal}` },
    ];
    tabsEl.innerHTML = defs
      .map(
        (t) => `
          <button type="button" class="uip-prog-tab${activeTab === t.id ? ' active' : ''}${t.id === 'mri_pos' || t.id === 'mri_plan' ? ' is-rm' : ''}" data-prog-tab="${t.id}" role="tab" aria-selected="${activeTab === t.id ? 'true' : 'false'}">
            <span>${esc(t.label)}</span>
            <span class="uip-prog-tab-count">${esc(t.count)}</span>
          </button>
        `
      )
      .join('');
  }

  function renderList(save) {
    if (!listEl) return;
    const d = save?.data || {};
    const snap = api?.getSnapshot?.();
    let rowsHtml = '';

    if (activeTab === 'ct') {
      rowsHtml = CT_CATALOG.map((c, idx) => {
        const best = d.bestScores?.[c.id] || null;
        const done = (Array.isArray(d.completed) && d.completed.includes(c.id)) || Boolean(best);
        const isCurrent = snap?.currentCase?.id === c.id;
        const badge = best
          ? `<span class="uip-prog-score"><span class="uip-prog-stars">${renderStars(best.stars)}</span><strong>${best.score}/1000</strong></span>`
          : `<span class="uip-prog-pending">Pendiente</span>`;
        return `
          <button type="button" class="uip-prog-row${done ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}" data-jump-track="ct" data-jump-id="${esc(c.id)}" data-jump-idx="${idx}">
            <div class="uip-prog-row-main">
              <span class="uip-prog-idx">#${c.index}</span>
              <div>
                <div class="uip-prog-row-title">${esc(c.title)}</div>
                <div class="uip-prog-row-sub">${esc(c.patient)} · ${esc(c.urgency)}</div>
              </div>
            </div>
            <div class="uip-prog-row-right">${badge}</div>
          </button>
        `;
      }).join('');
    } else if (activeTab === 'mri_pos') {
      rowsHtml = MRI_POS_CATALOG.map((c, idx) => {
        const best = d.mriPosScores?.[c.id] || null;
        const done = (Array.isArray(d.mriPosCompleted) && d.mriPosCompleted.includes(c.id)) || Boolean(best);
        const isCurrent = snap?.currentMRICase?.id === c.id;
        const badge = best
          ? `<span class="uip-prog-score is-rm"><span class="uip-prog-stars">${renderStars(best.stars)}</span><strong>${best.score}/1000</strong></span>`
          : `<span class="uip-prog-pending">Pendiente</span>`;
        return `
          <button type="button" class="uip-prog-row is-rm${done ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}" data-jump-track="mri_pos" data-jump-id="${esc(c.id)}" data-jump-idx="${idx}">
            <div class="uip-prog-row-main">
              <span class="uip-prog-idx">#${c.index}</span>
              <div>
                <div class="uip-prog-row-title">${esc(c.title)}</div>
                <div class="uip-prog-row-sub">${esc(c.region)} · ${esc(c.sequence)}</div>
              </div>
            </div>
            <div class="uip-prog-row-right">${badge}</div>
          </button>
        `;
      }).join('');
    } else if (activeTab === 'mri_plan') {
      rowsHtml = MRI_PLAN_CATALOG.map((c, idx) => {
        const best = d.mriPlanScores?.[c.id] || null;
        const done = (Array.isArray(d.mriPlanCompleted) && d.mriPlanCompleted.includes(c.id)) || Boolean(best);
        const isCurrent = snap?.currentMRIPlanCase?.id === c.id;
        const badge = best
          ? `<span class="uip-prog-score is-rm"><span class="uip-prog-stars">${renderStars(best.stars)}</span><strong>${best.score}/1000</strong></span>`
          : `<span class="uip-prog-pending">Pendiente</span>`;
        return `
          <button type="button" class="uip-prog-row is-rm${done ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}" data-jump-track="mri_plan" data-jump-id="${esc(c.id)}" data-jump-idx="${idx}">
            <div class="uip-prog-row-main">
              <span class="uip-prog-idx">#${c.index}</span>
              <div>
                <div class="uip-prog-row-title">${esc(c.title)}</div>
                <div class="uip-prog-row-sub">${esc(c.planeMode)} · ${esc(c.sequenceType)} · ${esc(c.urgency)}</div>
              </div>
            </div>
            <div class="uip-prog-row-right">${badge}</div>
          </button>
        `;
      }).join('');
    } else {
      rowsHtml = RX_CATALOG.map((c, idx) => {
        const best = d.rxScores?.[c.id] || null;
        const done = (Array.isArray(d.rxCompleted) && d.rxCompleted.includes(c.id)) || Boolean(best);
        const isCurrent = snap?.currentRXCase?.id === c.id || snap?.currentProjectionId === c.id;
        const badge = best
          ? `<span class="uip-prog-score"><span class="uip-prog-stars">${renderStars(best.stars)}</span><strong>${best.score}/1000</strong></span>`
          : `<span class="uip-prog-pending">Pendiente</span>`;
        return `
          <button type="button" class="uip-prog-row${done ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}" data-jump-track="rx" data-jump-id="${esc(c.id)}" data-jump-idx="${idx}">
            <div class="uip-prog-row-main">
              <span class="uip-prog-idx">#${c.index}</span>
              <div>
                <div class="uip-prog-row-title">${esc(c.title)}</div>
                <div class="uip-prog-row-sub">${esc(c.region)} · ${esc(c.urgency)}</div>
              </div>
            </div>
            <div class="uip-prog-row-right">${badge}</div>
          </button>
        `;
      }).join('');
    }

    listEl.innerHTML = rowsHtml;
  }

  function renderContent() {
    const save = api?.save;
    const summary = getSafeSummary(save);
    renderRankBanner(save);
    renderSummary(summary);
    renderTabs(summary);
    renderList(save);
  }

  const totalStudies =
    CT_CATALOG.length + MRI_POS_CATALOG.length + MRI_PLAN_CATALOG.length + RX_CATALOG.length;

  return {
    id: 'progress-tracker',
    name: `Bitácora Clínica (${totalStudies} Casos)`,
    icon: '📊',
    description: 'Dominio unificado TC, RM y Rayos X, progreso de rango y exportación.',
    defaultEnabled: true,

    mount(pluginApi) {
      api = pluginApi;
      if (typeof document === 'undefined') return;
      const root = api?.uiRoot || document.getElementById('ui-root');
      if (!root) return;

      backdropEl = document.createElement('div');
      backdropEl.id = 'uipProgressModal';
      backdropEl.className = 'modal-backdrop uip-progress-modal hidden';
      backdropEl.setAttribute('role', 'dialog');
      backdropEl.setAttribute('aria-modal', 'true');
      backdropEl.setAttribute('aria-labelledby', 'uipProgTitle');
      backdropEl.innerHTML = `
        <div class="modal-card uip-progress-card ui-panel">
          <div class="modal-header">
            <div>
              <span class="tag-clinical">BITÁCORA CLÍNICA UNIFICADA</span>
              <h2 id="uipProgTitle">📊 Dominio Clínico (${totalStudies} Casos)</h2>
              <p class="sub">Haz clic en cualquier protocolo TC, RM o Rayos X para iniciar directamente.</p>
            </div>
            <button type="button" class="close-btn" id="uipProgCloseX" aria-label="Cerrar bitácora">✕</button>
          </div>
          <div class="uip-prog-rank-banner" id="uipProgRankBanner"></div>
          <div class="uip-prog-summary" id="uipProgSummary"></div>
          <div class="uip-prog-tabs" id="uipProgTabs" role="tablist"></div>
          <div class="uip-prog-list" id="uipProgList"></div>
          <div class="modal-footer uip-prog-footer">
            <button type="button" class="btn-secondary" id="uipProgExport">📥 Exportar Reporte (.json)</button>
            <button type="button" class="btn-primary" id="uipProgCloseBtn">Cerrar</button>
          </div>
        </div>
      `;

      root.appendChild(backdropEl);
      rankBannerEl = backdropEl.querySelector('#uipProgRankBanner');
      summaryEl = backdropEl.querySelector('#uipProgSummary');
      tabsEl = backdropEl.querySelector('#uipProgTabs');
      listEl = backdropEl.querySelector('#uipProgList');

      backdropEl.addEventListener('click', (e) => {
        if (e.target === backdropEl) {
          api.audio?.play?.('click');
          closeModal();
        }
      });

      backdropEl.querySelector('#uipProgCloseX').addEventListener('click', () => {
        api.audio?.play?.('click');
        closeModal();
      });

      backdropEl.querySelector('#uipProgCloseBtn').addEventListener('click', () => {
        api.audio?.play?.('click');
        closeModal();
      });

      backdropEl.querySelector('#uipProgExport').addEventListener('click', exportReport);

      tabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-prog-tab]');
        if (!btn) return;
        const nextTab = btn.dataset.progTab;
        if (nextTab && nextTab !== activeTab) {
          activeTab = nextTab;
          api.audio?.play?.('click');
          renderContent();
        }
      });

      listEl.addEventListener('click', (e) => {
        const row = e.target.closest('[data-jump-track]');
        if (!row) return;
        const track = row.dataset.jumpTrack;
        const caseId = row.dataset.jumpId;
        const idx = Number(row.dataset.jumpIdx) || 0;
        const basePrefix = api?.basePrefix ?? '.';
        const difficulty = api?.save?.getPluginPrefs?.()?.difficulty || 'free';

        api.audio?.play?.('click');
        closeModal();

        if (track === 'ct') {
          if (typeof api.selectCTCase === 'function') {
            api.selectCTCase(caseId);
          } else if (typeof window !== 'undefined' && window.location) {
            window.location.assign(buildWorklistEntryUrl({ world: 'tc', track: 'ct', caseId }, { basePrefix, difficulty }));
          }
        } else if (track === 'mri_pos') {
          if (typeof api.selectMRICase === 'function') {
            api.selectMRICase(idx);
          } else if (typeof window !== 'undefined' && window.location) {
            window.location.assign(buildWorklistEntryUrl({ world: 'rm', track: 'posicoil', caseId }, { basePrefix, difficulty }));
          }
        } else if (track === 'mri_plan') {
          if (typeof api.selectMRIPlanCase === 'function') {
            api.selectMRIPlanCase(idx);
          } else if (typeof window !== 'undefined' && window.location) {
            window.location.assign(buildWorklistEntryUrl({ world: 'rm', track: 'planificador', caseId }, { basePrefix, difficulty }));
          }
        } else if (track === 'rx') {
          if (typeof api.onJumpToRXCase === 'function') {
            api.onJumpToRXCase(caseId);
          } else if (typeof api.selectRXCase === 'function') {
            api.selectRXCase(caseId);
          } else if (typeof window !== 'undefined' && window.location) {
            window.location.assign(buildWorklistEntryUrl({ world: 'rx', track: 'rx', caseId }, { basePrefix, difficulty }));
          }
        }
      });

      onKeyDownBound = (e) => {
        if (e.key === 'Escape' && isOpen) {
          e.preventDefault();
          closeModal();
        }
      };
      window.addEventListener('keydown', onKeyDownBound);
    },

    onEvent(evt) {
      if (evt === 'openProgress') {
        openModal();
      } else if (evt === 'progressUpdated' && isOpen) {
        renderContent();
      }
    },

    setEnabled(next) {
      enabled = Boolean(next);
      if (!enabled && isOpen) {
        closeModal();
      }
    },

    dispose() {
      if (onKeyDownBound && typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDownBound);
        onKeyDownBound = null;
      }
      if (backdropEl) {
        backdropEl.remove();
        backdropEl = null;
      }
      rankBannerEl = null;
      summaryEl = null;
      tabsEl = null;
      listEl = null;
      isOpen = false;
    },
  };
}

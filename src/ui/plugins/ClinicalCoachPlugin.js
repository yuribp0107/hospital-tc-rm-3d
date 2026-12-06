// ClinicalCoachPlugin.js — Asistente clínico en vivo para Gantry TC y PosiCoil RM 3.0T
import { evaluateCTCoach, evaluateMRICoach } from '../uiPluginMath.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderChecklistHTML(title, res, variant) {
  const readyCount = res.readyCount ?? 0;
  const totalCount = res.totalCount ?? 0;
  const pct = Math.max(0, Math.min(100, Math.round(res.readyPct ?? 0)));
  const isComplete = totalCount > 0 && readyCount >= totalCount;

  if (res.detailLevel === 'summary') {
    return `
      <div class="uip-coach-head">
        <span class="uip-coach-title">🩺 Preparación: ${readyCount}/${totalCount}</span>
        <span class="uip-coach-pct${isComplete ? ' is-done' : ''}">${pct}%</span>
      </div>
      <div class="uip-coach-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div class="uip-coach-fill${isComplete ? ' is-done' : ''}" style="width:${pct}%"></div>
      </div>
      <div class="uip-coach-sub">Guardia Residente · verificación sin pistas numéricas</div>
    `;
  }

  const pills = (res.items || [])
    .map((item) => {
      const cls = item.ok ? 'uip-coach-pill ok' : 'uip-coach-pill pending';
      const icon = item.ok ? '✓' : '•';
      const tip = item.ok
        ? `${item.label}: correcto`
        : `${item.label} · objetivo: ${item.targetText || 'ajustar'}`;
      return `
        <div class="${cls}" title="${esc(tip)}">
          <span class="uip-coach-icon" aria-hidden="true">${icon}</span>
          <span class="uip-coach-label">${esc(item.label)}</span>
          <span class="uip-coach-val">${esc(item.valueText)}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="uip-coach-head">
      <span class="uip-coach-title">🩺 ${esc(title)}</span>
      <span class="uip-coach-pct${isComplete ? ' is-done' : ''}">${readyCount}/${totalCount} listos</span>
    </div>
    <div class="uip-coach-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
      <div class="uip-coach-fill ${variant}${isComplete ? ' is-done' : ''}" style="width:${pct}%"></div>
    </div>
    <div class="uip-coach-grid">${pills}</div>
  `;
}

export function createClinicalCoachPlugin() {
  let api = null;
  let enabled = true;
  let ctCard = null;
  let mriCard = null;
  let lastCTKey = '';
  let lastMRIKey = '';
  let lastSnapshot = null;

  function ensureMountedCards() {
    if (typeof document === 'undefined') return;
    const scope = api?.hudRoot || document;

    if (!ctCard || !ctCard.isConnected) {
      const gantryPanel =
        scope.querySelector?.('#gantryPanel') ||
        document.getElementById('gantryPanel') ||
        scope.querySelector?.('.gantry-panel:not(.mri-gantry-panel)');
      if (gantryPanel) {
        ctCard = document.createElement('div');
        ctCard.id = 'uipCoachCT';
        ctCard.className = 'uip-coach-card uip-coach-ct hidden';
        const ganHint = gantryPanel.querySelector('#ganHint');
        if (ganHint) {
          ganHint.insertAdjacentElement('afterend', ctCard);
        } else {
          gantryPanel.appendChild(ctCard);
        }
      }
    }

    if (!mriCard || !mriCard.isConnected) {
      const mriPanel =
        scope.querySelector?.('#mriGantryPanel') ||
        document.getElementById('mriGantryPanel') ||
        scope.querySelector?.('.mri-gantry-panel');
      if (mriPanel) {
        mriCard = document.createElement('div');
        mriCard.id = 'uipCoachMRI';
        mriCard.className = 'uip-coach-card uip-coach-mri hidden';
        const laserStrip = mriPanel.querySelector('.mri-laser-strip');
        if (laserStrip) {
          laserStrip.insertAdjacentElement('afterend', mriCard);
        } else {
          mriPanel.appendChild(mriCard);
        }
      }
    }
  }

  function renderCT(snap, force = false) {
    ensureMountedCards();
    if (!ctCard) return;

    if (!enabled) {
      ctCard.classList.add('hidden');
      lastCTKey = 'disabled';
      return;
    }

    const c = snap?.currentCase;
    const st = snap?.simState;
    const diff = snap?.difficulty || 'free';
    const key = `${c?.id || ''}|${diff}|${st?.orientation}|${st?.arms}|${st?.accessory}|${st?.tableYCm}|${st?.tableZCm}|${st?.tiltDeg}|${st?.lasersOn ? 1 : 0}|${st?.zeroed ? 1 : 0}`;
    if (!force && key === lastCTKey) return;
    lastCTKey = key;

    const res = evaluateCTCoach(c, st, diff);
    if (!res || !res.visible) {
      ctCard.classList.add('hidden');
      return;
    }

    ctCard.classList.remove('hidden');
    ctCard.classList.toggle('is-complete', res.readyPct >= 100);
    ctCard.classList.toggle('is-summary', res.detailLevel === 'summary');
    ctCard.innerHTML = renderChecklistHTML('Asistente Gantry TC', res, 'is-ct');
  }

  function renderMRI(snap, force = false) {
    ensureMountedCards();
    if (!mriCard) return;

    if (!enabled) {
      mriCard.classList.add('hidden');
      lastMRIKey = 'disabled';
      return;
    }

    const c = snap?.currentMRICase;
    const st = snap?.mriState;
    const key = `${c?.id || ''}|${st?.activeCoil}|${st?.coilConfig}|${st?.entry}|${st?.posture}|${st?.arms}|${st?.rfPads ? 1 : 0}|${st?.earProtection ? 1 : 0}|${st?.tableZCm}|${st?.tableXMm}`;
    if (!force && key === lastMRIKey) return;
    lastMRIKey = key;

    const res = evaluateMRICoach(c, st);
    if (!res || !res.visible) {
      mriCard.classList.add('hidden');
      return;
    }

    mriCard.classList.remove('hidden');
    mriCard.classList.toggle('is-complete', res.readyPct >= 100);
    mriCard.innerHTML = renderChecklistHTML('Asistente PosiCoil RM', res, 'is-mri');
  }

  function renderAll(snap, force = false) {
    lastSnapshot = snap || lastSnapshot;
    renderCT(lastSnapshot, force);
    renderMRI(lastSnapshot, force);
  }

  return {
    id: 'clinical-coach',
    name: 'Asistente Clínico',
    icon: '🩺',
    description: 'Checklist de alineación en vivo (Gantry TC y PosiCoil RM).',
    defaultEnabled: true,

    mount(pluginApi) {
      api = pluginApi;
      ensureMountedCards();
      renderAll(api?.getSnapshot?.() || null, true);
    },

    update(_dt, snapshot) {
      if (!enabled) return;
      renderAll(snapshot, false);
    },

    onEvent(evt, payload) {
      const isSnap = evt !== 'pluginToggled'
        && payload
        && typeof payload === 'object'
        && ('mode' in payload || 'currentCase' in payload || 'currentMRICase' in payload);
      const snap = isSnap ? payload : (api?.getSnapshot?.() || lastSnapshot);
      if (evt === 'ctStateChanged' || evt === 'difficultyChanged') {
        lastSnapshot = snap;
        renderCT(snap, true);
      } else if (evt === 'mriStateChanged') {
        lastSnapshot = snap;
        renderMRI(snap, true);
      } else if (evt === 'modeChanged' || evt === 'pluginToggled') {
        renderAll(snap, true);
      }
    },

    setEnabled(next) {
      enabled = Boolean(next);
      renderAll(api?.getSnapshot?.() || lastSnapshot, true);
    },

    dispose() {
      if (ctCard) {
        ctCard.remove();
        ctCard = null;
      }
      if (mriCard) {
        mriCard.remove();
        mriCard = null;
      }
      lastCTKey = '';
      lastMRIKey = '';
    },
  };
}

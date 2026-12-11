// QuickControlsPlugin.js — Dock flotante de accesos rápidos 3D (Cámara C, Iluminación T, HUD H, Progreso)

const CAMERA_LABELS = {
  standard: { icon: '📷', label: 'Estándar' },
  wide: { icon: '🔭', label: 'Panorámica' },
  shoulder: { icon: '🎥', label: 'Hombro' },
};

const LIGHTING_LABELS = {
  clinical_day: { icon: '💡', label: 'Día' },
  night_shift: { icon: '🌙', label: 'Nocturno' },
  high_contrast: { icon: '🔆', label: 'Contraste' },
};

export function createQuickControlsPlugin() {
  let api = null;
  let enabled = true;
  let dockEl = null;
  let btnCam = null;
  let btnLight = null;
  let btnHud = null;
  let btnProgress = null;
  let lastRenderKey = '';
  let lastSnapshot = null;

  function render(snap) {
    if (!dockEl) return;
    const s = snap || lastSnapshot || {};
    const mode = s.mode || 'walk';
    const visible = enabled && mode === 'walk';
    dockEl.classList.toggle('hidden', !visible);
    if (!visible) return;

    const camKey = s.cameraPreset || 'standard';
    const lightKey = s.lightingPreset || 'clinical_day';
    const hudCompact = Boolean(s.hudCompact);
    const key = `${camKey}|${lightKey}|${hudCompact ? 1 : 0}`;
    if (key === lastRenderKey) return;
    lastRenderKey = key;

    const camInfo = CAMERA_LABELS[camKey] || CAMERA_LABELS.standard;
    const lightInfo = LIGHTING_LABELS[lightKey] || LIGHTING_LABELS.clinical_day;

    if (btnCam) {
      btnCam.innerHTML = `<span class="uip-qd-ico">${camInfo.icon}</span><span class="uip-qd-text">${camInfo.label}</span><kbd class="uip-qd-kbd">C</kbd>`;
      btnCam.title = `Cambiar cámara: ${camInfo.label} (tecla C)`;
      btnCam.setAttribute('aria-label', `Cámara ${camInfo.label}`);
    }

    if (btnLight) {
      btnLight.innerHTML = `<span class="uip-qd-ico">${lightInfo.icon}</span><span class="uip-qd-text">${lightInfo.label}</span><kbd class="uip-qd-kbd">T</kbd>`;
      btnLight.title = `Cambiar iluminación: ${lightInfo.label} (tecla T)`;
      btnLight.setAttribute('aria-label', `Iluminación ${lightInfo.label}`);
    }

    if (btnHud) {
      btnHud.innerHTML = `<span class="uip-qd-ico">👁️</span><span class="uip-qd-text">HUD</span><kbd class="uip-qd-kbd">H</kbd>`;
      btnHud.classList.toggle('active', hudCompact);
      btnHud.title = hudCompact
        ? 'Restaurar HUD completo (tecla H)'
        : 'Activar HUD compacto (tecla H)';
      btnHud.setAttribute('aria-pressed', hudCompact ? 'true' : 'false');
    }
  }

  return {
    id: 'quick-controls',
    name: 'Accesos Rápidos 3D',
    icon: '🎛️',
    description: 'Atajos de cámara (C), iluminación (T) y HUD compacto (H).',
    defaultEnabled: true,

    mount(pluginApi) {
      api = pluginApi;
      if (typeof document === 'undefined') return;
      const root = api?.uiRoot || document.getElementById('ui-root');
      if (!root) return;

      const totalStudies = api?.save?.getProgressSummary?.()?.totalCases || 45;

      dockEl = document.createElement('div');
      dockEl.id = 'uipQuickDock';
      dockEl.className = 'uip-quickdock ui-panel';
      dockEl.setAttribute('role', 'toolbar');
      dockEl.setAttribute('aria-label', 'Accesos rápidos de vista 3D');
      dockEl.innerHTML = `
        <button type="button" class="uip-qd-btn" id="uipBtnCam" data-quick="camera"></button>
        <button type="button" class="uip-qd-btn" id="uipBtnLight" data-quick="lighting"></button>
        <button type="button" class="uip-qd-btn" id="uipBtnHud" data-quick="hud"></button>
        <button type="button" class="uip-qd-btn uip-qd-btn-accent" id="uipBtnProgress" data-quick="progress" title="Abrir Bitácora Clínica (${totalStudies} casos)" aria-label="Bitácora de progreso">
          <span class="uip-qd-ico">📊</span><span class="uip-qd-text">Progreso</span>
        </button>
      `;

      root.appendChild(dockEl);
      btnCam = dockEl.querySelector('#uipBtnCam');
      btnLight = dockEl.querySelector('#uipBtnLight');
      btnHud = dockEl.querySelector('#uipBtnHud');
      btnProgress = dockEl.querySelector('#uipBtnProgress');

      btnCam.addEventListener('click', () => {
        api.audio?.play?.('click');
        api.cycleCameraPreset?.();
        lastRenderKey = '';
        render(api.getSnapshot?.());
      });

      btnLight.addEventListener('click', () => {
        api.audio?.play?.('click');
        api.cycleLightingPreset?.();
        lastRenderKey = '';
        render(api.getSnapshot?.());
      });

      btnHud.addEventListener('click', () => {
        api.audio?.play?.('click');
        api.toggleHudCompact?.();
        lastRenderKey = '';
        render(api.getSnapshot?.());
      });

      btnProgress.addEventListener('click', () => {
        api.audio?.play?.('click');
        api.pluginManager?.emit?.('openProgress', api.getSnapshot?.());
      });

      lastSnapshot = api?.getSnapshot?.() || null;
      lastRenderKey = '';
      render(lastSnapshot);
    },

    update(_dt, snapshot) {
      lastSnapshot = snapshot || lastSnapshot;
      render(lastSnapshot);
    },

    onEvent(evt, payload) {
      if (evt === 'presetChanged' || evt === 'modeChanged' || evt === 'pluginToggled') {
        const isSnap = evt !== 'pluginToggled'
          && payload
          && typeof payload === 'object'
          && ('mode' in payload || 'cameraPreset' in payload || 'lightingPreset' in payload || 'hudCompact' in payload);
        lastSnapshot = isSnap ? payload : (api?.getSnapshot?.() || lastSnapshot);
        lastRenderKey = '';
        render(lastSnapshot);
      }
    },

    setEnabled(next) {
      enabled = Boolean(next);
      lastRenderKey = '';
      render(api?.getSnapshot?.() || lastSnapshot);
    },

    dispose() {
      if (dockEl) {
        dockEl.remove();
        dockEl = null;
      }
      btnCam = null;
      btnLight = null;
      btnHud = null;
      btnProgress = null;
      lastRenderKey = '';
    },
  };
}

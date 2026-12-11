// UIPluginManager.js — Gestor modular de plugins UI, ciclo de vida, eventos y menú popover

const CAMERA_PRESET_LABELS = {
  standard: 'Estándar',
  wide: 'Panorámica',
  shoulder: 'Hombro',
};

const LIGHTING_PRESET_LABELS = {
  clinical_day: 'Día clínico',
  night_shift: 'Guardia nocturna',
  high_contrast: 'Alto contraste',
};

export class UIPluginManager {
  constructor({ hostRoot = null, save = null, audio = null, onNotify = null } = {}) {
    this.hostRoot = hostRoot || null;
    this.save = save || null;
    this.audio = audio || null;
    this.onNotify = typeof onNotify === 'function' ? onNotify : null;

    this._entries = new Map();
    this._api = null;
    this._mounted = false;
    this._menuOpen = false;
    this._popoverEl = null;
    this._listEl = null;
    this._toggleInputs = new Map();
    this._presetEls = {};
    this._boundDocPointerDown = null;
    this._boundDocKeyDown = null;
  }

  _hasDom() {
    return Boolean(this.hostRoot && typeof document !== 'undefined' && typeof document.createElement === 'function');
  }

  register(plugin) {
    if (!plugin || typeof plugin !== 'object' || typeof plugin.id !== 'string' || !plugin.id.trim()) {
      throw new Error('UIPluginManager.register: plugin.id debe ser un texto no vacío');
    }
    const id = plugin.id.trim();
    if (this._entries.has(id)) {
      throw new Error(`UIPluginManager.register: plugin duplicado "${id}"`);
    }

    const defaultEnabled = plugin.defaultEnabled !== false;
    const enabled = typeof this.save?.isPluginEnabled === 'function'
      ? Boolean(this.save.isPluginEnabled(id, defaultEnabled))
      : defaultEnabled;

    const entry = {
      id,
      plugin,
      enabled,
      mounted: false,
    };
    this._entries.set(id, entry);

    if (this._mounted && this._api) {
      this._mountEntry(entry);
      this._renderPluginRows();
    }
    return this;
  }

  _mountEntry(entry) {
    if (entry.mounted) return;
    try {
      if (typeof entry.plugin.mount === 'function') {
        entry.plugin.mount(this._api);
      }
      entry.mounted = true;
      if (typeof entry.plugin.setEnabled === 'function') {
        entry.plugin.setEnabled(entry.enabled);
      }
    } catch (err) {
      console.error(`[UIPluginManager] Error al montar plugin "${entry.id}":`, err);
    }
  }

  mountAll(api = {}) {
    this._api = api || {};
    this._mounted = true;

    for (const entry of this._entries.values()) {
      this._mountEntry(entry);
    }

    if (this._hasDom()) {
      this._buildMenuDom();
      this._syncMenuUI(this._getCurrentSnapshot());
    }
    return this;
  }

  update(dt, snapshot) {
    for (const entry of this._entries.values()) {
      if (!entry.mounted || !entry.enabled) continue;
      if (typeof entry.plugin.update !== 'function') continue;
      try {
        entry.plugin.update(dt, snapshot);
      } catch (err) {
        console.error(`[UIPluginManager] Error en update("${entry.id}"):`, err);
      }
    }
  }

  emit(eventName, payload) {
    for (const entry of this._entries.values()) {
      if (!entry.mounted || !entry.enabled) continue;
      if (typeof entry.plugin.onEvent !== 'function') continue;
      try {
        entry.plugin.onEvent(eventName, payload);
      } catch (err) {
        console.error(`[UIPluginManager] Error en onEvent("${eventName}") de "${entry.id}":`, err);
      }
    }

    if (eventName === 'presetChanged' || eventName === 'pluginToggled' || eventName === 'modeChanged') {
      this._syncMenuUI(payload && typeof payload === 'object' && 'cameraPreset' in payload
        ? payload
        : this._getCurrentSnapshot());
    }
  }

  setEnabled(id, enabled) {
    const entry = this._entries.get(id);
    if (!entry) return false;

    const next = Boolean(enabled);
    entry.enabled = next;

    if (typeof this.save?.setPluginEnabled === 'function') {
      this.save.setPluginEnabled(id, next);
    }

    if (entry.mounted && typeof entry.plugin.setEnabled === 'function') {
      try {
        entry.plugin.setEnabled(next);
      } catch (err) {
        console.error(`[UIPluginManager] Error en setEnabled("${id}"):`, err);
      }
    }

    const inputEl = this._toggleInputs.get(id);
    if (inputEl) {
      inputEl.checked = next;
    }

    const togglePayload = { id, enabled: next };
    for (const other of this._entries.values()) {
      if (other.id === id || !other.mounted || !other.enabled) continue;
      if (typeof other.plugin.onEvent !== 'function') continue;
      try {
        other.plugin.onEvent('pluginToggled', togglePayload);
      } catch (err) {
        console.error(`[UIPluginManager] Error en onEvent("pluginToggled") de "${other.id}":`, err);
      }
    }

    this._syncMenuUI(this._getCurrentSnapshot());
    return next;
  }

  isEnabled(id) {
    const entry = this._entries.get(id);
    return entry ? Boolean(entry.enabled) : false;
  }

  toggle(id) {
    const entry = this._entries.get(id);
    if (!entry) return false;
    return this.setEnabled(id, !entry.enabled);
  }

  list() {
    const result = [];
    for (const entry of this._entries.values()) {
      result.push({
        id: entry.id,
        name: entry.plugin.name || entry.id,
        icon: entry.plugin.icon || '🧩',
        description: entry.plugin.description || '',
        enabled: Boolean(entry.enabled),
      });
    }
    return result;
  }

  isMenuOpen() {
    return this._menuOpen;
  }

  openMenu() {
    this._menuOpen = true;
    if (this._popoverEl) {
      this._syncMenuUI(this._getCurrentSnapshot());
      this._popoverEl.classList.remove('hidden');
      this._popoverEl.setAttribute('aria-hidden', 'false');
    }
    return true;
  }

  closeMenu() {
    const wasOpen = this._menuOpen;
    this._menuOpen = false;
    if (this._popoverEl) {
      this._popoverEl.classList.add('hidden');
      this._popoverEl.setAttribute('aria-hidden', 'true');
    }
    return wasOpen;
  }

  toggleMenu() {
    if (this._menuOpen) {
      this.closeMenu();
      return false;
    }
    this.openMenu();
    return true;
  }

  _getCurrentSnapshot() {
    try {
      return typeof this._api?.getSnapshot === 'function' ? this._api.getSnapshot() : null;
    } catch (_) {
      return null;
    }
  }

  _buildMenuDom() {
    if (!this._hasDom()) return;
    if (this._popoverEl) {
      this._renderPluginRows();
      return;
    }

    const totalCases = this.save?.getProgressSummary?.()?.totalCases ?? 45;

    const popover = document.createElement('div');
    popover.id = 'uiPluginsPopover';
    popover.className = 'plugins-popover ui-panel hidden';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'Gestor de Plugins UI');
    popover.setAttribute('aria-hidden', 'true');

    popover.innerHTML = `
      <div class="plugins-popover-head">
        <div>
          <div class="plugins-popover-title">🧩 Plugins UI &amp; Atajos</div>
          <div class="plugins-popover-sub">Activa módulos clínicos o cambia ajustes rápidos</div>
        </div>
        <button type="button" class="close-btn plugins-popover-close" data-uip-action="close" aria-label="Cerrar menú de plugins">✕</button>
      </div>
      <div class="plugins-popover-list" data-uip-list></div>
      <div class="plugins-popover-divider"></div>
      <div class="plugins-popover-presets">
        <button type="button" class="btn-secondary plugins-preset-btn" data-uip-preset="camera">
          <span>📷 Cámara</span>
          <small data-uip-val="camera">Estándar [C]</small>
        </button>
        <button type="button" class="btn-secondary plugins-preset-btn" data-uip-preset="lighting">
          <span>💡 Iluminación</span>
          <small data-uip-val="lighting">Día clínico [T]</small>
        </button>
        <button type="button" class="btn-secondary plugins-preset-btn" data-uip-preset="hudCompact">
          <span>👁️ HUD compacto</span>
          <small data-uip-val="hudCompact">Normal [H]</small>
        </button>
        <button type="button" class="btn-secondary plugins-preset-btn" data-uip-preset="progress">
          <span>📊 Progreso clínico</span>
          <small>${totalCases} casos</small>
        </button>
      </div>
    `;

    this._popoverEl = popover;
    this._listEl = popover.querySelector('[data-uip-list]');
    this._presetEls = {
      cameraBtn: popover.querySelector('[data-uip-preset="camera"]'),
      cameraVal: popover.querySelector('[data-uip-val="camera"]'),
      lightingBtn: popover.querySelector('[data-uip-preset="lighting"]'),
      lightingVal: popover.querySelector('[data-uip-val="lighting"]'),
      hudBtn: popover.querySelector('[data-uip-preset="hudCompact"]'),
      hudVal: popover.querySelector('[data-uip-val="hudCompact"]'),
      progressBtn: popover.querySelector('[data-uip-preset="progress"]'),
    };

    popover.querySelector('[data-uip-action="close"]')?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.closeMenu();
    });

    this._presetEls.cameraBtn?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this._api?.cycleCameraPreset?.();
      this._syncMenuUI(this._getCurrentSnapshot());
    });

    this._presetEls.lightingBtn?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this._api?.cycleLightingPreset?.();
      this._syncMenuUI(this._getCurrentSnapshot());
    });

    this._presetEls.hudBtn?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this._api?.toggleHudCompact?.();
      this._syncMenuUI(this._getCurrentSnapshot());
    });

    this._presetEls.progressBtn?.addEventListener('click', () => {
      this.audio?.play?.('click');
      this.closeMenu();
      this.emit('openProgress', this._getCurrentSnapshot());
    });

    this._renderPluginRows();
    this.hostRoot.appendChild(popover);

    this._boundDocPointerDown = (e) => {
      if (!this._menuOpen || !this._popoverEl) return;
      const target = e.target;
      if (target && (this._popoverEl.contains(target) || target.closest?.('#btnOpenPlugins, #btnHubOpenPlugins'))) {
        return;
      }
      this.closeMenu();
    };

    this._boundDocKeyDown = (e) => {
      if (!this._menuOpen) return;
      if (e.code === 'Escape' || e.key === 'Escape') {
        this.closeMenu();
      }
    };

    document.addEventListener('pointerdown', this._boundDocPointerDown);
    document.addEventListener('keydown', this._boundDocKeyDown);
  }

  _renderPluginRows() {
    if (!this._listEl || typeof document === 'undefined') return;
    this._listEl.innerHTML = '';
    this._toggleInputs.clear();

    for (const item of this.list()) {
      const row = document.createElement('label');
      row.className = 'plugins-popover-row';
      row.dataset.pluginId = item.id;

      const icon = document.createElement('span');
      icon.className = 'plugins-row-icon';
      icon.textContent = item.icon;

      const meta = document.createElement('span');
      meta.className = 'plugins-row-meta';

      const nameEl = document.createElement('strong');
      nameEl.className = 'plugins-row-name';
      nameEl.textContent = item.name;

      const descEl = document.createElement('span');
      descEl.className = 'plugins-row-desc';
      descEl.textContent = item.description;

      meta.appendChild(nameEl);
      if (item.description) meta.appendChild(descEl);

      const switchWrap = document.createElement('span');
      switchWrap.className = 'plugins-switch';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = item.enabled;
      checkbox.setAttribute('aria-label', `Activar ${item.name}`);
      checkbox.addEventListener('change', () => {
        this.audio?.play?.('click');
        const next = this.setEnabled(item.id, checkbox.checked);
        this.onNotify?.(`${item.icon} ${item.name}: ${next ? 'activado' : 'desactivado'}`, 1600);
      });

      const slider = document.createElement('span');
      slider.className = 'plugins-switch-slider';

      switchWrap.appendChild(checkbox);
      switchWrap.appendChild(slider);

      row.appendChild(icon);
      row.appendChild(meta);
      row.appendChild(switchWrap);

      this._toggleInputs.set(item.id, checkbox);
      this._listEl.appendChild(row);
    }
  }

  _syncMenuUI(snapshot) {
    if (!this._popoverEl) return;

    for (const [id, inputEl] of this._toggleInputs.entries()) {
      const entry = this._entries.get(id);
      if (entry) {
        inputEl.checked = Boolean(entry.enabled);
      }
    }

    const prefs = typeof this.save?.getPluginPrefs === 'function' ? this.save.getPluginPrefs() : null;
    const camId = snapshot?.cameraPreset || prefs?.cameraPreset || 'standard';
    const lightId = snapshot?.lightingPreset || prefs?.lightingPreset || 'clinical_day';
    const hudCompact = typeof snapshot?.hudCompact === 'boolean'
      ? snapshot.hudCompact
      : Boolean(prefs?.hudCompact);

    if (this._presetEls.cameraVal) {
      this._presetEls.cameraVal.textContent = `${CAMERA_PRESET_LABELS[camId] || camId} [C]`;
    }
    if (this._presetEls.lightingVal) {
      this._presetEls.lightingVal.textContent = `${LIGHTING_PRESET_LABELS[lightId] || lightId} [T]`;
    }
    if (this._presetEls.hudVal) {
      this._presetEls.hudVal.textContent = `${hudCompact ? 'Activo' : 'Normal'} [H]`;
    }
    if (this._presetEls.hudBtn) {
      this._presetEls.hudBtn.classList.toggle('active', hudCompact);
    }
  }

  dispose() {
    for (const entry of this._entries.values()) {
      if (!entry.mounted || typeof entry.plugin.dispose !== 'function') continue;
      try {
        entry.plugin.dispose();
      } catch (err) {
        console.error(`[UIPluginManager] Error en dispose("${entry.id}"):`, err);
      }
    }

    if (typeof document !== 'undefined') {
      if (this._boundDocPointerDown) {
        document.removeEventListener('pointerdown', this._boundDocPointerDown);
      }
      if (this._boundDocKeyDown) {
        document.removeEventListener('keydown', this._boundDocKeyDown);
      }
    }

    this._boundDocPointerDown = null;
    this._boundDocKeyDown = null;

    if (this._popoverEl && typeof this._popoverEl.remove === 'function') {
      this._popoverEl.remove();
    }
    this._popoverEl = null;
    this._listEl = null;
    this._toggleInputs.clear();
    this._presetEls = {};
    this._entries.clear();
    this._mounted = false;
    this._menuOpen = false;
    this._api = null;
  }
}

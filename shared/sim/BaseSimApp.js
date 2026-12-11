// BaseSimApp.js — Motor base compartido para las salas 3D de especialidad (WebGLRenderer, física, jugador, plugins y flujo RIS)
import * as THREE from 'three';
import { Physics } from '../core/Physics.js';
import { Input } from '../core/Input.js';
import { TouchControls } from '../core/TouchControls.js';
import { CameraController, CAMERA_PRESETS } from '../core/CameraController.js';
import { Audio } from '../core/Audio.js';
import { Save } from '../core/Save.js';
import { PlayerController } from '../character/PlayerController.js';
import { LIGHTING_PRESETS } from '../world/RoomBase.js';
import { DIFFICULTY_MODES, resolveRoute } from '../core/constants.js';
import {
  CT_CATALOG,
  MRI_POS_CATALOG,
  MRI_PLAN_CATALOG,
  RX_CATALOG,
} from '../worklist/CatalogManifest.js';
import {
  buildServiceWorklist,
  getNextWorklistItem,
  buildWorklistEntryUrl,
} from '../worklist/ServiceWorklist.js';
import { UIPluginManager } from '../ui/UIPluginManager.js';
import { createMinimapPlugin } from '../ui/plugins/MinimapPlugin.js';
import { createQuickControlsPlugin } from '../ui/plugins/QuickControlsPlugin.js';
import { createClinicalCoachPlugin } from '../ui/plugins/ClinicalCoachPlugin.js';
import { createProgressTrackerPlugin } from '../ui/plugins/ProgressTrackerPlugin.js';

const LIGHTING_PRESET_ORDER = ['clinical_day', 'night_shift', 'high_contrast'];

export class BaseSimApp {
  constructor(options = {}) {
    const {
      canvas = typeof document !== 'undefined' ? document.getElementById('game') : null,
      renderer = null,
      uiRoot = typeof document !== 'undefined' ? document.getElementById('ui-root') : null,
      hudRoot = typeof document !== 'undefined' ? document.getElementById('hud') : null,
      basePrefix = '..',
      activeWing = 'tc',
      registerPlugins = true,
    } = options;

    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.hudRoot = hudRoot;
    this.basePrefix = basePrefix;
    this.activeWing = activeWing;

    this.renderer = renderer || (this.canvas ? this._createRenderer(this.canvas) : null);
    this.scene = new THREE.Scene();

    const width = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
    const height = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 720;
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 120);

    this.physics = new Physics();
    this.input = new Input(this.canvas);
    this.touchCtl = new TouchControls(this.input, this.canvas, this.uiRoot);
    this.cameraCtl = new CameraController(this.camera, this.input, this.physics);
    this.audio = new Audio();
    this.save = new Save();

    this.ctx = {
      scene: this.scene,
      renderer: this.renderer,
      camera: this.camera,
      cameraCtl: this.cameraCtl,
      physics: this.physics,
      input: this.input,
      audio: this.audio,
      save: this.save,
      game: this,
    };

    this.player = new PlayerController(this.ctx);
    this.ctx.player = this.player;
    this.player.on('jump', () => this.audio.play('jump'));
    this.player.on('land', () => this.audio.play('land'));

    this.room = null;
    this.hud = null;
    this.mode = 'walk';
    this.worklist = buildServiceWorklist(CT_CATALOG, MRI_POS_CATALOG, MRI_PLAN_CATALOG, RX_CATALOG);
    this.activeWorklistUid = null;
    this.difficulty = 'free';
    this.labCoatOn = false;
    this.muted = false;

    this._cameraPreset = 'standard';
    this._lightingPreset = 'clinical_day';
    this._hudCompact = false;
    this._escConsumedByOverlay = false;
    this._stationsSnapshot = null;
    this._time = 0;
    this._rafId = null;
    this._running = false;
    this._lastFrameTime = 0;

    this.pluginManager = new UIPluginManager({
      hostRoot: this.uiRoot,
      save: this.save,
      audio: this.audio,
      onNotify: (msg, ms) => this.hud?.toast?.(msg, ms),
    });

    if (registerPlugins) {
      this.pluginManager.register(createMinimapPlugin());
      this.pluginManager.register(createQuickControlsPlugin());
      this.pluginManager.register(createClinicalCoachPlugin());
      this.pluginManager.register(createProgressTrackerPlugin());
    }

    this._onResizeBound = () => this.onResize();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResizeBound);
    }

    this._onCaptureKeyDown = (e) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && !e.repeat) {
        if (this.pluginManager?.isMenuOpen?.() || this._isProgressModalOpen()) {
          this._escConsumedByOverlay = true;
        }
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onCaptureKeyDown, true);
    }
  }

  _createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 720;
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    renderer.setPixelRatio(Math.min(dpr, 2));
    renderer.setSize(w, h, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    return renderer;
  }

  onResize() {
    if (!this.renderer || typeof window === 'undefined') return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getUrlContext() {
    try {
      if (typeof location === 'undefined') {
        return { fromHospital: false, risShift: false, modo: null, caso: null, step: null };
      }
      const qs = new URLSearchParams(location.search);
      return {
        fromHospital: qs.get('from') === 'hospital',
        risShift: qs.get('risShift') === '1',
        modo: qs.get('modo'),
        caso: qs.get('caso'),
        step: qs.get('step'),
      };
    } catch (_) {
      return { fromHospital: false, risShift: false, modo: null, caso: null, step: null };
    }
  }

  restorePreferences({ applyDifficultyFromUrl = true } = {}) {
    const prefs = this.save.getPluginPrefs?.() || {};

    if (prefs.cameraPreset && CAMERA_PRESETS[prefs.cameraPreset]) {
      const camPreset = this.cameraCtl.setPreset(prefs.cameraPreset);
      this._cameraPreset = camPreset.id;
    }

    if (prefs.lightingPreset && LIGHTING_PRESETS[prefs.lightingPreset]) {
      if (this.room?.setLightingPreset) {
        const lightPreset = this.room.setLightingPreset(prefs.lightingPreset);
        this._lightingPreset = lightPreset.id;
      } else {
        this._lightingPreset = prefs.lightingPreset;
      }
    }

    if (typeof prefs.hudCompact === 'boolean') {
      this._applyHudCompact(prefs.hudCompact, false);
    }

    if (typeof prefs.labCoat === 'boolean') {
      this.labCoatOn = prefs.labCoat;
      this.player.character?.setLabCoat?.(this.labCoatOn);
      this.hud?.setLabCoatState?.(this.labCoatOn);
    } else {
      this.labCoatOn = !!this.player.character?.getLabCoat?.();
    }

    if (typeof prefs.muted === 'boolean') {
      this.muted = prefs.muted;
      this.audio.setMuted(this.muted);
      this.hud?.setMuteState?.(this.muted);
    } else {
      this.muted = !!this.audio?.muted;
    }

    if (prefs.difficulty && DIFFICULTY_MODES[prefs.difficulty]) {
      this.difficulty = prefs.difficulty;
    }

    if (applyDifficultyFromUrl) {
      const { modo } = this.getUrlContext();
      if (modo && DIFFICULTY_MODES[modo]) {
        this.difficulty = modo;
      }
    }
  }

  _mountPlugins() {
    this.pluginManager.mountAll(this._createPluginApi());
    this._emitPluginEvent('presetChanged');
  }

  _getStationsSnapshot() {
    if (this._stationsSnapshot && this._stationsSnapshot.length > 0) {
      return this._stationsSnapshot;
    }
    const raw = this.room?.getStations?.() || this.room?.stations || [];
    if (raw.length === 0) return [];
    this._stationsSnapshot = raw.map((st) => ({
      id: st.id,
      label: st.label,
      x: st.pos.x,
      z: st.pos.z,
      wing: st.wing || (this.activeWing === 'rm' || st.pos.x >= 11.25 ? 'rm' : 'tc'),
    }));
    return this._stationsSnapshot;
  }

  _getExtraPluginSnapshot() {
    return {};
  }

  _getPluginSnapshot() {
    return {
      mode: this.mode,
      activeWing: this.activeWing,
      difficulty: this.difficulty,
      playerPos: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
      },
      playerYaw: this.player.yaw,
      cameraYaw: this.cameraCtl.yaw,
      stations: this._getStationsSnapshot(),
      cameraPreset: this._cameraPreset,
      lightingPreset: this._lightingPreset,
      hudCompact: this._hudCompact,
      isTouch: !!this.input.isTouch,
      ...this._getExtraPluginSnapshot(),
    };
  }

  _emitPluginEvent(evt, payload = null) {
    this.pluginManager?.emit(evt, payload ?? this._getPluginSnapshot());
  }

  _createPluginApi() {
    return {
      uiRoot: this.uiRoot,
      hudRoot: this.hudRoot,
      basePrefix: this.basePrefix,
      save: this.save,
      audio: this.audio,
      pluginManager: this.pluginManager,
      getSnapshot: () => this._getPluginSnapshot(),
      openStation: (stationId) => this._openStation(stationId),
      cycleCameraPreset: () => this._cycleCameraPreset(),
      cycleLightingPreset: () => this._cycleLightingPreset(),
      toggleHudCompact: () => this._toggleHudCompact(),
      togglePlugin: (id) => this.pluginManager?.toggle(id),
      togglePluginsMenu: () => this._togglePluginsMenu(),
      openProgress: () => this._openProgressTracker(),
      notify: (msg, ms) => this.hud?.toast?.(msg, ms),
    };
  }

  _blurQuickControlFocus() {
    if (typeof document === 'undefined') return;
    const ae = document.activeElement;
    if (ae && typeof ae.blur === 'function' && ae.closest?.('.uip-quickdock, .uip-minimap, .plugins-popover')) {
      ae.blur();
    }
  }

  _cycleCameraPreset() {
    const preset = this.cameraCtl.cyclePreset();
    this._cameraPreset = preset.id;
    this.save.setPluginPrefs?.({ cameraPreset: preset.id });
    this.audio.play('click');
    this.hud?.toast?.(`📷 Cámara: ${preset.label}`);
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return preset;
  }

  _cycleLightingPreset() {
    const idx = LIGHTING_PRESET_ORDER.indexOf(this._lightingPreset);
    const nextId = LIGHTING_PRESET_ORDER[(idx + 1) % LIGHTING_PRESET_ORDER.length];
    const preset = this.room?.setLightingPreset
      ? this.room.setLightingPreset(nextId)
      : (LIGHTING_PRESETS[nextId] || LIGHTING_PRESETS.clinical_day);
    this._lightingPreset = preset.id;
    this.save.setPluginPrefs?.({ lightingPreset: preset.id });
    this.audio.play('click');
    this.hud?.toast?.(`💡 Iluminación: ${preset.label}`);
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return preset;
  }

  _applyHudCompact(compact, persist = true) {
    this._hudCompact = !!compact;
    if (typeof document !== 'undefined') {
      document.body?.classList.toggle('hud-compact', this._hudCompact);
    }
    if (persist) {
      this.save.setPluginPrefs?.({ hudCompact: this._hudCompact });
    }
  }

  _toggleHudCompact() {
    this._applyHudCompact(!this._hudCompact, true);
    this.audio.play('click');
    this.hud?.toast?.(this._hudCompact ? '👁️ HUD compacto activado (H)' : '👁️ HUD completo activado (H)');
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return this._hudCompact;
  }

  _toggleLabCoat() {
    const current = this.player.character?.getLabCoat?.() ?? this.labCoatOn;
    const next = !current;
    this.labCoatOn = next;
    this.player.character?.setLabCoat?.(next);
    this.save.setPluginPrefs?.({ labCoat: next });
    this.audio.play('click');
    this.hud?.setLabCoatState?.(next);
    this.hud?.toast?.(next ? '🥼 Bata de tecnólogo puesta' : '👕 Bata guardada en el casillero');
    return next;
  }

  _toggleMute(forceMuted) {
    const next = typeof forceMuted === 'boolean' ? forceMuted : !this.audio.muted;
    this.muted = !!next;
    this.audio.setMuted(this.muted);
    this.save.setPluginPrefs?.({ muted: this.muted });
    this.hud?.setMuteState?.(this.muted);
    if (!this.muted) this.audio.play('click');
    return this.muted;
  }

  _togglePluginsMenu() {
    if (this.mode === 'scanning') return;
    const opened = this.pluginManager?.toggleMenu();
    if (!opened) this._blurQuickControlFocus();
  }

  _openProgressTracker() {
    if (this.mode === 'scanning') return;
    this.pluginManager?.closeMenu?.();
    if (this.pluginManager && !this.pluginManager.isEnabled('progress-tracker')) {
      this.pluginManager.setEnabled('progress-tracker', true);
    }
    this._emitPluginEvent('openProgress');
  }

  _isProgressModalOpen() {
    if (typeof document === 'undefined') return false;
    const el = document.getElementById('uipProgressModal');
    return Boolean(el && !el.classList.contains('hidden'));
  }

  _closeProgressModal() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('uipProgressModal');
    if (!el || el.classList.contains('hidden')) return;
    const closeBtn = el.querySelector('#uipProgCloseX');
    if (closeBtn) closeBtn.click();
    else el.classList.add('hidden');
  }

  _openStation(stationId) {
    if (this.mode === 'scanning') return;
    if (stationId === 'wardrobe' || stationId === 'mri-wardrobe') {
      this._toggleLabCoat();
      return;
    }
    this._onOpenStation?.(stationId);
  }

  _returnToWalk() {
    if (this.mode === 'scanning') return;
    this.mode = 'walk';
    this.hud?.hideAllPanels?.();
    this.hud?.setTopBarVisible?.(true);
    this.cameraCtl.paused = false;
    this.player.enabled = true;
    this.input.reset();
    this._emitPluginEvent('modeChanged');
  }

  goToHospital() {
    const url = resolveRoute('hub', this.basePrefix);
    if (typeof window !== 'undefined' && window.location) {
      window.location.assign(url);
    }
    return url;
  }

  getNextRisShiftItem(currentUid = this.activeWorklistUid || null) {
    this.save.reload?.();
    return getNextWorklistItem(this.worklist, this.save.data, currentUid);
  }

  getNextRisShiftUrl(currentUid = this.activeWorklistUid || null) {
    const nextItem = this.getNextRisShiftItem(currentUid);
    if (!nextItem) {
      return resolveRoute('hub', this.basePrefix);
    }
    return buildWorklistEntryUrl(nextItem, {
      basePrefix: this.basePrefix,
      difficulty: this.difficulty,
      risShift: true,
    });
  }

  goToNextRisShift(currentUid = this.activeWorklistUid || null) {
    const url = this.getNextRisShiftUrl(currentUid);
    if (typeof window !== 'undefined' && window.location) {
      window.location.assign(url);
    }
    return url;
  }

  dismissLoadingScreen() {
    if (typeof document === 'undefined') return;
    const loading = document.getElementById('loading');
    if (loading) {
      loading.classList.add('fade-out');
      setTimeout(() => loading.classList.add('hidden'), 350);
    }
  }

  showBootError(err) {
    if (typeof window !== 'undefined') {
      window.__mbError?.('Error al iniciar el simulador: ' + (err?.message || err));
    }
  }

  startLoop() {
    if (this._running) return;
    this._running = true;
    this._lastFrameTime = performance.now();
    const loop = (now) => {
      if (!this._running) return;
      this._rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameTime) / 1000));
      this._lastFrameTime = now;
      this.update(dt);
      this.render();
    };
    this._rafId = requestAnimationFrame(loop);
  }

  stopLoop() {
    this._running = false;
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  async boot(initFn) {
    try {
      if (typeof initFn === 'function') {
        await initFn(this);
      } else if (typeof this.init === 'function') {
        await this.init();
      }
      this.dismissLoadingScreen();
      this.startLoop();
    } catch (err) {
      console.error('[Hospital 3D] Error al iniciar:', err);
      this.showBootError(err);
    }
  }

  update(dt) {
    this._time += dt;
    this.input.beginFrame();

    // Esc cierra overlays (plugins, bitácora, ayuda) antes de cerrar la estación activa
    if (this.input.state.exitPressed) {
      if (this._escConsumedByOverlay) {
        this._escConsumedByOverlay = false;
      } else if (this.pluginManager?.isMenuOpen?.()) {
        this.pluginManager.closeMenu();
      } else if (this._isProgressModalOpen()) {
        this._closeProgressModal();
      } else if (this.hud?.helpModal && !this.hud.helpModal.classList.contains('hidden')) {
        this.hud.helpModal.classList.add('hidden');
      } else if (this.mode !== 'walk' && this.mode !== 'scanning' && this.mode !== 'hub') {
        this._returnToWalk();
      }
    }

    // Atajos globales seguros (disponibles siempre salvo durante emisión)
    if (this.mode !== 'scanning') {
      if (this.input.state.hudCompactPressed && this.mode !== 'hub') {
        this._toggleHudCompact();
      }
      if (this.input.state.pluginsPressed) {
        this._togglePluginsMenu();
      }
    }

    this.room?.update?.(dt, this._time, this.mode === 'hub' ? null : this.player.position);
    this._beforeModeUpdate?.(dt);

    if (this.mode === 'walk') {
      if (this.input.state.minimapPressed) {
        const enabled = this.pluginManager?.toggle('minimap');
        this.audio.play('click');
        this.hud?.toast?.(enabled ? '🗺️ Minimapa activado (M)' : '🗺️ Minimapa oculto (M)');
      }
      if (this.input.state.cameraModePressed) {
        this._cycleCameraPreset();
      }
      if (this.input.state.lightingPressed) {
        this._cycleLightingPreset();
      }

      this.player.update(dt, this.input.state, this.cameraCtl.yaw);
      this.cameraCtl.update(dt, this.player.position);

      const st = this.room?.getNearestStation?.(this.player.position);
      if (st) {
        const keyTxt = this.input.isTouch ? 'Toca Usar' : 'Presiona E';
        this.hud?.showPrompt?.(`${keyTxt}: ${st.label}`);
        if (this.input.state.interactPressed) {
          this._openStation(st.id);
        }
      } else {
        this.hud?.showPrompt?.(null);
      }
    } else {
      this._onModeUpdate?.(dt);
    }

    this.pluginManager?.update(dt, this._getPluginSnapshot());
    this._escConsumedByOverlay = false;
    this.input.endFrame();
  }

  render() {
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.stopLoop();
    if (typeof window !== 'undefined') {
      if (this._onResizeBound) window.removeEventListener('resize', this._onResizeBound);
      if (this._onCaptureKeyDown) window.removeEventListener('keydown', this._onCaptureKeyDown, true);
    }
    this.pluginManager?.dispose?.();
    this.hud?.dispose?.();
    this.room?.dispose?.();
    this.player?.character?.dispose?.();
  }
}

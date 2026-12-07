// SimulatorGame.js — Controlador principal de Hospital TC & RM 3.0T Bloques
import * as THREE from 'three';
import { Physics } from '../core/Physics.js';
import { Input } from '../core/Input.js';
import { TouchControls } from '../core/TouchControls.js';
import { CameraController, CAMERA_PRESETS } from '../core/CameraController.js';
import { Audio } from '../core/Audio.js';
import { Save } from '../core/Save.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { PlayerController } from '../character/PlayerController.js';
import { HospitalRoom, LIGHTING_PRESETS } from '../world/HospitalRoom.js';
import { CT_CASES, DIFFICULTY_MODES, resetStateForCase, computeDoseMetrics } from './CTCases.js';
import { evaluatePositioning } from './CTEvaluator.js';
import { preloadDefaultScouts } from './ScoutRenderer.js';
import { MRI_SIM_URLS, MRI_COILS, createInitialMRIState, applyMRIMessage } from './MRIBridge.js';
import {
  MRI_CASES,
  MRI_COIL_CATALOG,
  computeMRIOrientationCode,
  resetMRIStateForCase,
  evaluateMRIPositioning,
} from './MRICases.js';
import {
  MRI_PLAN_CASES,
  LOCALIZER_SLICE_COUNT,
  LOCALIZER_SLICE_CENTER,
  DEFAULT_WINDOW_WIDTH,
  DEFAULT_WINDOW_LEVEL,
  createInitialMRIPlanState,
  evaluateMRIPlanning,
  preloadDefaultMRIDatasets,
  preloadMRIDatasetForAnatomy,
} from './MRIPlannerRenderer.js';
import { SimHUD } from '../ui/SimHUD.js';
import { buildServiceWorklist, getNextWorklistItem, getLinkedPlanCaseId } from './ServiceWorklist.js';
import { UIPluginManager } from '../ui/UIPluginManager.js';
import { createMinimapPlugin } from '../ui/plugins/MinimapPlugin.js';
import { createQuickControlsPlugin } from '../ui/plugins/QuickControlsPlugin.js';
import { createClinicalCoachPlugin } from '../ui/plugins/ClinicalCoachPlugin.js';
import { createProgressTrackerPlugin } from '../ui/plugins/ProgressTrackerPlugin.js';

const VALID_KV = new Set([80, 100, 120, 140]);
const VALID_PHASES = new Set(['none', 'arterial', 'portal']);
const LIGHTING_PRESET_ORDER = ['clinical_day', 'night_shift', 'high_contrast'];
const MRI_COIL_TABLE_Z = {
  head: -1.32,
  body: -2.06,
  spine: -2.06,
  shoulder: -1.88,
  knee: -2.88,
  none: 0,
};

export class SimulatorGame {
  constructor({ renderer, canvas }) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);

    this.physics = new Physics();
    this.input = new Input(canvas);
    this.touchCtl = new TouchControls(this.input, canvas, document.getElementById('ui-root'));
    this.cameraCtl = new CameraController(this.camera, this.input, this.physics);
    this.audio = new Audio();
    this.save = new Save();
    this.assetLoader = new AssetLoader();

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

    this.room = new HospitalRoom(this.ctx);

    this.mode = 'hub'; // 'hub' | 'walk' | 'order' | 'gantry' | 'console' | 'scanning' | 'results' | 'mri' | 'mri-gantry' | 'mri-results' | 'mri-console' | 'mri-plan-results'
    this.worklist = buildServiceWorklist(CT_CASES, MRI_CASES, MRI_PLAN_CASES);
    this.activeWorklistUid = null;
    this.mriMissionStep = 1;
    this.caseIndex = 0;
    this.difficulty = 'free'; // 'free' | 'residente' | 'urgencia'
    this.timeRemaining = 0;
    this.currentStreak = 0;
    this.labCoatOn = false;
    this._xrayActive = false;
    this._gantryTransparent = false;
    this._caseScanned = false;
    this._lastWarnBeepSec = null;

    this._cameraPreset = 'standard';
    this._lightingPreset = 'clinical_day';
    this._hudCompact = false;
    this._escConsumedByOverlay = false;
    this._stationsSnapshot = null;

    this.mriCaseIndex = 0;
    this.mriPlanCaseIndex = 0;
    this._magnetTransparent = false;
    this._mriInspectCam = { theta: 0.95, phi: 1.08, radius: 3.35 };
    this.mriState = {
      ...createInitialMRIState(),
      ...resetMRIStateForCase(MRI_CASES[0]),
    };
    this.mriPlanState = createInitialMRIPlanState(MRI_PLAN_CASES[0]);
    this.mriUrls = MRI_SIM_URLS;
    this.activeWing = 'tc';

    this.simState = resetStateForCase(CT_CASES[0]);
    this.missionStep = 1;
    this.hasPositioned = false;
    this._inspectCam = { theta: 0.9, phi: 1.08, radius: 3.1 };
    this._time = 0;

    this.hud = new SimHUD(document.getElementById('hud'), {
      input: this.input,
      audio: this.audio,
      touchCtl: this.touchCtl,
      onSelectCase: (id) => this._handleSelectCase(id),
      onSelectDifficulty: (modeKey) => this._handleSelectDifficulty(modeKey),
      onToggleLabCoat: () => this._toggleLabCoat(),
      onAcceptOrder: () => this._acceptOrder(),
      onStateChange: (patch) => this._updateSimState(patch),
      onCameraPreset: (preset) => this._setGantryCameraPreset(preset),
      onToggleGantryTransparent: () => this._toggleGantryTransparent(),
      onConfirmGantry: () => this._confirmGantry(),
      onAcquireScout: () => this._acquireScout(),
      onAcquireCT: () => this._fireCTScan(false),
      onRetry: () => this._retryCase(),
      onNextCase: () => this._nextCase(),
      onCloseStation: () => this._returnToWalk(),
      onSelectMRICoil: (coilId) => this._handleSelectMRICoil(coilId),
      onSelectMRITab: (tab) => this._handleSelectMRITab(tab),
      onTeleportWing: (wing) => this._teleportToWing(wing),
      onOpenMRI: (tab) => this._openMRIFromHUD(tab),
      onMRIPosChange: (patch) => this._updateMRIPosState(patch),
      onMRICameraPreset: (preset) => this._setMRICameraPreset(preset),
      onToggleMagnetTransparent: () => this._toggleMagnetTransparent(),
      onMRISelectCase: (idxOrDelta) => this._selectMRICase(idxOrDelta),
      onMRITransferIsocenter: () => this._transferMRIToIsocenter(),
      onMRIEvaluate: () => this._evaluateMRIPositioning(),
      onMRIRetry: () => this._retryMRICase(),
      onMRINextCase: () => this._nextMRICase(),
      onMRIPlanChange: (patch) => this._updateMRIPlanState(patch),
      onMRIPlanSelectCase: (delta) => this._selectMRIPlanCase(delta),
      onMRIPlanReset: () => this._resetMRIPlan(),
      onMRIPlanAcquire: () => this._acquireMRIPlanSequence(),
      onMRIPlanRetry: () => this._retryMRIPlan(),
      onMRIPlanNextCase: () => this._nextMRIPlanCase(),
      onOpenPlugins: () => this._togglePluginsMenu(),
      onOpenProgress: () => this._openProgressTracker(),
      onStepClick: (step) => this._handleStepClick(step),
      onMRIStepClick: (step) => this._handleMRIStepClick(step),
      onBackToService: () => this._openServiceHub(),
      onEnterWorld: (worldId) => this._enterWorld(worldId),
      onDispatchWorklistItem: (item) => this._dispatchWorklistItem(item),
      onAttendNextPatient: () => this._attendNextPatient(),
      onContinueMRIToPlanner: () => this._continueMRIToPlanner(),
      onInteractPrompt: () => this._handleInteractPrompt(),
    });

    this.pluginManager = new UIPluginManager({
      hostRoot: document.getElementById('ui-root'),
      save: this.save,
      audio: this.audio,
      onNotify: (msg, ms) => this.hud.toast(msg, ms),
    });
    this.pluginManager.register(createMinimapPlugin());
    this.pluginManager.register(createQuickControlsPlugin());
    this.pluginManager.register(createClinicalCoachPlugin());
    this.pluginManager.register(createProgressTrackerPlugin());

    // Capturar Escape antes de que los overlays cierren en fase de burbujeo para evitar doble cierre de estación
    this._onCaptureKeyDown = (e) => {
      if ((e.code === 'Escape' || e.key === 'Escape') && !e.repeat) {
        if (this.pluginManager?.isMenuOpen?.() || this._isProgressModalOpen()) {
          this._escConsumedByOverlay = true;
        }
      }
    };
    window.addEventListener('keydown', this._onCaptureKeyDown, true);

    this._onWindowMessage = (e) => this._handleMRIMessage(e);
    window.addEventListener('message', this._onWindowMessage);
  }

  get currentCase() {
    return CT_CASES[this.caseIndex];
  }

  _isTimedMode() {
    if (this.difficulty === 'free') return false;
    const cfg = DIFFICULTY_MODES?.[this.difficulty];
    return cfg ? cfg.timed !== false : true;
  }

  _computeCaseTimerSec(clinicalCase, modeKey) {
    if (modeKey === 'free') return 0;
    const cfg = DIFFICULTY_MODES?.[modeKey];
    if (cfg && cfg.timed === false) return 0;
    const base = Number.isFinite(clinicalCase?.shiftTimeSec) ? clinicalCase.shiftTimeSec : 120;
    const mult =
      cfg?.timeScale ??
      cfg?.timeMultiplier ??
      cfg?.timeFactor ??
      (modeKey === 'urgencia' ? 0.65 : 1.0);
    return Math.max(30, Math.round(base * mult));
  }

  async init(initialCaseParam) {
    let modoParam = null;
    let alaParam = null;
    let mundoParam = null;
    try {
      const qs = new URLSearchParams(location.search);
      modoParam = qs.get('modo');
      alaParam = qs.get('ala');
      mundoParam = qs.get('mundo');
    } catch (_) {}

    if (modoParam && (DIFFICULTY_MODES?.[modoParam] || ['free', 'residente', 'urgencia'].includes(modoParam))) {
      this.difficulty = modoParam;
    }

    const worldOverride = String(alaParam || mundoParam || '').toLowerCase();
    const hasDeepLink = Boolean(
      initialCaseParam || worldOverride === 'rm' || worldOverride === 'mri' || worldOverride === 'tc' || worldOverride === 'ct'
    );

    const nextItem = getNextWorklistItem(this.worklist, this.save.data, null);
    let initialWorld = nextItem?.world === 'rm' ? 'rm' : 'tc';
    if (worldOverride === 'rm' || worldOverride === 'mri') {
      initialWorld = 'rm';
    } else if (worldOverride === 'tc' || worldOverride === 'ct' || initialCaseParam) {
      initialWorld = 'tc';
    }

    await this.room.build(initialWorld);
    this.activeWing = initialWorld;
    this._stationsSnapshot = null;

    const spawn = this.room.getWorldSpawnPoint(initialWorld);
    this.player.setCheckpoint(spawn.pos, spawn.yaw);
    this.player.respawn(spawn.pos, spawn.yaw);

    // Restaurar preferencias guardadas de cámara, iluminación y HUD compacto
    const prefs = this.save.getPluginPrefs?.() || {};
    if (prefs.cameraPreset && CAMERA_PRESETS[prefs.cameraPreset]) {
      const camPreset = this.cameraCtl.setPreset(prefs.cameraPreset);
      this._cameraPreset = camPreset.id;
    }
    if (prefs.lightingPreset && LIGHTING_PRESETS[prefs.lightingPreset]) {
      const lightPreset = this.room.setLightingPreset(prefs.lightingPreset);
      this._lightingPreset = lightPreset.id;
    }
    if (typeof prefs.hudCompact === 'boolean') {
      this._applyHudCompact(prefs.hudCompact, false);
    }

    // Inicializar estado RM 3.0T en la sala 3D y HUD
    this.room.updateMRI?.(this.mriState);
    this.hud.syncMRIState?.(this.mriState);
    this.hud.setActiveWing?.(this.activeWing);

    // Sincronizar estado inicial de bata del personaje
    this.labCoatOn = !!this.player.character?.getLabCoat?.();

    // Soportar ?caso=1..10 o ?caso=<id>
    if (initialCaseParam) {
      const idx = CT_CASES.findIndex(
        (c) => c.id === initialCaseParam || String(c.index) === String(initialCaseParam)
      );
      if (idx >= 0) this.caseIndex = idx;
    }
    this._loadCase(this.caseIndex, false);

    // Montar plugins UI una vez construida la sala y cargado el estado clínico inicial
    this.pluginManager.mountAll(this._createPluginApi());
    this._emitPluginEvent('presetChanged');

    if (hasDeepLink) {
      this._switchWorld(initialWorld, { silent: true });
      this.hud.setTopBarVisible(true);
      this.mode = 'walk';
      this.cameraCtl.paused = false;
      this.player.enabled = true;
      this._emitPluginEvent('modeChanged');
      if (initialCaseParam) {
        this.hud.toast(`☢️ Caso cargado: ${this.currentCase.title}`);
      }
    } else {
      this._openServiceHub({ previewWorld: initialWorld, silent: true });
    }

    preloadDefaultScouts((_caseId, view) => {
      if (this.mode === 'console') {
        const dm = typeof computeDoseMetrics === 'function' ? computeDoseMetrics(this.simState, this.currentCase) : null;
        this.hud.syncConsoleAll(this.currentCase, this.simState, dm);
      } else if (view === 'AXIAL' && this.mode === 'results') {
        this.hud.refreshCTResultsCanvases?.();
      }
    });

    preloadDefaultMRIDatasets((kind, _detail, loadedAnat) => {
      this._handleMRIDatasetLoaded(kind, loadedAnat);
    });
  }

  _handleMRIDatasetLoaded(kind, loadedAnat) {
    const plannerVisible = this.mode === 'mri-console'
      || (this.hud?.mriConsoleModal && !this.hud.mriConsoleModal.classList.contains('hidden'));
    if (kind === 'localizer' && plannerVisible && (this.currentMRIPlanCase?.anatomy || 'brain') === loadedAnat) {
      this.hud.syncMRIPlanner(this.currentMRIPlanCase, this.mriPlanState);
    } else if (kind === 'atlas') {
      if (this.mode === 'mri-plan-results') {
        this.hud.refreshMRIPlanResultsCanvases?.();
      } else if (this.mode === 'mri-results') {
        this.hud.refreshPosiCoilReferenceCanvas?.();
      }
    }
  }

  _ensureMRIAnatomyLoaded(anatomy = 'brain') {
    const targetAnat = anatomy || 'brain';
    preloadMRIDatasetForAnatomy(targetAnat, (kind, _detail, loadedAnat) => {
      this._handleMRIDatasetLoaded(kind, loadedAnat);
    });
  }

  _getStationsSnapshot() {
    if (this._stationsSnapshot && this._stationsSnapshot.length > 0) {
      return this._stationsSnapshot;
    }
    const raw = this.room.getStations?.() || this.room.stations || [];
    if (raw.length === 0) return [];
    this._stationsSnapshot = raw.map((st) => ({
      id: st.id,
      label: st.label,
      x: st.pos.x,
      z: st.pos.z,
      wing: st.pos.x >= 11.25 ? 'rm' : 'tc',
    }));
    return this._stationsSnapshot;
  }

  _getPluginSnapshot() {
    return {
      mode: this.mode,
      activeWing: this.activeWing,
      missionStep: this.missionStep,
      mriMissionStep: this.mriMissionStep,
      difficulty: this.difficulty,
      playerPos: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
      },
      playerYaw: this.player.yaw,
      cameraYaw: this.cameraCtl.yaw,
      stations: this._getStationsSnapshot(),
      currentCase: this.currentCase,
      simState: this.simState,
      currentMRICase: this.currentMRICase,
      mriState: this.mriState,
      currentMRIPlanCase: this.currentMRIPlanCase,
      mriPlanState: this.mriPlanState,
      cameraPreset: this._cameraPreset,
      lightingPreset: this._lightingPreset,
      hudCompact: this._hudCompact,
      isTouch: !!this.input.isTouch,
      xrayActive: !!this._xrayActive,
    };
  }

  _emitPluginEvent(evt, payload = null) {
    this.pluginManager?.emit(evt, payload ?? this._getPluginSnapshot());
  }

  _createPluginApi() {
    return {
      uiRoot: document.getElementById('ui-root'),
      hudRoot: document.getElementById('hud'),
      save: this.save,
      audio: this.audio,
      pluginManager: this.pluginManager,
      getSnapshot: () => this._getPluginSnapshot(),
      teleportWing: (wing) => this._teleportToWing(wing),
      openStation: (stationId) => this._openStation(stationId),
      openMRI: (tab) => this._openMRIFromHUD(tab),
      selectCTCase: (caseId) => this._jumpToCTCase(caseId),
      selectMRICase: (idxOrId) => this._jumpToMRICase(idxOrId),
      selectMRIPlanCase: (idxOrId) => this._jumpToMRIPlanCase(idxOrId),
      cycleCameraPreset: () => this._cycleCameraPreset(),
      cycleLightingPreset: () => this._cycleLightingPreset(),
      toggleHudCompact: () => this._toggleHudCompact(),
      togglePlugin: (id) => this.pluginManager?.toggle(id),
      togglePluginsMenu: () => this._togglePluginsMenu(),
      openProgress: () => this._openProgressTracker(),
      notify: (msg, ms) => this.hud.toast(msg, ms),
    };
  }

  _blurQuickControlFocus() {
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
    this.hud.toast(`📷 Cámara: ${preset.label}`);
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return preset;
  }

  _cycleLightingPreset() {
    const idx = LIGHTING_PRESET_ORDER.indexOf(this._lightingPreset);
    const nextId = LIGHTING_PRESET_ORDER[(idx + 1) % LIGHTING_PRESET_ORDER.length];
    const preset = this.room.setLightingPreset(nextId);
    this._lightingPreset = preset.id;
    this.save.setPluginPrefs?.({ lightingPreset: preset.id });
    this.audio.play('click');
    this.hud.toast(`💡 Iluminación: ${preset.label}`);
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return preset;
  }

  _applyHudCompact(compact, persist = true) {
    this._hudCompact = !!compact;
    document.body?.classList.toggle('hud-compact', this._hudCompact);
    if (persist) {
      this.save.setPluginPrefs?.({ hudCompact: this._hudCompact });
    }
  }

  _toggleHudCompact() {
    this._applyHudCompact(!this._hudCompact, true);
    this.audio.play('click');
    this.hud.toast(this._hudCompact ? '👁️ HUD compacto activado (H)' : '👁️ HUD completo activado (H)');
    this._blurQuickControlFocus();
    this._emitPluginEvent('presetChanged');
    return this._hudCompact;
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
    const el = document.getElementById('uipProgressModal');
    return Boolean(el && !el.classList.contains('hidden'));
  }

  _closeProgressModal() {
    const el = document.getElementById('uipProgressModal');
    if (!el || el.classList.contains('hidden')) return;
    const closeBtn = el.querySelector('#uipProgCloseX');
    if (closeBtn) closeBtn.click();
    else el.classList.add('hidden');
  }

  _handleStepClick(step) {
    if (this.mode === 'scanning') return;
    if (step === 1) {
      this._openStation('order');
      return;
    }
    const targetId = step === 2 ? 'gantry' : step === 3 ? 'console' : null;
    if (!targetId) return;
    if (this.activeWing !== 'tc') this._switchWorld('tc');
    const stations = this.room.getStations?.() || this.room.stations || [];
    const st = stations.find((s) => s.id === targetId);
    if (!st) return;
    const dist = Math.hypot(this.player.position.x - st.pos.x, this.player.position.z - st.pos.z);
    if (dist <= st.radius + 1.5) {
      this._openStation(targetId);
      return;
    }
    if (this.mode !== 'walk') this._returnToWalk();
    const updatedDist = Math.hypot(this.player.position.x - st.pos.x, this.player.position.z - st.pos.z);
    this.hud.toast(
      step === 2
        ? `🎯 Sigue la línea amarilla hacia el Escáner TC (${updatedDist.toFixed(1)} m) y pulsa E`
        : `⚡ Cruza la puerta plomada hacia la Consola TC (${updatedDist.toFixed(1)} m) y pulsa E`,
      2400
    );
  }

  _handleInteractPrompt() {
    if (this.mode !== 'walk') return;
    const st = this.room.getNearestStation(this.player.position);
    if (st) {
      this._openStation(st.id);
    }
  }

  _switchWorld(worldId, { silent = false } = {}) {
    const target = String(worldId || 'tc').toLowerCase() === 'rm' ? 'rm' : 'tc';
    const changed = this.activeWing !== target || this.room.activeWorld !== target;
    this.activeWing = target;
    this.room.setActiveWorld?.(target);
    this._stationsSnapshot = null;
    const pt = this.room.getWorldSpawnPoint?.(target) || this.room.getWingTeleportPoint?.(target);
    if (pt?.pos) {
      this.player.setCheckpoint?.(pt.pos, pt.yaw ?? 0);
      this.player.respawn(pt.pos, pt.yaw ?? 0);
    }
    this._syncWingHUD();
    if (changed) {
      this._emitPluginEvent('modeChanged');
    }
    if (!silent) {
      this.audio.play('portal');
    }
    return target;
  }

  _buildHubState(nextItem = null) {
    const next = nextItem || getNextWorklistItem(this.worklist, this.save.data, this.activeWorklistUid);
    return {
      save: this.save,
      worklist: this.worklist,
      nextItem: next,
      difficulty: this.difficulty,
      labCoat: this.labCoatOn,
      coins: this.save.data.coins,
      xp: this.save.data.xp,
      rank: this.save.getRank(),
      bestStreak: this.save.data.bestStreak || 0,
    };
  }

  _openServiceHub({ previewWorld = null, silent = false } = {}) {
    if (this.mode === 'scanning') return;
    this._closeProgressModal();
    this.pluginManager?.closeMenu?.();
    this._setGantryTransparent(false);
    this._setMagnetTransparent(false);
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.hud.setXRayBanner(false);

    const nextItem = getNextWorklistItem(this.worklist, this.save.data, this.activeWorklistUid);
    const preview = String(previewWorld || nextItem?.world || this.activeWing || 'tc').toLowerCase() === 'rm'
      ? 'rm'
      : 'tc';
    this.activeWing = preview;
    this.room.setActiveWorld?.(preview);
    this._stationsSnapshot = null;

    this.mode = 'hub';
    this.hud.showServiceHub(this._buildHubState(nextItem));
    this._emitPluginEvent('modeChanged');
    if (!silent) this.audio.play('click');
  }

  _enterWorld(worldId) {
    if (this.mode === 'scanning') return;
    this._closeProgressModal();
    this.pluginManager?.closeMenu?.();
    const target = this._switchWorld(worldId, { silent: false });
    this.hud.setTopBarVisible(true);
    this._returnToWalk();
    this.hud.toast(
      target === 'rm'
        ? '🧲 Mundo RM 3.0T activo — Paso 1: PosiCoil 3D (Zona IV) → Paso 2: Planificador RM (Zona III)'
        : '☢️ Mundo TC activo — Revisa la Orden Médica en Recepción o camina al Escáner TC',
      3000
    );
  }

  _dispatchWorklistItem(item) {
    if (!item || this.mode === 'scanning') return;
    this._closeProgressModal();
    this.pluginManager?.closeMenu?.();
    this.activeWorklistUid = item.uid;
    this.hud.setTopBarVisible(true);

    if (item.world === 'rm') {
      this._switchWorld('rm', { silent: true });
      if (item.track === 'planificador') {
        const idx = MRI_PLAN_CASES.findIndex((c) => c.id === item.caseId);
        this.mriPlanCaseIndex = idx >= 0 ? idx : (item.caseIndex ?? 0);
        const c = this.currentMRIPlanCase;
        this.mriPlanState = createInitialMRIPlanState(c);
        this.mriState.region = c.title.split('(')[0].trim();
        this.mriState.sequence = c.sequenceType;
        this.mriState.planificadorReady = true;
        this.mriMissionStep = 2;
        this.room.setMRIMissionStep?.(2);
        this.room.updateMRI?.(this.mriState);
        this._openMRIPlanner();
        this.hud.toast(`🧠 Planificador RM 3.0T: ${c.title}`);
      } else {
        const idx = MRI_CASES.findIndex((c) => c.id === item.caseId);
        this.mriCaseIndex = idx >= 0 ? idx : (item.caseIndex ?? 0);
        const c = this.currentMRICase;
        const prevReady = this.mriState.planificadorReady;
        this.mriState = {
          ...createInitialMRIState(),
          ...resetMRIStateForCase(c),
          planificadorReady: prevReady,
        };
        const linkedPlanId = item.linkedPlanCaseId || getLinkedPlanCaseId(c.id);
        const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedPlanId);
        if (linkedIdx >= 0) {
          this.mriPlanCaseIndex = linkedIdx;
          this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
        }
        this.mriMissionStep = 1;
        this.room.setMRIMissionStep?.(1);
        this.room.updateMRI?.(this.mriState);
        this._openMRIGantry();
        this.hud.toast(`🧲 Paso 1 PosiCoil 3D: ${c.title}`);
      }
    } else {
      this._switchWorld('tc', { silent: true });
      const idx = CT_CASES.findIndex((c) => c.id === item.caseId);
      this._loadCase(idx >= 0 ? idx : (item.caseIndex ?? 0), false);
      this._openStation('order');
      this.hud.toast(`☢️ Paciente TC: ${this.currentCase.title}`);
    }
  }

  _attendNextPatient() {
    if (this.mode === 'scanning') return;
    const nextItem = getNextWorklistItem(this.worklist, this.save.data, this.activeWorklistUid);
    if (nextItem) {
      this._dispatchWorklistItem(nextItem);
    }
  }

  _continueMRIToPlanner() {
    if (this.mode === 'scanning') return;
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    const linkedId = getLinkedPlanCaseId(this.currentMRICase?.id);
    const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
    if (linkedIdx >= 0) {
      this.mriPlanCaseIndex = linkedIdx;
      this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    }
    this._ensureMRIAnatomyLoaded(this.currentMRIPlanCase?.anatomy || 'brain');
    this.mriMissionStep = 2;
    this.room.setMRIMissionStep?.(2);
    this.mriState.region = this.currentMRIPlanCase.title.split('(')[0].trim();
    this.mriState.sequence = this.currentMRIPlanCase.sequenceType;
    this.mriState.planificadorReady = true;
    this.room.updateMRI?.(this.mriState);
    this._openMRIPlanner();
  }

  _handleMRIStepClick(step) {
    if (this.mode === 'scanning') return;
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    const targetStep = step === 2 ? 2 : 1;
    this.mriMissionStep = targetStep;
    this.room.setMRIMissionStep?.(targetStep);
    if (targetStep === 2) {
      this._openMRIPlanner();
    } else {
      this._openMRIGantry();
    }
  }

  _jumpToCTCase(caseId) {
    if (this.mode === 'scanning') return;
    const idx = CT_CASES.findIndex((c) => c.id === caseId || String(c.index) === String(caseId));
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    if (this.activeWing !== 'tc') {
      this._switchWorld('tc', { silent: true });
    }
    this.activeWorklistUid = `ct:${CT_CASES[idx].id}`;
    this._loadCase(idx, false);
    this._openStation('order');
  }

  _jumpToMRICase(idxOrId) {
    if (this.mode === 'scanning') return;
    const idx = typeof idxOrId === 'number'
      ? ((Math.floor(idxOrId) % MRI_CASES.length) + MRI_CASES.length) % MRI_CASES.length
      : MRI_CASES.findIndex((c) => c.id === idxOrId);
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    this.mriCaseIndex = idx;
    this.activeWorklistUid = `pos:${MRI_CASES[idx].id}`;
    const c = this.currentMRICase;
    const prevReady = this.mriState.planificadorReady;
    this.mriState = {
      ...createInitialMRIState(),
      ...resetMRIStateForCase(c),
      planificadorReady: prevReady,
    };
    this.mriMissionStep = 1;
    this.room.setMRIMissionStep?.(1);
    this._openMRIGantry();
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast(`🧲 Caso RM ${c.index}/${MRI_CASES.length}: ${c.title}`);
  }

  _jumpToMRIPlanCase(idxOrId) {
    if (this.mode === 'scanning') return;
    const idx = typeof idxOrId === 'number'
      ? ((Math.floor(idxOrId) % MRI_PLAN_CASES.length) + MRI_PLAN_CASES.length) % MRI_PLAN_CASES.length
      : MRI_PLAN_CASES.findIndex((c) => c.id === idxOrId);
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    this.mriPlanCaseIndex = idx;
    this.activeWorklistUid = `plan:${MRI_PLAN_CASES[idx].id}`;
    const c = this.currentMRIPlanCase;
    this._ensureMRIAnatomyLoaded(c.anatomy || 'brain');
    this.mriPlanState = createInitialMRIPlanState(c);
    this.mriState.region = c.title.split('(')[0].trim();
    this.mriState.sequence = c.sequenceType;
    this.mriState.planificadorReady = true;
    this.mriMissionStep = 2;
    this.room.setMRIMissionStep?.(2);
    this.room.updateMRI?.(this.mriState);
    this._openMRIPlanner();
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast(`🧠 Caso Planificador RM ${c.index}/${MRI_PLAN_CASES.length}: ${c.title}`);
  }

  _loadCase(idx, notify = true) {
    this.caseIndex = (idx + CT_CASES.length) % CT_CASES.length;
    this.simState = resetStateForCase(this.currentCase);
    this.missionStep = 1;
    this.hasPositioned = false;
    this._xrayActive = false;
    this._caseScanned = false;
    this.timeRemaining = this._computeCaseTimerSec(this.currentCase, this.difficulty);
    this._lastWarnBeepSec = null;

    this.room.setMissionStep(1);
    this.room.setContrastInjecting?.(false);
    if (this.currentCase.patientProfile) {
      this.room.patient?.setPatientProfile?.(this.currentCase.patientProfile);
    }

    this._sync3DFromState();
    this._refreshTopHUD();
    this.hud.updateTimer(this.timeRemaining, this.activeWing === 'tc' && this._isTimedMode());
    this._emitPluginEvent('ctStateChanged');

    if (notify) this.hud.toast(`Nuevo caso: ${this.currentCase.title}`);
  }

  _sync3DFromState() {
    const s = this.simState;
    this.room.scanner.setState({
      tableYCm: s.tableYCm,
      tableZCm: s.tableZCm,
      tiltDeg: s.tiltDeg,
      lasersOn: s.lasersOn,
    });
    this.room.patient.setState({
      orientation: s.orientation,
      arms: s.arms,
      accessory: s.accessory,
      guidesVisible: s.guidesVisible,
    });

    const doseMetrics = typeof computeDoseMetrics === 'function'
      ? computeDoseMetrics(s, this.currentCase)
      : null;

    this.room.scanner?.setDisplayData?.({
      tableYCm: s.tableYCm,
      tableZCm: s.tableZCm,
      tiltDeg: s.tiltDeg,
      kV: s.kV ?? 120,
      mAs: s.mAs ?? 180,
      lasersOn: s.lasersOn,
      xrayActive: this._xrayActive,
    });

    this.room.updateConsoleScreens?.({
      clinicalCase: this.currentCase,
      state: s,
      doseMetrics,
      xrayActive: this._xrayActive,
    });
  }

  _refreshTopHUD() {
    this.hud.updateTopHUD({
      clinicalCase: this.currentCase,
      step: this.missionStep,
      coins: this.save.data.coins,
      xp: this.save.data.xp,
      rank: this.save.getRank(),
      difficulty: this.difficulty,
      streak: this.currentStreak,
      labCoat: this.labCoatOn,
      activeWing: this.activeWing,
      mriState: this.mriState,
      mriMissionStep: this.mriMissionStep,
    });
    if (this.mode === 'hub') {
      this.hud.syncServiceHub?.(this._buildHubState());
    }
  }

  _syncWingHUD() {
    this.hud.setActiveWing?.(this.activeWing);
    this._refreshTopHUD();
    this.hud.updateTimer(this.timeRemaining, this.activeWing === 'tc' && this._isTimedMode());
  }

  _toggleLabCoat() {
    const current = this.player.character?.getLabCoat?.() ?? this.labCoatOn;
    const next = !current;
    this.labCoatOn = next;
    this.player.character?.setLabCoat?.(next);
    this.audio.play('click');
    this.hud.setLabCoatState(next);
    if (this.mode === 'hub') {
      this.hud.syncServiceHub?.(this._buildHubState());
    }
    this.hud.toast(next ? '🥼 Bata de tecnólogo puesta' : '👕 Bata guardada en el casillero');
  }

  _handleSelectDifficulty(modeKey) {
    if (this.mode === 'scanning') return;
    const valid = DIFFICULTY_MODES ? Object.prototype.hasOwnProperty.call(DIFFICULTY_MODES, modeKey) : ['free', 'residente', 'urgencia'].includes(modeKey);
    if (!valid || modeKey === this.difficulty) return;

    this.difficulty = modeKey;
    this.currentStreak = 0;
    this._caseScanned = false;
    this.timeRemaining = this._computeCaseTimerSec(this.currentCase, this.difficulty);
    this._lastWarnBeepSec = null;

    this._refreshTopHUD();
    this.hud.updateTimer(this.timeRemaining, this.activeWing === 'tc' && this._isTimedMode());
    if (this.mode === 'order') {
      this.hud.showOrderModal(this.currentCase, this.save, this.difficulty);
    } else if (this.mode === 'hub') {
      this.hud.syncServiceHub?.(this._buildHubState());
    }
    this._emitPluginEvent('difficultyChanged');

    const label = DIFFICULTY_MODES?.[modeKey]?.label || modeKey;
    this.hud.toast(`Modo cambiado: ${label}`);
  }

  _openStation(stationId) {
    if (this.mode === 'scanning') return;
    if (stationId === 'wardrobe' || stationId === 'mri-wardrobe') {
      this._toggleLabCoat();
      return;
    }
    if (stationId === 'mri-gantry') {
      this._openMRIGantry();
      return;
    }
    if (stationId === 'mri-console') {
      this._openMRIPlanner();
      return;
    }

    this.audio.play('click');
    this.input.reset();
    this.player.enabled = false;
    this.hud.showPrompt(null);

    if (stationId === 'order') {
      this._setGantryTransparent(false);
      this.mode = 'order';
      this.cameraCtl.paused = true;
      this.hud.showOrderModal(this.currentCase, this.save, this.difficulty);
      this._emitPluginEvent('modeChanged');
    } else if (stationId === 'gantry') {
      this.mode = 'gantry';
      this.hasPositioned = true;
      this.cameraCtl.paused = true;
      this._setGantryCameraPreset('free');
      this.hud.showGantryPanel(this.currentCase, this.simState);
      this._emitPluginEvent('modeChanged');
      this._emitPluginEvent('ctStateChanged');
    } else if (stationId === 'console') {
      this._setGantryTransparent(false);
      this.mode = 'console';
      this.cameraCtl.paused = true;
      // Cámara mirando por el vidrio plomado hacia el escáner
      this.camera.position.set(5.4, 2.25, -2.0);
      this.camera.lookAt(this.room.scanner.getFocusPoint());
      const dm = typeof computeDoseMetrics === 'function' ? computeDoseMetrics(this.simState, this.currentCase) : null;
      this.hud.showConsoleModal(this.currentCase, this.simState, this.hasPositioned, dm);
      this._emitPluginEvent('modeChanged');
    }
  }

  _returnToWalk() {
    if (this.mode === 'scanning') return;
    this._setGantryTransparent(false);
    this._setMagnetTransparent(false);
    this.mode = 'walk';
    this.hud.hideAllPanels();
    this.hud.setTopBarVisible(true);
    this.hud.setXRayBanner(false);
    this.cameraCtl.paused = false;
    this.player.enabled = true;
    this.input.reset();
    this._emitPluginEvent('modeChanged');
  }

  get currentMRICase() {
    return MRI_CASES[this.mriCaseIndex] || MRI_CASES[0];
  }

  _setMagnetTransparent(enabled) {
    this._magnetTransparent = !!enabled;
    this.room.mriScanner?.setMagnetTransparent?.(this._magnetTransparent);
    this.hud.setMagnetTransparentUI?.(this._magnetTransparent);
  }

  _toggleMagnetTransparent() {
    this._setMagnetTransparent(!this._magnetTransparent);
  }

  _setMRICameraPreset(preset) {
    if (preset === 'lat') this._mriInspectCam = { theta: Math.PI / 2, phi: 1.50, radius: 3.35 };
    else if (preset === 'front') this._mriInspectCam = { theta: 0.02, phi: 1.40, radius: 3.60 };
    else if (preset === 'top') this._mriInspectCam = { theta: 0.02, phi: 0.22, radius: 3.45 };
    else this._mriInspectCam = { theta: 0.95, phi: 1.08, radius: 3.35 };

    this._setMagnetTransparent(preset === 'lat' || preset === 'top');
    this.hud.setMRICamPreset?.(preset);
  }

  _openMRIGantry() {
    if (this.mode === 'scanning') return;
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    this._setGantryTransparent(false);
    this.hud.setTopBarVisible(true);
    this.audio.play('click');
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.mode = 'mri-gantry';
    this.mriMissionStep = 1;
    this.room.setMRIMissionStep?.(1);
    this._syncWingHUD();
    this._setMRICameraPreset('free');
    this.room.updateMRI?.(this.mriState);
    this.hud.showMRIGantryPanel(this.currentMRICase, this.mriState);
    this._ensureMRIAnatomyLoaded(
      MRI_PLAN_CASES.find((p) => p.id === getLinkedPlanCaseId(this.currentMRICase?.id))?.anatomy || 'brain'
    );
    this._emitPluginEvent('modeChanged');
    this._emitPluginEvent('mriStateChanged');
  }

  _selectMRICase(idxOrDelta) {
    if (typeof idxOrDelta === 'number' && Math.abs(idxOrDelta) <= 1) {
      this.mriCaseIndex = (this.mriCaseIndex + idxOrDelta + MRI_CASES.length) % MRI_CASES.length;
    } else if (typeof idxOrDelta === 'number') {
      this.mriCaseIndex = ((idxOrDelta % MRI_CASES.length) + MRI_CASES.length) % MRI_CASES.length;
    }
    const c = this.currentMRICase;
    this._ensureMRIAnatomyLoaded(
      MRI_PLAN_CASES.find((p) => p.id === getLinkedPlanCaseId(c?.id))?.anatomy || 'brain'
    );
    const prevReady = this.mriState.planificadorReady;
    this.mriState = {
      ...createInitialMRIState(),
      ...resetMRIStateForCase(c),
      planificadorReady: prevReady,
    };
    this.room.updateMRI?.(this.mriState);
    this._refreshTopHUD();
    if (this.mode === 'mri-gantry') {
      this.hud.showMRIGantryPanel(c, this.mriState);
    }
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast(`🧲 Caso RM ${c.index}/${MRI_CASES.length}: ${c.title}`);
  }

  _updateMRIPosState(patch = {}) {
    const s = this.mriState;
    if (patch.activeCoil !== undefined) {
      s.activeCoil = patch.activeCoil;
      const cat = MRI_COIL_CATALOG.find((c) => c.id === s.activeCoil);
      s.coilConfig = cat?.configs?.[0]?.id || '';
      if (cat && cat.id !== 'none') s.region = cat.shortLabel;
      s.inIsocenter = false;
    }
    if (patch.coilConfig !== undefined) s.coilConfig = patch.coilConfig;
    if (patch.entry === 'HF' || patch.entry === 'FF') s.entry = patch.entry;
    if (patch.posture === 'SUPINE' || patch.posture === 'PRONE') s.posture = patch.posture;
    s.orientation = computeMRIOrientationCode(s.entry, s.posture);

    if (patch.arms === 'down' || patch.arms === 'up') s.arms = patch.arms;
    if (patch.toggleRfPads) s.rfPads = !s.rfPads;
    if (patch.toggleEarProtection) s.earProtection = !s.earProtection;
    if (patch.toggleLasers) s.lasersOn = !s.lasersOn;
    if (patch.toggleGuides) s.guidesVisible = !s.guidesVisible;

    if (typeof patch.tableZCm === 'number') {
      s.tableZCm = Math.max(-140, Math.min(30, Math.round(patch.tableZCm)));
      s.inIsocenter = false;
    }
    if (typeof patch.tableXMm === 'number') {
      s.tableXMm = Math.max(-40, Math.min(40, Math.round(patch.tableXMm)));
    }
    if (patch.nudge === 'z') {
      s.tableZCm = Math.max(-140, Math.min(30, (s.tableZCm || 0) + (patch.delta || 0)));
      s.inIsocenter = false;
    } else if (patch.nudge === 'x') {
      s.tableXMm = Math.max(-40, Math.min(40, (s.tableXMm || 0) + (patch.delta || 0)));
    }
    if (typeof patch.inIsocenter === 'boolean') s.inIsocenter = patch.inIsocenter;

    const coilShort = MRI_COIL_CATALOG.find((c) => c.id === s.activeCoil)?.shortLabel || 'Sin antena';
    s.statusText = `${this.currentMRICase.region} · ${coilShort}`;

    this.room.updateMRI?.(s);
    this.hud.syncMRIState?.(s);
    this.hud.syncMRIGantryControls?.(this.currentMRICase, s);
    this._refreshTopHUD();
    this._emitPluginEvent('mriStateChanged');
  }

  _transferMRIToIsocenter() {
    this.mriState.inIsocenter = true;
    this.mriState.scanning = true;
    this.room.updateMRI?.(this.mriState);
    this.hud.syncMRIGantryControls?.(this.currentMRICase, this.mriState);
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast('🧲 Camilla transferida al isocentro B0 (3.0T)');
    setTimeout(() => {
      this.mriState.scanning = false;
      this.room.updateMRI?.(this.mriState);
      this._emitPluginEvent('mriStateChanged');
    }, 900);
  }

  _evaluateMRIPositioning() {
    if (this.mode === 'scanning' || this.mriState.scanning) return;
    this.mode = 'scanning';
    this.mriState.inIsocenter = true;
    this.mriState.scanning = true;
    this.room.updateMRI?.(this.mriState);
    this._ensureMRIAnatomyLoaded(
      MRI_PLAN_CASES.find((p) => p.id === getLinkedPlanCaseId(this.currentMRICase?.id))?.anatomy || 'brain'
    );
    this._emitPluginEvent('modeChanged');
    this._emitPluginEvent('mriStateChanged');
    this.audio.play('beep');
    this.hud.toast('🧲 Transfiriendo a isocentro y evaluando posicionamiento RM...', 1200);

    setTimeout(() => {
      this.mriState.scanning = false;
      this.mriState.posicoilReady = true;
      this.mriMissionStep = 2;
      this.room.setMRIMissionStep?.(2);
      this.room.updateMRI?.(this.mriState);
      const evalRes = evaluateMRIPositioning(this.currentMRICase, this.mriState);
      this.mriState.lastScore = evalRes.score;
      this.mriState.completedCount = (this.mriState.completedCount || 0) + 1;
      this.save.submitMRIResult?.('posicoil', this.currentMRICase.id, evalRes.score, evalRes.stars);
      this.save.addCoins(evalRes.coinsEarned);
      this.save.addXp(evalRes.xpEarned);
      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this.audio.play(evalRes.stars >= 2 ? 'star' : 'beep');
      this.mode = 'mri-results';
      this._emitPluginEvent('mriStateChanged');
      this._emitPluginEvent('modeChanged');
      this.hud.showMRIResultsModal(this.currentMRICase, evalRes);
    }, 950);
  }

  _retryMRICase() {
    this._selectMRICase(this.mriCaseIndex);
    this._openMRIGantry();
  }

  _nextMRICase() {
    this._selectMRICase(1);
    this._openMRIGantry();
  }

  get currentMRIPlanCase() {
    return MRI_PLAN_CASES[this.mriPlanCaseIndex] || MRI_PLAN_CASES[0];
  }

  _openMRIPlanner() {
    if (this.mode === 'scanning') return;
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    this._setGantryTransparent(false);
    this._setMagnetTransparent(false);
    this.hud.setTopBarVisible(true);
    this.audio.play('click');
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.mode = 'mri-console';
    this.mriMissionStep = 2;
    this.room.setMRIMissionStep?.(2);
    this._syncWingHUD();
    this._aimCameraForMRI('planificador');
    this.mriPlanState.planificadorReady = true;
    this.hud.showMRIPlannerModal(this.currentMRIPlanCase, this.mriPlanState);
    this._ensureMRIAnatomyLoaded(this.currentMRIPlanCase?.anatomy || 'brain');
    this._emitPluginEvent('modeChanged');
    this._emitPluginEvent('mriStateChanged');
  }

  _selectMRIPlanCase(deltaOrIdx) {
    if (typeof deltaOrIdx === 'number' && Math.abs(deltaOrIdx) <= 1) {
      this.mriPlanCaseIndex = (this.mriPlanCaseIndex + deltaOrIdx + MRI_PLAN_CASES.length) % MRI_PLAN_CASES.length;
    } else if (typeof deltaOrIdx === 'number') {
      this.mriPlanCaseIndex = ((deltaOrIdx % MRI_PLAN_CASES.length) + MRI_PLAN_CASES.length) % MRI_PLAN_CASES.length;
    }
    const c = this.currentMRIPlanCase;
    this._ensureMRIAnatomyLoaded(c.anatomy || 'brain');
    this.mriPlanState = createInitialMRIPlanState(c);
    this.mriState.region = c.title.split('(')[0].trim();
    this.mriState.sequence = c.sequenceType;
    this.mriState.planificadorReady = true;
    this.room.updateMRI?.(this.mriState);
    this._refreshTopHUD();
    this.hud.syncMRIPlanner(c, this.mriPlanState);
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast(`🧠 Caso Planificador RM ${c.index}/${MRI_PLAN_CASES.length}: ${c.title}`);
  }

  _updateMRIPlanState(patch = {}) {
    const s = this.mriPlanState;
    if (patch.planeMode) s.planeMode = patch.planeMode;
    if (patch.phaseAxis) s.phaseAxis = patch.phaseAxis;
    if (patch.sequenceType) {
      s.sequenceType = patch.sequenceType;
      this.mriState.sequence = patch.sequenceType;
      this.room.updateMRI?.(this.mriState);
    }
    if (patch.toggleLandmarks) s.showLandmarks = !s.showLandmarks;
    if (typeof patch.sagAngleDeg === 'number') s.sagAngleDeg = Math.max(-45, Math.min(45, Math.round(patch.sagAngleDeg)));
    if (typeof patch.corAngleDeg === 'number') s.corAngleDeg = Math.max(-45, Math.min(45, Math.round(patch.corAngleDeg)));
    if (typeof patch.axAngleDeg === 'number') s.axAngleDeg = Math.max(-45, Math.min(45, Math.round(patch.axAngleDeg)));
    if (typeof patch.centerX === 'number') s.centerX = Math.max(0.22, Math.min(0.78, Math.round(patch.centerX * 1000) / 1000));
    if (typeof patch.centerY === 'number') s.centerY = Math.max(0.22, Math.min(0.78, Math.round(patch.centerY * 1000) / 1000));
    if (typeof patch.centerZ === 'number') s.centerZ = Math.max(0.22, Math.min(0.78, Math.round(patch.centerZ * 1000) / 1000));
    if (typeof patch.slicesCount === 'number') s.slicesCount = Math.max(8, Math.min(40, Math.round(patch.slicesCount)));
    if (typeof patch.fovXMm === 'number') s.fovXMm = Math.max(120, Math.min(260, Math.round(patch.fovXMm / 5) * 5));
    if (typeof patch.fovYMm === 'number') s.fovYMm = Math.max(110, Math.min(260, Math.round(patch.fovYMm / 5) * 5));
    if (typeof patch.sliceMm === 'number') s.sliceMm = Math.max(1.0, Math.min(8.0, Math.round(patch.sliceMm * 10) / 10));
    if (typeof patch.sliceGapMm === 'number') s.sliceGapMm = Math.max(0.0, Math.min(3.0, Math.round(patch.sliceGapMm * 10) / 10));

    if (!s.localizerSlices || typeof s.localizerSlices !== 'object') {
      s.localizerSlices = {
        SAG: LOCALIZER_SLICE_CENTER,
        COR: LOCALIZER_SLICE_CENTER,
        AX: LOCALIZER_SLICE_CENTER,
      };
    }
    if (patch.localizerSlice && typeof patch.localizerSlice === 'object') {
      const pKey = String(patch.localizerSlice.plane || '').toUpperCase();
      if (pKey === 'SAG' || pKey === 'COR' || pKey === 'AX') {
        const nextIdx = Math.max(1, Math.min(LOCALIZER_SLICE_COUNT, Math.round(Number(patch.localizerSlice.index) || LOCALIZER_SLICE_CENTER)));
        s.localizerSlices[pKey] = nextIdx;
      }
    }
    if (patch.stepLocalizerSlice && typeof patch.stepLocalizerSlice === 'object') {
      const pKey = String(patch.stepLocalizerSlice.plane || '').toUpperCase();
      if (pKey === 'SAG' || pKey === 'COR' || pKey === 'AX') {
        const cur = Number(s.localizerSlices[pKey]) || LOCALIZER_SLICE_CENTER;
        const delta = Math.round(Number(patch.stepLocalizerSlice.delta) || 0);
        s.localizerSlices[pKey] = Math.max(1, Math.min(LOCALIZER_SLICE_COUNT, cur + delta));
      }
    }
    if (typeof patch.windowWidth === 'number' && Number.isFinite(patch.windowWidth)) {
      s.windowWidth = Math.max(20, Math.min(100, Math.round(patch.windowWidth)));
    }
    if (typeof patch.windowLevel === 'number' && Number.isFinite(patch.windowLevel)) {
      s.windowLevel = Math.max(15, Math.min(85, Math.round(patch.windowLevel)));
    }
    if (patch.resetWL) {
      s.windowWidth = DEFAULT_WINDOW_WIDTH;
      s.windowLevel = DEFAULT_WINDOW_LEVEL;
    }

    this.hud.syncMRIPlanner(this.currentMRIPlanCase, s);
    this._emitPluginEvent('mriStateChanged');
  }

  _resetMRIPlan() {
    this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    this.hud.syncMRIPlanner(this.currentMRIPlanCase, this.mriPlanState);
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast('Bloque triplanar reiniciado');
  }

  _acquireMRIPlanSequence() {
    if (this.mode === 'scanning' || this.mriState.scanning) return;
    this.mode = 'scanning';
    this.mriState.scanning = true;
    this.mriState.inIsocenter = true;
    this.mriState.sequence = this.mriPlanState.sequenceType;
    this.mriState.statusText = `Adquiriendo ${this.mriPlanState.sequenceType}...`;
    this.room.updateMRI?.(this.mriState);
    this._emitPluginEvent('modeChanged');
    this._emitPluginEvent('mriStateChanged');
    this.audio.play('beep');
    this.hud.toast('⚡ Adquiriendo secuencia RM 3.0T...', 1100);

    setTimeout(() => {
      const evalRes = evaluateMRIPlanning(this.currentMRIPlanCase, this.mriPlanState);
      this.mriState.scanning = false;
      this.mriState.lastScore = evalRes.score;
      this.mriState.completedCount = (this.mriState.completedCount || 0) + 1;
      this.mriState.planificadorReady = true;
      this.mriState.statusText = `${this.currentMRIPlanCase.title.split('(')[0].trim()} · ${evalRes.score}/1000`;
      this.room.updateMRI?.(this.mriState);
      this.save.submitMRIResult?.('planificador', this.currentMRIPlanCase.id, evalRes.score, evalRes.stars);
      this.save.addCoins(evalRes.coinsEarned);
      this.save.addXp(evalRes.xpEarned);
      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this.audio.play(evalRes.stars >= 2 ? 'star' : 'beep');
      this.mode = 'mri-plan-results';
      this._emitPluginEvent('mriStateChanged');
      this._emitPluginEvent('modeChanged');
      this.hud.showMRIPlanResultsModal(this.currentMRIPlanCase, this.mriPlanState, evalRes);
    }, 950);
  }

  _retryMRIPlan() {
    this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    this._openMRIPlanner();
  }

  _nextMRIPlanCase() {
    this._selectMRIPlanCase(1);
    this._openMRIPlanner();
  }

  _aimCameraForMRI(tab = 'posicoil') {
    const focus = this.room.mriScanner?.getFocusPoint?.() || new THREE.Vector3(22.0, 1.2, -2.2);
    if (tab === 'planificador') {
      // Mirando el imán 3.0T a través de la ventana Faraday desde Zona III
      this.camera.position.set(15.2, 2.25, -1.9);
    } else {
      // Mirando el imán 3.0T y las bobinas RF desde Zona IV
      this.camera.position.set(19.2, 2.15, 1.4);
    }
    this.camera.lookAt(focus);
  }

  _openMRIModal(tab = 'posicoil') {
    if (this.mode === 'scanning') return;
    this._setGantryTransparent(false);
    this.audio.play('click');
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.mode = 'mri';
    this._aimCameraForMRI(tab);
    this.hud.showMRIModal(tab, this.mriState);
    this._emitPluginEvent('modeChanged');
  }

  _handleSelectMRITab(tab) {
    if (this.mode === 'mri') {
      this._aimCameraForMRI(tab);
    }
  }

  _openMRIFromHUD(tab = 'posicoil') {
    if (this.mode === 'scanning') return;
    if (this.activeWing !== 'rm') {
      this._switchWorld('rm', { silent: true });
    }
    this.hud.setTopBarVisible(true);
    if (tab === 'planificador') {
      this._openMRIPlanner();
    } else {
      this._openMRIGantry();
    }
  }

  _handleSelectMRICoil(coilId) {
    const coil = MRI_COILS.find((c) => c.id === coilId);
    if (!coil) return;
    this.mriState.activeCoil = coil.id;
    if (coil.region && coil.id !== 'none') {
      this.mriState.region = coil.region;
    }
    if (Object.prototype.hasOwnProperty.call(MRI_COIL_TABLE_Z, coil.id)) {
      this.mriState.tablePosZ = MRI_COIL_TABLE_Z[coil.id];
    }
    this.mriState.statusText = `${this.mriState.region} · ${coil.shortLabel}`;
    this.room.updateMRI?.(this.mriState);
    this.hud.syncMRIState?.(this.mriState);
    if (this.activeWing === 'rm') this._refreshTopHUD();
    this._emitPluginEvent('mriStateChanged');
    this.hud.toast(`🧲 Bobina RF 3D: ${coil.label}`);
  }

  _handleMRIMessage(event) {
    const data = event?.data;
    if (!data || typeof data !== 'object') return;
    if (data.source !== 'mri-posicoil' && data.source !== 'mri-planificador') return;
    if (event.origin && event.origin !== 'null' && event.origin !== window.location.origin) return;

    const prevCoil = this.mriState.activeCoil;
    const prevScanning = this.mriState.scanning;
    const res = applyMRIMessage(this.mriState, data);

    if (res.changed) {
      this.room.updateMRI?.(this.mriState);
      this.hud.syncMRIState?.(this.mriState);
      if (this.activeWing === 'rm') this._refreshTopHUD();
      this._emitPluginEvent('mriStateChanged');
    }
    if (res.awardXp > 0) {
      this.save.addXp(res.awardXp);
      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this.audio.play('star');
    } else if (res.changed && (this.mriState.activeCoil !== prevCoil || this.mriState.scanning !== prevScanning)) {
      this.audio.play(this.mriState.scanning ? 'beep' : 'click');
    }
    if (res.toast) {
      this.hud.toast(res.toast, 3000);
    }
  }

  _teleportToWing(wing) {
    if (this.mode === 'scanning') return;
    const target = this._switchWorld(wing, { silent: false });
    this.hud.setTopBarVisible(true);
    if (this.mode !== 'walk') {
      this._returnToWalk();
    }
    this.hud.toast(
      target === 'rm'
        ? '🧲 Mundo RM 3.0T activo — Paso 1: PosiCoil 3D (Zona IV) → Paso 2: Planificador RM (Zona III)'
        : '☢️ Mundo TC — Recepción y Tomografía'
    );
  }

  _handleSelectCase(idOrOpen) {
    if (this.mode === 'scanning') return;
    if (idOrOpen === 'open') {
      if (this.activeWing === 'rm') {
        this._openServiceHub();
      } else {
        this._openStation('order');
      }
      return;
    }
    const idx = CT_CASES.findIndex((c) => c.id === idOrOpen);
    if (idx >= 0) {
      this._loadCase(idx, false);
      this.hud.showOrderModal(this.currentCase, this.save, this.difficulty);
    }
  }

  _acceptOrder() {
    if (this.missionStep < 2) {
      this.missionStep = 2;
      this.room.setMissionStep(2);
      this._refreshTopHUD();
    }
    this._returnToWalk();
    this.hud.toast('Paso 2: Ve a la camilla del escáner TC y posiciona al paciente.');
  }

  _confirmGantry() {
    this.hasPositioned = true;
    if (this.missionStep < 3) {
      this.missionStep = 3;
      this.room.setMissionStep(3);
      this._refreshTopHUD();
    }
    this._returnToWalk();
    this.hud.toast('Paso 3: Cruza a la Sala de Consola detrás del vidrio plomado.');
  }

  _updateSimState(patch) {
    const s = this.simState;
    if (patch.orientation) s.orientation = patch.orientation;
    if (patch.arms) s.arms = patch.arms;
    if (patch.accessory) s.accessory = patch.accessory;
    if (patch.toggleLasers) s.lasersOn = !s.lasersOn;
    if (patch.toggleGuides) s.guidesVisible = !s.guidesVisible;
    if (patch.zeroed) {
      s.zeroed = true;
      if (!s.lasersOn) s.lasersOn = true;
      this.hud.toast('Cero de mesa fijado en plano láser axial');
    }
    if (typeof patch.tableYCm === 'number') s.tableYCm = Math.max(-15, Math.min(15, patch.tableYCm));
    if (typeof patch.tableZCm === 'number') s.tableZCm = Math.max(-80, Math.min(60, patch.tableZCm));
    if (typeof patch.tiltDeg === 'number') s.tiltDeg = Math.max(-25, Math.min(25, patch.tiltDeg));
    if (patch.nudge === 'y') s.tableYCm = Math.max(-15, Math.min(15, s.tableYCm + patch.delta));
    if (patch.nudge === 'z') s.tableZCm = Math.max(-80, Math.min(60, s.tableZCm + patch.delta));
    if (patch.nudge === 'tilt') s.tiltDeg = Math.max(-25, Math.min(25, s.tiltDeg + patch.delta));

    if (typeof patch.rangeStart === 'number') s.rangeStart = patch.rangeStart;
    if (typeof patch.rangeEnd === 'number') s.rangeEnd = patch.rangeEnd;

    // Planificación interactiva sobre Topograma
    if (typeof patch.sfovMm === 'number' && [240, 320, 400, 500].includes(patch.sfovMm)) {
      s.sfovMm = patch.sfovMm;
      s.fovMm = Math.min(s.fovMm, s.sfovMm);
      const maxOff = Math.max(0, (s.sfovMm - s.fovMm) * 0.5);
      s.fovCenterXMm = Math.max(-maxOff, Math.min(maxOff, s.fovCenterXMm || 0));
      s.fovCenterYMm = Math.max(-maxOff, Math.min(maxOff, s.fovCenterYMm || 0));
    }
    if (typeof patch.fovMm === 'number') {
      const sfovLim = Number(s.sfovMm) || 400;
      s.fovMm = Math.max(120, Math.min(sfovLim, Math.round(patch.fovMm / 5) * 5));
    }
    if (typeof patch.fovCenterXMm === 'number') {
      s.fovCenterXMm = Math.max(-120, Math.min(120, patch.fovCenterXMm));
    }
    if (typeof patch.fovCenterYMm === 'number') {
      s.fovCenterYMm = Math.max(-120, Math.min(120, patch.fovCenterYMm));
    }
    if (typeof patch.sliceMm === 'number') {
      s.sliceMm = Math.max(0.5, Math.min(8.0, Math.round(patch.sliceMm * 10) / 10));
    }
    if (patch.scanMode === 'Helical' || patch.scanMode === 'Axial') {
      s.scanMode = patch.scanMode;
    }
    if (patch.toggleScoutLandmarks) {
      s.showScoutLandmarks = !s.showScoutLandmarks;
    }
    if (patch.resetPlanBox) {
      const def = resetStateForCase(this.currentCase);
      s.rangeStart = def.rangeStart;
      s.rangeEnd = def.rangeEnd;
      s.sfovMm = def.sfovMm;
      s.fovMm = def.fovMm;
      s.fovCenterXMm = 0;
      s.fovCenterYMm = 0;
      s.sliceMm = def.sliceMm;
      s.scanMode = def.scanMode;
      s.planConfirmed = false;
      this.hud.toast('Caja de planificación reiniciada');
    }
    if (patch.confirmPlan) {
      if (!s.scoutAcquired) s.scoutAcquired = true;
      s.planConfirmed = true;
      this.hud.toast('Plan confirmado — Presiona SCAN / DISPARAR RX');
    } else if (
      typeof patch.rangeStart === 'number' ||
      typeof patch.rangeEnd === 'number' ||
      typeof patch.sfovMm === 'number' ||
      typeof patch.fovMm === 'number' ||
      typeof patch.fovCenterXMm === 'number' ||
      typeof patch.fovCenterYMm === 'number' ||
      typeof patch.sliceMm === 'number' ||
      typeof patch.tiltDeg === 'number' ||
      typeof patch.kV === 'number' ||
      typeof patch.mAs === 'number' ||
      typeof patch.pitch === 'number' ||
      patch.scanMode
    ) {
      s.planConfirmed = false;
    }

    // Parámetros técnicos TC (kV, mAs, Pitch)
    if (typeof patch.kV === 'number' && VALID_KV.has(patch.kV)) {
      s.kV = patch.kV;
    }
    if (typeof patch.mAs === 'number') {
      s.mAs = Math.max(40, Math.min(360, Math.round(patch.mAs)));
    }
    if (patch.nudge === 'mAs') {
      s.mAs = Math.max(40, Math.min(360, Math.round((s.mAs ?? 180) + patch.delta)));
    }
    if (typeof patch.pitch === 'number') {
      s.pitch = Math.max(0.5, Math.min(1.5, Math.round(patch.pitch * 100) / 100));
    }
    if (patch.nudge === 'pitch') {
      s.pitch = Math.max(0.5, Math.min(1.5, Math.round(((s.pitch ?? 1.0) + patch.delta) * 100) / 100));
    }

    // Contraste IV
    if (patch.toggleContrast) {
      s.contrastEnabled = !s.contrastEnabled;
      if (s.contrastEnabled && (!s.contrastPhase || s.contrastPhase === 'none')) {
        s.contrastPhase = 'arterial';
      } else if (!s.contrastEnabled) {
        s.contrastPhase = 'none';
      }
    }
    if (typeof patch.contrastEnabled === 'boolean') {
      s.contrastEnabled = patch.contrastEnabled;
      if (!s.contrastEnabled) s.contrastPhase = 'none';
      else if (!s.contrastPhase || s.contrastPhase === 'none') s.contrastPhase = 'arterial';
    }
    if (patch.contrastPhase && VALID_PHASES.has(patch.contrastPhase)) {
      s.contrastPhase = patch.contrastPhase;
      s.contrastEnabled = patch.contrastPhase !== 'none';
    }
    if (typeof patch.contrastFlow === 'number') {
      s.contrastFlow = Math.max(1.5, Math.min(5.5, Math.round(patch.contrastFlow * 10) / 10));
    }

    this._sync3DFromState();
    if (this.mode === 'gantry') this.hud.syncGantryControls(s);
    if (this.mode === 'console') {
      const dm = typeof computeDoseMetrics === 'function' ? computeDoseMetrics(s, this.currentCase) : null;
      const sumEl = this.hud.consoleModal?.querySelector('#conSummary');
      if (sumEl) {
        sumEl.textContent = `Posición actual: ${s.orientation} · Brazos: ${s.arms === 'up' ? 'Arriba' : 'Abajo'} · Y=${s.tableYCm} cm · Z=${s.tableZCm} cm · Tilt=${s.tiltDeg}°`;
      }
      this.hud.syncConsoleAll(this.currentCase, s, dm);
    }
    this._emitPluginEvent('ctStateChanged');
  }

  _setGantryTransparent(enabled) {
    this._gantryTransparent = !!enabled;
    this.room.scanner.setGantryTransparent?.(this._gantryTransparent);
    this.hud.setGantryTransparentUI?.(this._gantryTransparent);
  }

  _toggleGantryTransparent() {
    this._setGantryTransparent(!this._gantryTransparent);
  }

  _setGantryCameraPreset(preset) {
    if (preset === 'lat') this._inspectCam = { theta: Math.PI / 2, phi: 1.52, radius: 2.95 };
    else if (preset === 'front') this._inspectCam = { theta: 0.02, phi: 1.42, radius: 3.25 };
    else if (preset === 'top') this._inspectCam = { theta: 0.02, phi: 0.22, radius: 3.15 };
    else this._inspectCam = { theta: 0.92, phi: 1.08, radius: 3.05 };

    this._setGantryTransparent(preset === 'lat' || preset === 'top');
    this.hud.setActiveCamPreset?.(preset);
  }

  _acquireScout() {
    this.simState.scoutAcquired = true;
    const dm = typeof computeDoseMetrics === 'function' ? computeDoseMetrics(this.simState, this.currentCase) : null;
    this.hud.syncConsoleAll(this.currentCase, this.simState, dm);
    this._sync3DFromState();
    this._emitPluginEvent('ctStateChanged');
    this.hud.toast('Topograma Scout AP/Lateral adquirido');
  }

  _fireCTScan(timedOut = false) {
    if (this.mode === 'scanning') return;
    this._setGantryTransparent(false);
    this.pluginManager?.closeMenu?.();
    this.mode = 'scanning';
    this._xrayActive = true;
    this._caseScanned = true;
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.input.reset();
    this.hud.showPrompt(null);
    this.hud.hideAllPanels();
    this._emitPluginEvent('modeChanged');
    this._emitPluginEvent('ctStateChanged');

    const bannerText = timedOut
      ? '⏰ TIEMPO AGOTADO — ADQUISICIÓN DE EMERGENCIA EN CURSO...'
      : this.simState.contrastEnabled
        ? '💉 INYECTANDO CONTRASTE IV + ☢️ RAYOS X EN EMISIÓN...'
        : '☢️ RAYOS X EN EMISIÓN — ADQUIRIENDO CORTE HELICOIDAL...';
    this.hud.setXRayBanner(true, bannerText);

    this.room.setXRayActive(true);
    this.room.setContrastInjecting?.(!!this.simState.contrastEnabled);
    this._sync3DFromState();
    this.audio.play('xray');

    // Cámara enfocando al escáner a través del vidrio plomado
    this.camera.position.set(5.4, 2.35, -1.9);
    this.camera.lookAt(this.room.scanner.getFocusPoint());

    this.room.scanner.playScanAnimation(2.4, () => {
      this._xrayActive = false;
      this.room.setXRayActive(false);
      this.room.setContrastInjecting?.(false);
      this._sync3DFromState();
      this.hud.setXRayBanner(false);
      this.mode = 'results';

      const evalRes = evaluatePositioning(this.currentCase, this.simState, {
        timedOut,
        difficulty: this.difficulty,
      });
      const isNewRec = this.save.submitCaseResult(this.currentCase.id, evalRes.score, evalRes.stars);
      this.save.addCoins(evalRes.coinsEarned);
      this.save.addXp(evalRes.xpEarned);

      if (this._isTimedMode()) {
        this.save.recordShiftRun();
        if (!timedOut && evalRes.stars >= 2) {
          this.currentStreak += 1;
          this.save.recordStreak(this.currentStreak);
        } else {
          this.currentStreak = 0;
        }
      }

      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this._emitPluginEvent('ctStateChanged');
      this._emitPluginEvent('modeChanged');
      this.audio.play(timedOut ? 'lose' : evalRes.stars >= 2 ? 'star' : 'beep');
      this.hud.showResultsModal(this.currentCase, evalRes, isNewRec, {
        timedOut,
        difficulty: this.difficulty,
        streak: this.currentStreak,
        bestStreak: this.save.data.bestStreak,
      });
    });
  }

  _retryCase() {
    if (this.mode === 'scanning') return;
    this._loadCase(this.caseIndex, true);
    this.missionStep = 2;
    this.room.setMissionStep(2);
    this._refreshTopHUD();
    this._returnToWalk();
  }

  _nextCase() {
    if (this.mode === 'scanning') return;
    this._loadCase(this.caseIndex + 1, true);
    this._returnToWalk();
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
      } else if (!this.hud.helpModal.classList.contains('hidden')) {
        this.hud.helpModal.classList.add('hidden');
      } else if (this.mode !== 'walk' && this.mode !== 'scanning' && this.mode !== 'hub') {
        this._returnToWalk();
      }
    }

    // Atajos globales seguros (disponibles siempre salvo durante emisión RX)
    if (this.mode !== 'scanning') {
      if (this.input.state.hudCompactPressed && this.mode !== 'hub') {
        this._toggleHudCompact();
      }
      if (this.input.state.pluginsPressed) {
        this._togglePluginsMenu();
      }
    }

    this.room.update(dt, this._time, this.mode === 'hub' ? null : this.player.position);

    // Temporizador de Guardia (corre solo jugando un caso sin evaluar en Mundo TC modo Guardia)
    if (
      this.activeWing === 'tc' &&
      !this._caseScanned &&
      this._isTimedMode() &&
      (this.mode === 'walk' || this.mode === 'gantry' || this.mode === 'console')
    ) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      this.hud.updateTimer(this.timeRemaining, true);

      const whole = Math.ceil(this.timeRemaining);
      if (whole > 0 && whole <= 10 && whole !== this._lastWarnBeepSec) {
        this._lastWarnBeepSec = whole;
        this.audio.play('tick');
      }

      if (this.timeRemaining <= 0) {
        this.hud.toast('⏰ ¡Tiempo de guardia agotado! Adquisición de emergencia...');
        this._fireCTScan(true);
      }
    }

    if (this.mode === 'hub') {
      const orbit = this.room.getWorldPreviewOrbit?.(this.activeWing) || {
        center: new THREE.Vector3(1.5, 1.35, -0.6),
        radius: 13.4,
        height: 8.6,
        speed: 0.14,
        baseAngle: 0.45,
      };
      const angle = (orbit.baseAngle || 0.45) + this._time * (orbit.speed || 0.14);
      this.camera.position.set(
        orbit.center.x + Math.cos(angle) * orbit.radius,
        orbit.height,
        orbit.center.z + Math.sin(angle) * orbit.radius
      );
      this.camera.lookAt(orbit.center);
    } else if (this.mode === 'walk') {
      if (this.input.state.minimapPressed) {
        const enabled = this.pluginManager?.toggle('minimap');
        this.audio.play('click');
        this.hud.toast(enabled ? '🗺️ Minimapa activado (M)' : '🗺️ Minimapa oculto (M)');
      }
      if (this.input.state.cameraModePressed) {
        this._cycleCameraPreset();
      }
      if (this.input.state.lightingPressed) {
        this._cycleLightingPreset();
      }

      this.player.update(dt, this.input.state, this.cameraCtl.yaw);
      this.cameraCtl.update(dt, this.player.position);

      const st = this.room.getNearestStation(this.player.position);
      if (st) {
        const keyTxt = this.input.isTouch ? 'Toca Usar' : 'Presiona E';
        this.hud.showPrompt(`${keyTxt}: ${st.label}`);
        if (this.input.state.interactPressed) {
          this._openStation(st.id);
        }
      } else {
        this.hud.showPrompt(null);
      }
    } else if (this.mode === 'gantry') {
      // Órbita manual alrededor del escáner mientras el panel lateral está abierto
      const s = this.input.state;
      this._inspectCam.theta -= s.camDX * 0.007;
      this._inspectCam.phi = Math.max(0.25, Math.min(1.52, this._inspectCam.phi - s.camDY * 0.007));
      if (s.zoom) this._inspectCam.radius = Math.max(1.8, Math.min(5.2, this._inspectCam.radius + s.zoom * 0.35));

      const focus = this.room.scanner.getFocusPoint();
      const { theta, phi, radius } = this._inspectCam;
      this.camera.position.set(
        focus.x + radius * Math.sin(phi) * Math.sin(theta),
        focus.y + radius * Math.cos(phi),
        focus.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      this.camera.lookAt(focus);
    } else if (this.mode === 'mri-gantry') {
      // Órbita manual alrededor del imán RM 3.0T mientras el panel lateral RM está abierto
      const s = this.input.state;
      this._mriInspectCam.theta -= s.camDX * 0.007;
      this._mriInspectCam.phi = Math.max(0.22, Math.min(1.52, this._mriInspectCam.phi - s.camDY * 0.007));
      if (s.zoom) this._mriInspectCam.radius = Math.max(1.9, Math.min(5.6, this._mriInspectCam.radius + s.zoom * 0.35));

      const focus = this.room.mriScanner?.getFocusPoint?.() || new THREE.Vector3(22.0, 1.2, -1.0);
      const { theta, phi, radius } = this._mriInspectCam;
      this.camera.position.set(
        focus.x + radius * Math.sin(phi) * Math.sin(theta),
        focus.y + radius * Math.cos(phi),
        focus.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      this.camera.lookAt(focus);
    }

    this.pluginManager?.update(dt, this._getPluginSnapshot());
    this._escConsumedByOverlay = false;
    this.input.endFrame();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

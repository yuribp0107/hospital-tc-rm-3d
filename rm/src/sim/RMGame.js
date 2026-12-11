// RMGame.js — Controlador principal aislado de Mundo RM 3.0T (PosiCoil 3D + Planificador Triplanar RM)
import * as THREE from 'three';
import { BaseSimApp } from '../../../shared/sim/BaseSimApp.js';
import { resolveRoute } from '../../../shared/core/constants.js';
import { getLinkedPlanCaseId } from '../../../shared/worklist/ServiceWorklist.js';
import { RMRoom } from '../world/RMRoom.js';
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
  preloadMRIDatasetForAnatomy,
  offMRIDatasetLoad,
} from './MRIPlannerRenderer.js';
import { RMHUD } from '../ui/RMHUD.js';

export class RMGame extends BaseSimApp {
  constructor(options = {}) {
    super({
      ...options,
      basePrefix: options.basePrefix ?? '..',
      activeWing: 'rm',
    });

    this.room = new RMRoom(this.ctx);
    this.mriMissionStep = 1;
    this.mriCaseIndex = 0;
    this.mriPlanCaseIndex = 0;
    this._magnetTransparent = false;
    this._mriInspectCam = { theta: 0.95, phi: 1.08, radius: 3.35 };
    this.mriState = resetMRIStateForCase(MRI_CASES[0]);
    this.mriPlanState = createInitialMRIPlanState(MRI_PLAN_CASES[0]);
    this._risShiftMode = false;
    this._disposed = false;

    this._onMRIDatasetLoaded = (kind, _detail, loadedAnat) => this._handleMRIDatasetLoaded(kind, loadedAnat);
    this._onExternalSync = () => {
      if (this._disposed) return;
      this.save.reload?.();
      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this._onExternalSync);
      window.addEventListener('storage', this._onExternalSync);
    }

    this.hud = new RMHUD(this.hudRoot, {
      input: this.input,
      audio: this.audio,
      touchCtl: this.touchCtl,
      hospitalUrl: resolveRoute('hub', this.basePrefix),
      onBackToHospital: () => this.goToHospital(),
      onBackToService: () => this.goToHospital(),
      onNextRisShift: () => this.goToNextRisShift(),
      onToggleLabCoat: () => this._toggleLabCoat(),
      onToggleMute: (nextMuted) => this._toggleMute(nextMuted),
      onOpenPlugins: () => this._togglePluginsMenu(),
      onOpenProgress: () => this._openProgressTracker(),
      onInteractPrompt: () => this._handleInteractPrompt(),
      onCloseStation: () => this._returnToWalk(),
      onMRIStepClick: (step) => this._handleMRIStepClick(step),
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
      onContinueMRIToPlanner: () => this._continueMRIToPlanner(),
    });
  }

  get currentMRICase() {
    return MRI_CASES[this.mriCaseIndex] || MRI_CASES[0];
  }

  get currentMRIPlanCase() {
    return MRI_PLAN_CASES[this.mriPlanCaseIndex] || MRI_PLAN_CASES[0];
  }

  async init() {
    const { risShift, caso, step } = this.getUrlContext();
    this._risShiftMode = Boolean(risShift);

    await this.room.build();
    this._stationsSnapshot = null;

    const spawn = this.room.getWorldSpawnPoint();
    this.player.setCheckpoint(spawn.pos, spawn.yaw);
    this.player.respawn(spawn.pos, spawn.yaw);

    this.restorePreferences({ applyDifficultyFromUrl: true });
    this.room.updateMRI?.(this.mriState);
    this._mountPlugins();

    const rawCase = typeof caso === 'string' ? caso.trim() : '';
    const rawStep = typeof step === 'string' ? step.trim() : '';

    const exactPlanIdx = rawCase
      ? MRI_PLAN_CASES.findIndex((c) => c.id === rawCase || (rawStep === '2' && String(c.index) === rawCase))
      : -1;
    const exactPosIdx = rawCase
      ? MRI_CASES.findIndex((c) => c.id === rawCase || String(c.index) === rawCase)
      : -1;

    const wantsStep2 = rawStep === '2' || rawCase.startsWith('plan_') || exactPlanIdx >= 0;
    const wantsStep1 = !wantsStep2 && (rawStep === '1' || exactPosIdx >= 0 || Boolean(rawCase));

    if (wantsStep2) {
      let planIdx = exactPlanIdx;
      if (planIdx < 0 && rawCase.startsWith('mri_')) {
        const linkedId = getLinkedPlanCaseId(rawCase);
        planIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
      }
      if (planIdx < 0) planIdx = 0;

      if (exactPosIdx >= 0) {
        this.mriCaseIndex = exactPosIdx;
        this.mriState = resetMRIStateForCase(this.currentMRICase);
      }

      this.mriPlanCaseIndex = planIdx;
      const c = this.currentMRIPlanCase;
      this.activeWorklistUid = `mri_plan:${c.id}`;
      this.mriPlanState = createInitialMRIPlanState(c);
      this.mriState.region = c.title.split('(')[0].trim();
      this.mriState.sequence = c.sequenceType;
      this.mriState.planificadorReady = true;
      this.mriMissionStep = 2;
      this.room.setMRIMissionStep?.(2);
      this.room.updateMRI?.(this.mriState);
      this._openMRIPlanner();
      this.hud.toast(`🧠 Planificador RM 3.0T: ${c.title}`);
    } else if (wantsStep1) {
      const posIdx = exactPosIdx >= 0 ? exactPosIdx : 0;
      this.mriCaseIndex = posIdx;
      const c = this.currentMRICase;
      this.activeWorklistUid = `mri_pos:${c.id}`;
      this.mriState = resetMRIStateForCase(c);

      const linkedPlanId = getLinkedPlanCaseId(c.id);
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
    } else {
      this.activeWorklistUid = null;
      this.mriCaseIndex = 0;
      this.mriState = resetMRIStateForCase(MRI_CASES[0]);
      const linkedId = getLinkedPlanCaseId(MRI_CASES[0].id);
      const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
      this.mriPlanCaseIndex = linkedIdx >= 0 ? linkedIdx : 0;
      this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
      this.mriMissionStep = 1;
      this.room.setMRIMissionStep?.(1);
      this.room.updateMRI?.(this.mriState);

      this._returnToWalk();
      this._refreshTopHUD();
      this._ensureMRIAnatomyLoaded(this.currentMRIPlanCase?.anatomy || 'brain');
      this.hud.toast('🧲 Mundo RM 3.0T activo — Paso 1: PosiCoil 3D (Zona IV) → Paso 2: Planificador RM (Zona III)', 3000);
    }
  }

  _handleMRIDatasetLoaded(kind, loadedAnat) {
    if (this._disposed) return;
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
    preloadMRIDatasetForAnatomy(targetAnat, this._onMRIDatasetLoaded);
  }

  _getExtraPluginSnapshot() {
    return {
      mriMissionStep: this.mriMissionStep,
      currentMRICase: this.currentMRICase,
      mriState: this.mriState,
      currentMRIPlanCase: this.currentMRIPlanCase,
      mriPlanState: this.mriPlanState,
    };
  }

  _createPluginApi() {
    return {
      ...super._createPluginApi(),
      openMRI: (tab) => this._openMRIFromHUD(tab),
      selectMRICase: (idxOrId) => this._jumpToMRICase(idxOrId),
      selectMRIPlanCase: (idxOrId) => this._jumpToMRIPlanCase(idxOrId),
    };
  }

  _refreshTopHUD() {
    this.hud?.updateTopHUD?.({
      coins: this.save.data.coins,
      xp: this.save.data.xp,
      rank: this.save.getRank(),
      difficulty: this.difficulty,
      labCoat: this.labCoatOn,
      muted: this.muted,
      mriState: this.mriState,
      mriMissionStep: this.mriMissionStep,
    });
  }

  _handleInteractPrompt() {
    if (this.mode !== 'walk') return;
    const st = this.room.getNearestStation(this.player.position);
    if (st) {
      this._openStation(st.id);
    }
  }

  _onOpenStation(stationId) {
    if (stationId === 'mri-gantry') {
      this._openMRIGantry();
    } else if (stationId === 'mri-console') {
      this._openMRIPlanner();
    }
  }

  _returnToWalk() {
    if (this.mode === 'scanning') return;
    this._setMagnetTransparent(false);
    super._returnToWalk();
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

  _aimCameraForMRI(tab = 'posicoil') {
    const focus = this.room.mriScanner?.getFocusPoint?.() || new THREE.Vector3(22.0, 1.2, -2.2);
    if (tab === 'planificador') {
      this.camera.position.set(15.2, 2.25, -1.9);
    } else {
      this.camera.position.set(19.2, 2.15, 1.4);
    }
    this.camera.lookAt(focus);
  }

  _openMRIFromHUD(tab = 'posicoil') {
    if (this.mode === 'scanning') return;
    this.hud.setTopBarVisible(true);
    if (tab === 'planificador') {
      this._openMRIPlanner();
    } else {
      this._openMRIGantry();
    }
  }

  _handleMRIStepClick(step) {
    if (this.mode === 'scanning') return;
    const targetStep = step === 2 ? 2 : 1;
    this.mriMissionStep = targetStep;
    this.room.setMRIMissionStep?.(targetStep);
    if (targetStep === 2) {
      this._openMRIPlanner();
    } else {
      this._openMRIGantry();
    }
  }

  _openMRIGantry() {
    if (this.mode === 'scanning') return;
    this.hud.setTopBarVisible(true);
    this.audio.play('click');
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.mode = 'mri-gantry';
    this.mriMissionStep = 1;
    this.activeWorklistUid = `mri_pos:${this.currentMRICase.id}`;
    this.room.setMRIMissionStep?.(1);
    this._refreshTopHUD();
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
    this.activeWorklistUid = `mri_pos:${c.id}`;
    const linkedId = getLinkedPlanCaseId(c?.id);
    const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
    if (linkedIdx >= 0) {
      this.mriPlanCaseIndex = linkedIdx;
      this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    }
    this._ensureMRIAnatomyLoaded(
      MRI_PLAN_CASES.find((p) => p.id === linkedId)?.anatomy || 'brain'
    );
    const prevReady = this.mriState.planificadorReady;
    this.mriState = {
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

  _jumpToMRICase(idxOrId) {
    if (this.mode === 'scanning') return;
    const idx = typeof idxOrId === 'number'
      ? ((Math.floor(idxOrId) % MRI_CASES.length) + MRI_CASES.length) % MRI_CASES.length
      : MRI_CASES.findIndex((c) => c.id === idxOrId);
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    this.mriCaseIndex = idx;
    this.activeWorklistUid = `mri_pos:${MRI_CASES[idx].id}`;
    const c = this.currentMRICase;
    const linkedId = getLinkedPlanCaseId(c?.id);
    const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
    if (linkedIdx >= 0) {
      this.mriPlanCaseIndex = linkedIdx;
      this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    }
    const prevReady = this.mriState.planificadorReady;
    this.mriState = {
      ...resetMRIStateForCase(c),
      planificadorReady: prevReady,
    };
    this.mriMissionStep = 1;
    this.room.setMRIMissionStep?.(1);
    this._openMRIGantry();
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
    s.safetyCleared = Boolean(s.rfPads && s.earProtection);
    s.tablePosZ = Number(((s.tableZCm || 0) * 0.01).toFixed(3));

    this.room.updateMRI?.(s);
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
      if (this._disposed) return;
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
      if (this._disposed) return;
      this.mriState.scanning = false;
      this.mriState.posicoilReady = true;
      this.mriMissionStep = 2;
      this.room.setMRIMissionStep?.(2);
      const evalRes = evaluateMRIPositioning(this.currentMRICase, this.mriState);
      this.mriState.lastScore = evalRes.score;
      this.mriState.completedCount = (this.mriState.completedCount || 0) + 1;
      this.room.updateMRI?.(this.mriState);

      this.save.reload?.();
      this.save.submitMRIResult?.('posicoil', this.currentMRICase.id, evalRes.score, evalRes.stars);
      this.save.addCoins(evalRes.coinsEarned);
      this.save.addXp(evalRes.xpEarned);

      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this.audio.play(evalRes.stars >= 2 ? 'star' : 'beep');
      this.mode = 'mri-results';
      this._emitPluginEvent('mriStateChanged');
      this._emitPluginEvent('modeChanged');

      const risShiftUrl = this._risShiftMode ? this.getNextRisShiftUrl(this.activeWorklistUid) : null;
      const nextRisItem = this._risShiftMode ? this.getNextRisShiftItem(this.activeWorklistUid) : null;
      this.hud.showMRIResultsModal(this.currentMRICase, evalRes, { risShiftUrl, nextRisItem });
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

  _continueMRIToPlanner() {
    if (this.mode === 'scanning') return;
    const linkedId = getLinkedPlanCaseId(this.currentMRICase?.id);
    const linkedIdx = MRI_PLAN_CASES.findIndex((p) => p.id === linkedId);
    if (linkedIdx >= 0) {
      this.mriPlanCaseIndex = linkedIdx;
      this.mriPlanState = createInitialMRIPlanState(this.currentMRIPlanCase);
    }
    this._ensureMRIAnatomyLoaded(this.currentMRIPlanCase?.anatomy || 'brain');
    this.mriMissionStep = 2;
    this.activeWorklistUid = `mri_plan:${this.currentMRIPlanCase.id}`;
    this.room.setMRIMissionStep?.(2);
    this.mriState.region = this.currentMRIPlanCase.title.split('(')[0].trim();
    this.mriState.sequence = this.currentMRIPlanCase.sequenceType;
    this.mriState.planificadorReady = true;
    this.room.updateMRI?.(this.mriState);
    this._openMRIPlanner();
  }

  _openMRIPlanner() {
    if (this.mode === 'scanning') return;
    this._setMagnetTransparent(false);
    this.hud.setTopBarVisible(true);
    this.audio.play('click');
    if (typeof document !== 'undefined' && document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try { document.exitPointerLock(); } catch (_) {}
    }
    this.input.reset();
    this.player.enabled = false;
    this.cameraCtl.paused = true;
    this.hud.showPrompt(null);
    this.mode = 'mri-console';
    this.mriMissionStep = 2;
    this.activeWorklistUid = `mri_plan:${this.currentMRIPlanCase.id}`;
    this.room.setMRIMissionStep?.(2);
    this._refreshTopHUD();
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
    this.activeWorklistUid = `mri_plan:${c.id}`;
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

  _jumpToMRIPlanCase(idxOrId) {
    if (this.mode === 'scanning') return;
    const idx = typeof idxOrId === 'number'
      ? ((Math.floor(idxOrId) % MRI_PLAN_CASES.length) + MRI_PLAN_CASES.length) % MRI_PLAN_CASES.length
      : MRI_PLAN_CASES.findIndex((c) => c.id === idxOrId);
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    this.mriPlanCaseIndex = idx;
    this.activeWorklistUid = `mri_plan:${MRI_PLAN_CASES[idx].id}`;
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
      if (this._disposed) return;
      const evalRes = evaluateMRIPlanning(this.currentMRIPlanCase, this.mriPlanState);
      this.mriState.scanning = false;
      this.mriState.lastScore = evalRes.score;
      this.mriState.completedCount = (this.mriState.completedCount || 0) + 1;
      this.mriState.planificadorReady = true;
      this.mriState.statusText = `${this.currentMRIPlanCase.title.split('(')[0].trim()} · ${evalRes.score}/1000`;
      this.room.updateMRI?.(this.mriState);

      this.save.reload?.();
      this.save.submitMRIResult?.('planificador', this.currentMRIPlanCase.id, evalRes.score, evalRes.stars);
      this.save.addCoins(evalRes.coinsEarned);
      this.save.addXp(evalRes.xpEarned);

      this._refreshTopHUD();
      this._emitPluginEvent('progressUpdated');
      this.audio.play(evalRes.stars >= 2 ? 'star' : 'beep');
      this.mode = 'mri-plan-results';
      this._emitPluginEvent('mriStateChanged');
      this._emitPluginEvent('modeChanged');

      const risShiftUrl = this._risShiftMode ? this.getNextRisShiftUrl(this.activeWorklistUid) : null;
      const nextRisItem = this._risShiftMode ? this.getNextRisShiftItem(this.activeWorklistUid) : null;
      this.hud.showMRIPlanResultsModal(this.currentMRIPlanCase, this.mriPlanState, evalRes, { risShiftUrl, nextRisItem });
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

  _onModeUpdate(_dt) {
    if (this.mode === 'mri-gantry') {
      const s = this.input.state;
      this._mriInspectCam.theta -= s.camDX * 0.007;
      this._mriInspectCam.phi = Math.max(0.22, Math.min(1.52, this._mriInspectCam.phi - s.camDY * 0.007));
      if (s.zoom) {
        this._mriInspectCam.radius = Math.max(1.9, Math.min(5.6, this._mriInspectCam.radius + s.zoom * 0.35));
      }

      const focus = this.room.mriScanner?.getFocusPoint?.() || new THREE.Vector3(22.0, 1.2, -1.0);
      const { theta, phi, radius } = this._mriInspectCam;
      this.camera.position.set(
        focus.x + radius * Math.sin(phi) * Math.sin(theta),
        focus.y + radius * Math.cos(phi),
        focus.z + radius * Math.sin(phi) * Math.cos(theta)
      );
      this.camera.lookAt(focus);
    }
  }

  dispose() {
    this._disposed = true;
    offMRIDatasetLoad(this._onMRIDatasetLoaded);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this._onExternalSync);
      window.removeEventListener('storage', this._onExternalSync);
    }
    super.dispose();
  }
}

// TCGame.js — Controlador principal aislado de Mundo TC (Tomografía Computarizada)
import { BaseSimApp } from '../../../shared/sim/BaseSimApp.js';
import { CT_CASES, DIFFICULTY_MODES, resetStateForCase, computeDoseMetrics } from './CTCases.js';
import { evaluatePositioning } from './CTEvaluator.js';
import { preloadScoutForCase, clampScoutOffsetMm } from './ScoutRenderer.js';
import { TCRoom } from '../world/TCRoom.js';
import { TCHUD } from '../ui/TCHUD.js';

const VALID_KV = new Set([80, 100, 120, 140]);
const VALID_PHASES = new Set(['none', 'arterial', 'portal']);

export class TCGame extends BaseSimApp {
  constructor(options = {}) {
    super({
      ...options,
      basePrefix: options.basePrefix ?? '..',
      activeWing: 'tc',
    });

    this.room = new TCRoom(this.ctx);

    this.caseIndex = 0;
    this.risShift = false;
    this.timeRemaining = 0;
    this.currentStreak = 0;
    this._xrayActive = false;
    this._gantryTransparent = false;
    this._caseScanned = false;
    this._lastWarnBeepSec = null;

    this.simState = resetStateForCase(CT_CASES[0]);
    this.missionStep = 1;
    this.hasPositioned = false;
    this._inspectCam = { theta: 0.9, phi: 1.08, radius: 3.1 };

    this._onCTScoutLoaded = (_caseId, view) => {
      if (_caseId && this.currentCase?.id && _caseId !== this.currentCase.id) return;
      if (this.mode === 'console') {
        const dm = computeDoseMetrics(this.simState, this.currentCase);
        this.hud.syncConsoleAll(this.currentCase, this.simState, dm);
      } else if (view === 'AXIAL' && this.mode === 'results') {
        this.hud.refreshCTResultsCanvases?.();
      }
    };

    this.hud = new TCHUD(this.hudRoot, {
      input: this.input,
      audio: this.audio,
      touchCtl: this.touchCtl,
      hospitalUrl: '../index.html',
      onBackToHospital: () => this.goToHospital(),
      onBackToService: () => this.goToHospital(),
      onSelectCase: (id) => this._handleSelectCase(id),
      onSelectDifficulty: (modeKey) => this._handleSelectDifficulty(modeKey),
      onToggleLabCoat: () => this._toggleLabCoat(),
      onToggleMute: (nextMuted) => this._toggleMute(nextMuted),
      onAcceptOrder: () => this._acceptOrder(),
      onStateChange: (patch) => this._updateSimState(patch),
      onCameraPreset: (preset) => this._setGantryCameraPreset(preset),
      onToggleGantryTransparent: () => this._toggleGantryTransparent(),
      onConfirmGantry: () => this._confirmGantry(),
      onAcquireScout: () => this._acquireScout(),
      onAcquireCT: () => this._fireCTScan(false),
      onRetry: () => this._retryCase(),
      onNextCase: () => this._nextCase(),
      onNextRisShift: () => this.goToNextRisShift(this.activeWorklistUid),
      onCloseStation: () => this._returnToWalk(),
      onOpenPlugins: () => this._togglePluginsMenu(),
      onOpenProgress: () => this._openProgressTracker(),
      onStepClick: (step) => this._handleStepClick(step),
      onInteractPrompt: () => this._handleInteractPrompt(),
    });

    this._onPageShowBound = (e) => {
      if (e?.persisted) {
        this.save.reload?.();
        this._refreshTopHUD();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this._onPageShowBound);
    }
  }

  get currentCase() {
    return CT_CASES[this.caseIndex] || CT_CASES[0];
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

  async init(initialCaseParam = null) {
    const urlCtx = this.getUrlContext();
    this.risShift = !!urlCtx.risShift;

    await this.room.build();
    this._stationsSnapshot = null;

    const spawn = this.room.getWorldSpawnPoint();
    this.player.setCheckpoint(spawn.pos, spawn.yaw);
    this.player.respawn(spawn.pos, spawn.yaw);

    this.restorePreferences({ applyDifficultyFromUrl: true });

    const targetCase = initialCaseParam || urlCtx.caso;
    if (targetCase) {
      const idx = CT_CASES.findIndex(
        (c) => c.id === targetCase || String(c.index) === String(targetCase)
      );
      if (idx >= 0) this.caseIndex = idx;
    }

    this._loadCase(this.caseIndex, false);
    this._mountPlugins();

    this.hud.setTopBarVisible(true);
    this.mode = 'walk';
    this.cameraCtl.paused = false;
    this.player.enabled = true;
    this._emitPluginEvent('modeChanged');

    if (targetCase) {
      this.hud.toast(`☢️ Caso cargado: ${this.currentCase.title}`);
    }
  }

  _getExtraPluginSnapshot() {
    return {
      missionStep: this.missionStep,
      currentCase: this.currentCase,
      simState: this.simState,
      xrayActive: !!this._xrayActive,
    };
  }

  _createPluginApi() {
    return {
      ...super._createPluginApi(),
      selectCTCase: (caseId) => this._jumpToCTCase(caseId),
    };
  }

  _handleStepClick(step) {
    if (this.mode === 'scanning') return;
    if (step === 1) {
      this._openStation('order');
      return;
    }
    const targetId = step === 2 ? 'gantry' : step === 3 ? 'console' : null;
    if (!targetId) return;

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

  _jumpToCTCase(caseId) {
    if (this.mode === 'scanning') return;
    const idx = CT_CASES.findIndex((c) => c.id === caseId || String(c.index) === String(caseId));
    if (idx < 0) return;
    this._closeProgressModal();
    this.hud.setTopBarVisible(true);
    this._loadCase(idx, false);
    this._openStation('order');
  }

  _loadCase(idx, notify = true) {
    this.caseIndex = (idx + CT_CASES.length) % CT_CASES.length;
    this.activeWorklistUid = `tc:${this.currentCase.id}`;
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

    preloadScoutForCase(this.currentCase.id, this._onCTScoutLoaded);

    this._sync3DFromState();
    this._refreshTopHUD();
    this.hud.updateTimer(this.timeRemaining, this._isTimedMode());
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

    const doseMetrics = computeDoseMetrics(s, this.currentCase);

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
      muted: this.muted,
    });
  }

  _handleSelectDifficulty(modeKey) {
    if (this.mode === 'scanning') return;
    const valid = DIFFICULTY_MODES
      ? Object.prototype.hasOwnProperty.call(DIFFICULTY_MODES, modeKey)
      : ['free', 'residente', 'urgencia'].includes(modeKey);
    if (!valid || modeKey === this.difficulty) return;

    this.difficulty = modeKey;
    this.save.setPluginPrefs?.({ difficulty: modeKey });
    this.currentStreak = 0;
    this._caseScanned = false;
    this.timeRemaining = this._computeCaseTimerSec(this.currentCase, this.difficulty);
    this._lastWarnBeepSec = null;

    this._refreshTopHUD();
    this.hud.updateTimer(this.timeRemaining, this._isTimedMode());
    if (this.mode === 'order') {
      this.hud.showOrderModal(this.currentCase, this.save, this.difficulty);
    }
    this._emitPluginEvent('difficultyChanged');

    const label = DIFFICULTY_MODES?.[modeKey]?.label || modeKey;
    this.hud.toast(`Modo cambiado: ${label}`);
  }

  _onOpenStation(stationId) {
    if (this.mode === 'scanning') return;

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
      const dm = computeDoseMetrics(this.simState, this.currentCase);
      this.hud.showConsoleModal(this.currentCase, this.simState, this.hasPositioned, dm);
      this._emitPluginEvent('modeChanged');
    }
  }

  _returnToWalk() {
    if (this.mode === 'scanning') return;
    this._setGantryTransparent(false);
    this.hud.setXRayBanner(false);
    super._returnToWalk();
  }

  _handleSelectCase(idOrOpen) {
    if (this.mode === 'scanning') return;
    if (idOrOpen === 'open') {
      this._openStation('order');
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
    const hadCenterPatch =
      typeof patch.fovCenterXMm === 'number' ||
      typeof patch.fovCenterYMm === 'number' ||
      typeof patch.centerX === 'number' ||
      typeof patch.centerY === 'number' ||
      patch.nudge === 'centerX' ||
      patch.nudge === 'centerY';

    if (typeof patch.sfovMm === 'number' && [240, 320, 400, 500].includes(patch.sfovMm)) {
      s.sfovMm = patch.sfovMm;
      s.fovMm = Math.max(120, Math.min(s.fovMm, s.sfovMm));
    }
    if (typeof patch.fovMm === 'number') {
      const sfovLim = Number(s.sfovMm) || 400;
      s.fovMm = Math.max(120, Math.min(sfovLim, Math.round(patch.fovMm / 5) * 5));
    }
    if (typeof patch.fovCenterXMm === 'number') {
      s.fovCenterXMm = patch.fovCenterXMm;
    } else if (typeof patch.centerX === 'number') {
      s.fovCenterXMm = patch.centerX;
    }
    if (typeof patch.fovCenterYMm === 'number') {
      s.fovCenterYMm = patch.fovCenterYMm;
    } else if (typeof patch.centerY === 'number') {
      s.fovCenterYMm = patch.centerY;
    }
    if (patch.nudge === 'centerX') {
      s.fovCenterXMm = (s.fovCenterXMm || 0) + (Number(patch.delta) || 0);
    } else if (patch.nudge === 'centerY') {
      s.fovCenterYMm = (s.fovCenterYMm || 0) + (Number(patch.delta) || 0);
    }
    // Clamping independiente de X (AP) e Y (LAT) contra el SFOV actual
    s.fovCenterXMm = clampScoutOffsetMm(s.fovCenterXMm || 0, s.sfovMm, s.fovMm);
    s.fovCenterYMm = clampScoutOffsetMm(s.fovCenterYMm || 0, s.sfovMm, s.fovMm);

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
      hadCenterPatch ||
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
      const dm = computeDoseMetrics(s, this.currentCase);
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
    const dm = computeDoseMetrics(this.simState, this.currentCase);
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

      const risShiftUrl = this.risShift ? this.getNextRisShiftUrl(this.activeWorklistUid) : null;
      this.hud.showResultsModal(this.currentCase, evalRes, isNewRec, {
        timedOut,
        difficulty: this.difficulty,
        streak: this.currentStreak,
        bestStreak: this.save.data.bestStreak,
        risShiftUrl,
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

  _beforeModeUpdate(dt) {
    if (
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
  }

  _onModeUpdate() {
    if (this.mode === 'gantry') {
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
    }
  }

  dispose() {
    if (typeof window !== 'undefined' && this._onPageShowBound) {
      window.removeEventListener('pageshow', this._onPageShowBound);
      this._onPageShowBound = null;
    }
    super.dispose();
  }
}

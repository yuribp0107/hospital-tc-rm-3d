// Input.js — unifica teclado, ratón y táctil en un estado común (dueño: core)

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'Escape', 'Enter']);

export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this.state = {
      moveX: 0, moveZ: 0,
      jump: false, jumpPressed: false,
      run: false,
      interactPressed: false, exitPressed: false,
      minimapPressed: false, cameraModePressed: false, lightingPressed: false,
      hudCompactPressed: false, pluginsPressed: false,
      camDX: 0, camDY: 0, zoom: 0,
    };
    this.keys = new Set();
    // Aportes del táctil (los escribe TouchControls)
    this.touch = { moveX: 0, moveZ: 0, jump: false, run: false };
    this.enabled = true;
    this._drag = null; // {id, x, y}
    this.mouseSensitivity = 1;

    window.addEventListener('keydown', (e) => this._onKey(e, true));
    window.addEventListener('keyup', (e) => this._onKey(e, false));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });

    const el = domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return; // el táctil lo maneja TouchControls
      this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    });
    el.addEventListener('pointermove', (e) => {
      if (!this._drag || this._drag.id !== e.pointerId) return;
      this.state.camDX += (e.clientX - this._drag.x) * this.mouseSensitivity;
      this.state.camDY += (e.clientY - this._drag.y) * this.mouseSensitivity;
      this._drag.x = e.clientX; this._drag.y = e.clientY;
    });
    const endDrag = (e) => {
      if (this._drag && this._drag.id === e.pointerId) this._drag = null;
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('wheel', (e) => {
      if (e.target && e.target.closest && e.target.closest('.modal-card, .gantry-panel, .ui-panel, input, select, button, textarea')) return;
      e.preventDefault();
      this.state.zoom += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 100 + 0.5);
    }, { passive: false });
  }

  _onKey(e, down) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' ||
        (t.closest && t.closest('.modal-card, .gantry-panel, .ui-panel') && e.code !== 'Escape'))) {
      return;
    }
    const hasMod = !!(e.ctrlKey || e.metaKey || e.altKey);
    if (GAME_KEYS.has(e.code) && !hasMod) {
      // Evita el scroll y que Espacio/Enter "vuelvan a pulsar" un botón con foco
      if (e.code !== 'Enter' && e.code !== 'Escape') e.preventDefault();
    }
    if (down) {
      if (!this.keys.has(e.code) && !e.repeat) {
        if (e.code === 'Space') this.state.jumpPressed = true;
        if (e.code === 'KeyE') this.state.interactPressed = true;
        if (e.code === 'Escape') this.state.exitPressed = true;
        // Atajos de UI/cámara/iluminación: nunca interferir con combinaciones Ctrl/Meta/Alt del navegador
        if (!hasMod) {
          if (e.code === 'KeyM') this.state.minimapPressed = true;
          if (e.code === 'KeyC') this.state.cameraModePressed = true;
          if (e.code === 'KeyT') this.state.lightingPressed = true;
          if (e.code === 'KeyH') this.state.hudCompactPressed = true;
          if (e.code === 'KeyP') this.state.pluginsPressed = true;
        }
      }
      if (!hasMod) this.keys.add(e.code);
    } else {
      this.keys.delete(e.code);
    }
  }

  /** Simula una pulsación (lo usan los botones táctiles). */
  press(name) {
    if (name === 'jump') this.state.jumpPressed = true;
    else if (name === 'interact') this.state.interactPressed = true;
    else if (name === 'exit') this.state.exitPressed = true;
  }

  /** Recalcula los valores mantenidos. Lo llama Game al INICIO de cada frame. */
  beginFrame() {
    const k = this.keys;
    const s = this.state;
    let mx = 0, mz = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) mz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz -= 1;
    mx += this.touch.moveX;
    mz += this.touch.moveZ;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    s.moveX = mx; s.moveZ = mz;
    s.jump = k.has('Space') || this.touch.jump;
    s.run = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.run;
    if (!this.enabled) {
      s.moveX = s.moveZ = 0; s.jump = false; s.run = false;
    }
  }

  /** Limpia flancos y deltas. Lo llama Game al FINAL de cada frame. */
  endFrame() {
    const s = this.state;
    s.jumpPressed = false;
    s.interactPressed = false;
    s.exitPressed = false;
    s.minimapPressed = false;
    s.cameraModePressed = false;
    s.lightingPressed = false;
    s.hudCompactPressed = false;
    s.pluginsPressed = false;
    s.camDX = 0; s.camDY = 0; s.zoom = 0;
  }

  reset() {
    this.keys.clear();
    this.touch.moveX = this.touch.moveZ = 0;
    this.touch.jump = this.touch.run = false;
    this._drag = null;
    this.beginFrame();
  }
}

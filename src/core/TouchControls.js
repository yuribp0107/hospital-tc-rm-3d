// TouchControls.js — joystick flotante, cámara por arrastre y botones (dueño: core)

export class TouchControls {
  constructor(input, canvas, root) {
    this.input = input;
    this.canvas = canvas;
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    (root || document.body).appendChild(this.root);
    this.radius = 60;
    this.joy = null;   // {id, ox, oy}
    this.cam = null;   // {id, x, y}
    this.running = false;

    // Joystick (aparece donde se apoya el dedo)
    this.base = this._div('joy-base hidden', this.root);
    this.knob = this._div('joy-knob', this.base);

    // Botones
    const btns = this._div('touch-buttons', this.root);
    this.jumpBtn = this._btn('touch-btn touch-jump', 'Saltar', btns);
    this.runBtn = this._btn('touch-btn touch-run', 'Correr', btns);
    this.interactBtn = this._btn('touch-btn touch-interact hidden', 'Usar', this.root);

    this._hold(this.jumpBtn,
      () => { input.touch.jump = true; input.press('jump'); },
      () => { input.touch.jump = false; });
    this._hold(this.runBtn, () => {
      this.running = !this.running;
      input.touch.run = this.running;
      this.runBtn.classList.toggle('active', this.running);
    }, null);
    this._hold(this.interactBtn, () => input.press('interact'), null);

    // Joystick y cámara sobre el canvas
    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => this._move(e));
    canvas.addEventListener('pointerup', (e) => this._up(e));
    canvas.addEventListener('pointercancel', (e) => this._up(e));
    canvas.addEventListener('lostpointercapture', (e) => this._up(e));

    this.setVisible(input.isTouch);
    // Dispositivos híbridos: si llega un toque, mostrar los controles
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.visible) { input.isTouch = true; this.setVisible(true); }
    }, { capture: true });
  }

  _div(cls, parent) {
    const d = document.createElement('div');
    d.className = cls;
    parent.appendChild(d);
    return d;
  }

  _btn(cls, label, parent) {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = label;
    b.type = 'button';
    parent.appendChild(b);
    return b;
  }

  _hold(btn, onDown, onUp) {
    const active = new Set();
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      active.add(e.pointerId);
      btn.classList.add('pressed');
      onDown?.();
    });
    const up = (e) => {
      if (!active.has(e.pointerId)) return;
      active.delete(e.pointerId);
      if (active.size === 0) { btn.classList.remove('pressed'); onUp?.(); }
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setVisible(v) {
    this.visible = !!v;
    this.root.classList.toggle('hidden', !this.visible);
    document.body.classList.toggle('is-touch', this.visible);
  }

  setInteractVisible(v) {
    this.interactBtn.classList.toggle('hidden', !v);
  }

  _down(e) {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (x < window.innerWidth / 2 && !this.joy) {
      this.joy = { id: e.pointerId, ox: x, oy: y };
      this.base.style.left = x + 'px';
      this.base.style.top = y + 'px';
      this.base.classList.remove('hidden');
      this._setKnob(0, 0);
    } else if (!this.cam) {
      this.cam = { id: e.pointerId, x, y };
    } else {
      return;
    }
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
  }

  _move(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      let dx = e.clientX - this.joy.ox;
      let dy = e.clientY - this.joy.oy;
      const len = Math.hypot(dx, dy);
      if (len > this.radius) { dx *= this.radius / len; dy *= this.radius / len; }
      this._setKnob(dx, dy);
      const nx = dx / this.radius, ny = dy / this.radius;
      // zona muerta pequeña
      const mag = Math.hypot(nx, ny);
      if (mag < 0.12) { this.input.touch.moveX = 0; this.input.touch.moveZ = 0; }
      else { this.input.touch.moveX = nx; this.input.touch.moveZ = -ny; }
      // empujar el joystick al máximo = correr
      this.input.touch.run = this.running || mag > 0.97;
    } else if (this.cam && e.pointerId === this.cam.id) {
      this.input.state.camDX += e.clientX - this.cam.x;
      this.input.state.camDY += e.clientY - this.cam.y;
      this.cam.x = e.clientX; this.cam.y = e.clientY;
    }
  }

  _up(e) {
    if (this.joy && e.pointerId === this.joy.id) {
      this.joy = null;
      this.base.classList.add('hidden');
      this.input.touch.moveX = 0; this.input.touch.moveZ = 0;
      this.input.touch.run = this.running;
    } else if (this.cam && e.pointerId === this.cam.id) {
      this.cam = null;
    }
  }

  _setKnob(dx, dy) {
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
}

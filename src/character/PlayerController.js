// PlayerController.js — entrada → velocidad relativa a la cámara, salto con coyote time y
// buffer, física con ctx.physics.step, caída al vacío, eventos y parpadeo de invulnerabilidad.
//
// Convención de yaw (igual que CameraController): adelante de la cámara en el suelo =
// (-sin yaw, 0, -cos yaw); derecha = (cos yaw, 0, -sin yaw). player.yaw usa la misma convención.
import * as THREE from 'three';
import { BlockCharacter } from './BlockCharacter.js';

const WALK_SPEED = 6;
const RUN_SPEED = 10;
const JUMP_SPEED = 13;
const GROUND_ACCEL = 70;    // u/s² al acelerar en el suelo
const GROUND_DECEL = 55;    // u/s² al frenar en el suelo
const AIR_ACCEL = 22;       // control reducido en el aire
const AIR_DECEL = 5;        // en el aire casi se conserva el impulso
const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;
const FALL_OUT_Y = -20;

const EMPTY_INPUT = Object.freeze({ moveX: 0, moveZ: 0, jump: false, jumpPressed: false, run: false });

// yaw (convención cámara) ↔ facing del modelo (mira hacia (sin f, 0, cos f))
const yawToFacing = (yaw) => yaw + Math.PI;
const facingToYaw = (f) => f - Math.PI;

export class PlayerController {
  constructor(ctx) {
    this.ctx = ctx;
    this.character = new BlockCharacter();
    this.object3d = this.character.object3d;
    ctx?.scene?.add(this.object3d);

    this.body = {
      pos: new THREE.Vector3(0, 0, 0),
      vel: new THREE.Vector3(0, 0, 0),
      half: new THREE.Vector3(0.35, 1.0, 0.35),
      onGround: false,
      groundCollider: null,
    };

    this.enabled = true;
    this.onFallOut = null;
    this.checkpoint = new THREE.Vector3(0, 2, 0);
    this.checkpointYaw = 0;
    this.yaw = 0;

    this._listeners = { jump: [], land: [], fallout: [] };
    this._coyote = 0;
    this._jumpBuffer = 0;
    this._wasOnGround = false;
    this._airTime = 0;
    this._fallVy = 0;
    this._fellOut = false;
    this._flashTime = 0;
    this._flashClock = 0;
    this._wish = new THREE.Vector3();
  }

  get position() { return this.body.pos; }
  get invulnerable() { return this._flashTime > 0; }

  // ---------- eventos ----------
  on(evt, fn) {
    if (!this._listeners[evt]) this._listeners[evt] = [];
    this._listeners[evt].push(fn);
    return () => this.off(evt, fn);
  }
  off(evt, fn) {
    const arr = this._listeners[evt];
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  }
  _emit(evt, payload) {
    const arr = this._listeners[evt];
    if (!arr) return;
    for (const fn of arr.slice()) {
      try { fn(payload); } catch (e) { console.error(`[PlayerController] error en evento '${evt}':`, e); }
    }
  }

  // ---------- API ----------
  respawn(vec3, yaw = 0) {
    if (vec3) this.body.pos.copy(vec3);
    this.body.vel.set(0, 0, 0);
    this.body.onGround = false;
    this.body.groundCollider = null;
    this._coyote = 0;
    this._jumpBuffer = 0;
    this._wasOnGround = false;
    this._airTime = 0;
    this._fallVy = 0;
    this._fellOut = false;
    this.yaw = yaw || 0;
    this.character.setFacing(yawToFacing(this.yaw), true);
    this.object3d.position.copy(this.body.pos);
    this.ctx?.cameraCtl?.snapBehind?.(this.yaw);
  }

  setCheckpoint(vec3, yaw) {
    if (vec3) this.checkpoint.copy(vec3);
    if (typeof yaw === 'number') this.checkpointYaw = yaw;
  }

  flash(seconds = 1.5) {
    this._flashTime = Math.max(this._flashTime, seconds);
    this._flashClock = 0;
  }

  // ---------- bucle ----------
  update(dt, inputState, cameraYaw = 0) {
    if (!(dt > 0)) return;
    const body = this.body;
    const inp = this.enabled && inputState ? inputState : EMPTY_INPUT;

    // --- dirección deseada relativa a la cámara ---
    let mx = Number(inp.moveX) || 0;
    let mz = Number(inp.moveZ) || 0;
    const mag = Math.hypot(mx, mz);
    if (mag > 1) { mx /= mag; mz /= mag; }
    const s = Math.sin(cameraYaw), c = Math.cos(cameraYaw);
    // adelante = (-s, -c), derecha = (c, -s)
    const wx = -s * mz + c * mx;
    const wz = -c * mz - s * mx;
    const wishLen = Math.hypot(wx, wz);
    const maxSpeed = inp.run ? RUN_SPEED : WALK_SPEED;
    const tx = wx * maxSpeed;
    const tz = wz * maxSpeed;

    // --- aceleración / frenado hacia la velocidad objetivo ---
    const grounded = body.onGround;
    const hasInput = wishLen > 0.01;
    const rate = grounded ? (hasInput ? GROUND_ACCEL : GROUND_DECEL) : (hasInput ? AIR_ACCEL : AIR_DECEL);
    const dx = tx - body.vel.x;
    const dz = tz - body.vel.z;
    const dlen = Math.hypot(dx, dz);
    const maxStep = rate * dt;
    if (dlen <= maxStep || dlen < 1e-6) {
      body.vel.x = tx; body.vel.z = tz;
    } else {
      body.vel.x += (dx / dlen) * maxStep;
      body.vel.z += (dz / dlen) * maxStep;
    }

    // --- salto: coyote time + buffer ---
    if (inp.jumpPressed) this._jumpBuffer = JUMP_BUFFER;
    else this._jumpBuffer = Math.max(0, this._jumpBuffer - dt);
    if (grounded) this._coyote = COYOTE_TIME;
    else this._coyote = Math.max(0, this._coyote - dt);

    let jumped = false;
    if (this._jumpBuffer > 0 && this._coyote > 0 && body.vel.y <= 0.5) {
      body.vel.y = JUMP_SPEED;
      body.onGround = false;
      this._coyote = 0;
      this._jumpBuffer = 0;
      jumped = true;
    }

    // --- física ---
    const vyBefore = body.vel.y;
    const wasOnGround = grounded && !jumped;
    this.ctx?.physics?.step(body, dt);
    if (jumped) this._emit('jump');

    if (!body.onGround) {
      this._airTime += dt;
      this._fallVy = Math.min(vyBefore, body.vel.y);
    } else {
      if (!wasOnGround && this._airTime > 0.05) {
        const impact = Math.max(0, -this._fallVy, -vyBefore);
        this.character.land(Math.min(1, impact / 25));
        this._emit('land', { impact });
      }
      this._airTime = 0;
      this._fallVy = 0;
    }
    this._wasOnGround = body.onGround;

    // --- caída al vacío ---
    if (body.pos.y < FALL_OUT_Y) {
      if (!this._fellOut) {
        this._fellOut = true;
        this._emit('fallout');
        if (typeof this.onFallOut === 'function') {
          try { this.onFallOut(this); } catch (e) { console.error('[PlayerController] onFallOut:', e); }
        } else {
          this.respawn(this.checkpoint, this.checkpointYaw);
        }
      }
    } else if (this._fellOut && body.pos.y > FALL_OUT_Y + 1) {
      this._fellOut = false;
    }
    // Si sigue cayendo sin respawn (onFallOut no lo hizo), evitar que se aleje infinitamente.
    if (body.pos.y < FALL_OUT_Y - 60) {
      body.pos.y = FALL_OUT_Y - 60;
      body.vel.set(0, 0, 0);
    }

    // --- orientación del personaje ---
    if (hasInput) {
      const facing = Math.atan2(wx, wz);
      this.character.setFacing(facing);
      this.yaw = facingToYaw(facing);
    }

    // --- visual ---
    this.object3d.position.copy(body.pos);
    const hSpeed = Math.hypot(body.vel.x, body.vel.z);
    this.character.update(dt, { speed: hSpeed, onGround: body.onGround, vy: body.vel.y });

    // --- parpadeo de invulnerabilidad ---
    if (this._flashTime > 0) {
      this._flashTime -= dt;
      this._flashClock += dt;
      if (this._flashTime <= 0) {
        this._flashTime = 0;
        this.object3d.visible = true;
      } else {
        this.object3d.visible = Math.floor(this._flashClock * 12) % 2 === 0;
      }
    }
  }
}

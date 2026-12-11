// Physics.js — colisiones AABB simples resueltas eje por eje (dueño: core)
import * as THREE from 'three';

export const GRAVITY = 38;
const EPS = 0.001;
const MAX_FALL = 60;
const _box = new THREE.Box3();
const _c = new THREE.Vector3();
const _ray = new THREE.Ray();
const _hit = new THREE.Vector3();

/**
 * Collider: { box:Box3, object:Object3D|null, type:'solid'|'lava'|'trigger', dynamic, enabled,
 *             velocity:Vector3, delta:Vector3, onEnter, onExit, onStay, data }
 * Body: { pos:Vector3 (centro de los PIES), vel:Vector3, half:Vector3, onGround, groundCollider }
 */
export class Physics {
  constructor() {
    this.colliders = [];
    this.gravity = GRAVITY;
    this._bodies = new Set();
  }

  addBox(target, opts = {}) {
    const c = {
      box: new THREE.Box3(),
      object: null,
      type: opts.type || 'solid',
      dynamic: !!opts.dynamic,
      enabled: true,
      velocity: new THREE.Vector3(),
      delta: new THREE.Vector3(),
      onEnter: opts.onEnter || null,
      onExit: opts.onExit || null,
      onStay: opts.onStay || null,
      data: opts.data,
      _center: new THREE.Vector3(),
    };
    if (target && target.isObject3D) {
      c.object = target;
      target.updateWorldMatrix(true, true);
      c.box.setFromObject(target);
    } else if (target && target.center && target.size) {
      const [x, y, z] = target.center;
      const [sx, sy, sz] = target.size;
      c.box.min.set(x - sx / 2, y - sy / 2, z - sz / 2);
      c.box.max.set(x + sx / 2, y + sy / 2, z + sz / 2);
    } else if (target && target.isBox3) {
      c.box.copy(target);
    } else {
      throw new Error('physics.addBox: target inválido');
    }
    c.box.getCenter(c._center);
    this.colliders.push(c);
    return c;
  }

  /** Recalcula la Box3 de un collider estático cuyo objeto se movió una vez (p. ej. al teletransportarlo). */
  refresh(collider) {
    if (collider.object) {
      collider.object.updateWorldMatrix(true, true);
      collider.box.setFromObject(collider.object);
      collider.box.getCenter(collider._center);
    }
  }

  remove(collider) {
    const i = this.colliders.indexOf(collider);
    if (i >= 0) this.colliders.splice(i, 1);
    for (const b of this._bodies) {
      b._contacts?.delete(collider);
      if (b.groundCollider === collider) b.groundCollider = null;
    }
  }

  clear() {
    this.colliders.length = 0;
    for (const b of this._bodies) { b._contacts?.clear(); b.groundCollider = null; }
  }

  /**
   * Una vez por frame (lo llama Game ANTES de mover al jugador y DESPUÉS de animar el nivel):
   * recalcula las cajas de los colliders dinámicos y su desplazamiento del frame.
   */
  update(dt) {
    for (const c of this.colliders) {
      if (!c.dynamic || !c.object) continue;
      c.object.updateWorldMatrix(true, true);
      c.box.setFromObject(c.object);
      c.box.getCenter(_c);
      c.delta.subVectors(_c, c._center);
      // Un salto enorme (teletransporte) no arrastra al jugador
      if (c.delta.lengthSq() > 25) c.delta.set(0, 0, 0);
      c.velocity.copy(c.delta).multiplyScalar(dt > 0 ? 1 / dt : 0);
      c._center.copy(_c);
    }
  }

  _bodyBox(body, out, grow = 0) {
    out.min.set(body.pos.x - body.half.x - grow, body.pos.y - grow, body.pos.z - body.half.z - grow);
    out.max.set(body.pos.x + body.half.x + grow, body.pos.y + body.half.y * 2 + grow, body.pos.z + body.half.z + grow);
    return out;
  }

  step(body, dt) {
    this._bodies.add(body);
    if (!body._contacts) body._contacts = new Set();

    // 1) Plataformas dinámicas: el que está parado encima se mueve con ellas
    const g = body.groundCollider;
    if (g && g.enabled && g.dynamic && this.colliders.includes(g)) {
      body.pos.add(g.delta);
    }

    // 2) Gravedad
    body.vel.y -= this.gravity * dt;
    if (body.vel.y < -MAX_FALL) body.vel.y = -MAX_FALL;

    body.onGround = false;
    body.groundCollider = null;

    // 3) Movimiento por subpasos para no atravesar plataformas finas
    const maxV = Math.max(Math.abs(body.vel.x), Math.abs(body.vel.y), Math.abs(body.vel.z));
    const steps = Math.min(8, Math.max(1, Math.ceil((maxV * dt) / 0.25)));
    const sdt = dt / steps;
    for (let s = 0; s < steps; s++) {
      this._moveAxis(body, 'y', sdt);
      this._moveAxis(body, 'x', sdt);
      this._moveAxis(body, 'z', sdt);
    }

    // 4) Contactos (triggers, lava y cualquier collider con callbacks)
    this._contacts(body, dt);
  }

  _moveAxis(body, axis, dt) {
    const v = body.vel[axis];
    body.pos[axis] += v * dt;
    const bb = this._bodyBox(body, _box);
    for (const c of this.colliders) {
      if (!c.enabled || c.type === 'trigger') continue;
      const b = c.box;
      if (bb.max.x <= b.min.x + EPS || bb.min.x >= b.max.x - EPS ||
          bb.max.y <= b.min.y + EPS || bb.min.y >= b.max.y - EPS ||
          bb.max.z <= b.min.z + EPS || bb.min.z >= b.max.z - EPS) continue;
      // Penetración hacia cada lado de este eje
      const penPos = bb.max[axis] - b.min[axis]; // empujar hacia -axis
      const penNeg = b.max[axis] - bb.min[axis]; // empujar hacia +axis
      let pushNeg; // true = empujar hacia -axis
      if (v > 0) pushNeg = true;
      else if (v < 0) pushNeg = false;
      else pushNeg = penPos < penNeg;
      if (axis === 'y' && !pushNeg && penNeg > 0.6 && v >= 0) {
        // caso raro: metido profundamente; preferir lo más corto
        pushNeg = penPos < penNeg;
      }
      if (pushNeg) {
        body.pos[axis] -= penPos + EPS;
        if (body.vel[axis] > 0) body.vel[axis] = 0;
      } else {
        body.pos[axis] += penNeg + EPS;
        if (body.vel[axis] < 0) body.vel[axis] = 0;
        if (axis === 'y') { body.onGround = true; body.groundCollider = c; }
      }
      this._bodyBox(body, bb);
    }
  }

  _contacts(body, dt) {
    const bb = this._bodyBox(body, _box, 0.06);
    const now = new Set();
    // copia: los callbacks pueden quitar colliders (monedas recogidas)
    const list = this.colliders.slice();
    for (const c of list) {
      if (!c.enabled) continue;
      if (!c.onEnter && !c.onStay && !c.onExit) continue;
      if (bb.intersectsBox(c.box)) now.add(c);
    }
    for (const c of now) {
      if (!body._contacts.has(c)) {
        body._contacts.add(c);
        c.onEnter?.(body, c);
      }
      if (this.colliders.includes(c) && c.enabled) c.onStay?.(body, c, dt);
    }
    for (const c of Array.from(body._contacts)) {
      if (!now.has(c)) {
        body._contacts.delete(c);
        if (this.colliders.includes(c)) c.onExit?.(body, c);
      }
    }
  }

  /** Distancia al primer sólido en la dirección dada, o null. Ignora cajas que contienen el origen. */
  raycast(origin, dir, maxDist = Infinity) {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir).normalize();
    let best = null;
    for (const c of this.colliders) {
      if (!c.enabled || c.type === 'trigger') continue;
      if (c.box.containsPoint(origin)) continue;
      if (_ray.intersectBox(c.box, _hit)) {
        const d = _hit.distanceTo(origin);
        if (d <= maxDist && (best === null || d < best)) best = d;
      }
    }
    return best;
  }
}

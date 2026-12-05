// CameraController.js — cámara en 3ª persona orbitando al jugador (dueño: core)
import * as THREE from 'three';

const _target = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _desired = new THREE.Vector3();

export class CameraController {
  constructor(camera, input, physics) {
    this.camera = camera;
    this.input = input;
    this.physics = physics;
    this.yaw = 0;          // ver convención en CONTRACT.md
    this.pitch = 0.42;     // radianes; positivo = cámara por encima
    this.distance = 6.5;
    this.targetDistance = 6.5;
    this.minDist = 2.8; this.maxDist = 11;
    this.minPitch = -0.2; this.maxPitch = 1.25;
    this.height = 1.6;     // altura del punto de mira sobre los pies
    this.sensitivity = 0.005;
    this.touchSensitivity = 0.008;
    this._curDist = 6.5;
    this._smoothTarget = new THREE.Vector3();
    this._first = true;
    this.paused = false;
  }

  snapBehind(yaw = 0) {
    this.yaw = yaw;
    this.pitch = 0.42;
    this._first = true;
  }

  update(dt, targetPos) {
    if (this.paused) return;
    const s = this.input.state;
    const sens = this.input.isTouch ? this.touchSensitivity : this.sensitivity;
    this.yaw -= s.camDX * sens;
    this.pitch += s.camDY * sens;
    this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch));
    if (s.zoom) this.targetDistance = Math.max(this.minDist, Math.min(this.maxDist, this.targetDistance + s.zoom));
    this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 10);

    _target.set(targetPos.x, targetPos.y + this.height, targetPos.z);
    if (this._first) { this._smoothTarget.copy(_target); }
    else {
      // seguimiento suave, más rápido en vertical cuando cae lejos
      const k = Math.min(1, dt * 14);
      this._smoothTarget.lerp(_target, k);
      if (this._smoothTarget.distanceTo(_target) > 6) this._smoothTarget.copy(_target);
    }

    const cp = Math.cos(this.pitch);
    _dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();

    // Evitar que una pared quede entre la cámara y el jugador
    let want = this.distance;
    const hit = this.physics ? this.physics.raycast(this._smoothTarget, _dir, this.distance + 0.5) : null;
    if (hit !== null) want = Math.max(1.2, hit - 0.4);
    if (this._first || want < this._curDist) this._curDist = want;            // acercar al instante
    else this._curDist += (want - this._curDist) * Math.min(1, dt * 4);       // alejar suave

    _desired.copy(this._smoothTarget).addScaledVector(_dir, this._curDist);
    this.camera.position.copy(_desired);
    this.camera.lookAt(this._smoothTarget);
    this._first = false;
  }
}

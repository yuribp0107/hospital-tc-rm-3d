// constants.js — Constantes globales, modos de dificultad y rutas de especialidades del Hospital 3D

export const CM_TO_WORLD = 0.015; // 100 cm = 1.5 unidades 3D (altura paciente adulto ~1.78 m)
export const STORAGE_KEY = 'simuladorTcRoblox.v1';
export const SCHEMA_VERSION = 2;

export const DIFFICULTY_MODES = {
  free: {
    id: 'free',
    label: 'Práctica Libre',
    shortLabel: 'Libre',
    description: 'Sin límite de tiempo. Entrenamiento guiado de posicionamiento, contraste y ALARA.',
    timed: false,
    timeScale: 0,
    coinMultiplier: 1.0,
    xpMultiplier: 1.0,
  },
  residente: {
    id: 'residente',
    label: 'Guardia Residente',
    shortLabel: 'Residente',
    description: 'Turno clínico con temporizador estándar por caso (+35% monedas y XP).',
    timed: true,
    timeScale: 1.0,
    coinMultiplier: 1.35,
    xpMultiplier: 1.35,
  },
  urgencia: {
    id: 'urgencia',
    label: 'Guardia Urgencia',
    shortLabel: 'Urgencia',
    description: 'Alta presión de urgencias (tiempo al 65% por caso, +75% monedas y XP).',
    timed: true,
    timeScale: 0.65,
    coinMultiplier: 1.75,
    xpMultiplier: 1.75,
  },
};

export const SPECIALTY_ROUTES = Object.freeze({
  hub: 'index.html',
  tc: 'tc/index.html',
  rm: 'rm/index.html',
  rx: 'rx/index.html',
});

export function resolveRoute(target, basePrefix = '.') {
  const key = String(target || 'hub').toLowerCase();
  const rel = Object.prototype.hasOwnProperty.call(SPECIALTY_ROUTES, key)
    ? SPECIALTY_ROUTES[key]
    : SPECIALTY_ROUTES.hub;
  const prefix = String(basePrefix ?? '.').replace(/\/+$/, '');
  if (!prefix) return rel;
  return `${prefix}/${rel}`;
}

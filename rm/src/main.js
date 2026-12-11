// main.js — Punto de entrada aislado de Mundo RM 3.0T (Resonancia Magnética)
import { RMGame } from './sim/RMGame.js';

const game = new RMGame({
  canvas: document.getElementById('game'),
  uiRoot: document.getElementById('ui-root'),
  hudRoot: document.getElementById('hud'),
  basePrefix: '..',
});

game.boot();

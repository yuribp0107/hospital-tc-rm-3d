// main.js — punto de entrada del módulo aislado Mundo TC (Tomografía Computarizada)
import { TCGame } from './sim/TCGame.js';

const game = new TCGame({
  canvas: document.getElementById('game'),
  uiRoot: document.getElementById('ui-root'),
  hudRoot: document.getElementById('hud'),
});

game.boot();

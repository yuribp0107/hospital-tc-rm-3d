// main.js — punto de entrada de Hospital TC Bloques
import * as THREE from 'three';
import { SimulatorGame } from './sim/SimulatorGame.js';

const params = new URLSearchParams(location.search);
if (String(params.get('ala') || '').toLowerCase() === 'rx') {
  location.replace('./rx/index.html?lang=es&from=hospital');
} else {
  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const game = new SimulatorGame({ renderer, canvas });

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    game.camera.aspect = w / h;
    game.camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);

  const casoParam = params.get('caso');

  async function boot() {
    try {
      await game.init(casoParam);
      const loading = document.getElementById('loading');
      if (loading) {
        loading.classList.add('fade-out');
        setTimeout(() => loading.classList.add('hidden'), 350);
      }
      let last = performance.now();
      function loop(now) {
        requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;
        game.update(dt);
        game.render();
      }
      requestAnimationFrame(loop);
    } catch (err) {
      console.error('[Hospital TC Bloques] Error al iniciar:', err);
      window.__mbError?.('Error al iniciar el simulador: ' + (err?.message || err));
    }
  }

  boot();
}

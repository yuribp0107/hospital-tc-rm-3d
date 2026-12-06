// MinimapPlugin.js — Plano 2D interactivo del Hospital TC + RM 3.0T y brújula al objetivo activo
import {
  HOSPITAL_BOUNDS,
  projectWorldToMinimap,
  computeWaypointInfo,
} from '../uiPluginMath.js';

const CANVAS_W = 230;
const CANVAS_H = 114;
const CANVAS_PAD = 10;
const MOBILE_BP = 780;

const STATION_META = {
  order: { short: 'Orden Médica', color: '#38bdf8', wing: 'tc', x: -3.2, z: 4.3 },
  gantry: { short: 'Escáner TC', color: '#facc15', wing: 'tc', x: 0.95, z: -1.35 },
  console: { short: 'Consola TC', color: '#34d399', wing: 'tc', x: 7.4, z: -2.5 },
  wardrobe: { short: 'Vestuario', color: '#818cf8', wing: 'tc', x: -6.1, z: 5.2 },
  'mri-console': { short: 'Consola RM', color: '#ec4899', wing: 'rm', x: 14.2, z: -2.2 },
  'mri-gantry': { short: 'Imán RM 3.0T', color: '#a855f7', wing: 'rm', x: 19.4, z: -0.8 },
};

const FALLBACK_STATIONS = Object.entries(STATION_META).map(([id, m]) => ({
  id,
  label: m.short,
  x: m.x,
  z: m.z,
  wing: m.wing,
}));

const COMPASS_ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const COMPASS_DIRS = [
  'al frente',
  'adelante-der.',
  'a la derecha',
  'atrás-der.',
  'detrás',
  'atrás-izq.',
  'a la izquierda',
  'adelante-izq.',
];

function getCompassFromWaypoint(info) {
  if (!info || !Number.isFinite(info.distanceM)) return { arrow: '•', dirText: '' };
  if (info.distanceM < 0.35) return { arrow: '◎', dirText: 'aquí' };
  const rel = Number.isFinite(info.relativeAngleRad) ? info.relativeAngleRad : 0;
  const sector = ((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8;
  return { arrow: COMPASS_ARROWS[sector], dirText: COMPASS_DIRS[sector] };
}

function getActiveObjectiveId(snapshot) {
  if (!snapshot) return 'order';
  if (snapshot.activeWing === 'rm') {
    return snapshot.mriState?.inIsocenter ? 'mri-console' : 'mri-gantry';
  }
  const step = Number(snapshot.missionStep) || 1;
  if (step === 1) return 'order';
  if (step === 2) return 'gantry';
  return 'console';
}

function shortStationLabel(station) {
  if (!station) return 'Objetivo';
  if (STATION_META[station.id]?.short) return STATION_META[station.id].short;
  return String(station.label || station.id).replace(/^[^\p{L}\p{N}]+/u, '').trim() || 'Objetivo';
}

export function createMinimapPlugin() {
  let api = null;
  let enabled = true;
  let collapsed = false;
  let userToggledDesktop = false;
  let userExpandedMobile = false;
  let lastViewportMobile = false;

  let container = null;
  let cardEl = null;
  let toggleChip = null;
  let chipDistEl = null;
  let canvas = null;
  let ctx = null;
  let compassEl = null;
  let wingTagEl = null;

  let animTime = 0;
  let lastSnapshot = null;
  let cachedStations = [];
  let onResizeBound = null;

  function isMobileViewport(snap) {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= MOBILE_BP || Boolean(snap?.isTouch);
  }

  function resizeCanvas() {
    if (!canvas || !ctx || typeof window === 'undefined') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(CANVAS_W * dpr);
    const targetH = Math.round(CANVAS_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function applyCollapseUI() {
    if (!container || !cardEl || !toggleChip) return;
    cardEl.classList.toggle('hidden', collapsed);
    toggleChip.classList.toggle('hidden', !collapsed);
    container.classList.toggle('is-collapsed', collapsed);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('uip-minimap-collapsed', collapsed || !enabled);
    }
  }

  function syncVisibility(snap) {
    if (!container) return;
    const mode = snap?.mode || 'walk';
    const visible = enabled && mode === 'walk';
    container.classList.toggle('hidden', !visible);
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('uip-minimap-collapsed', !visible || collapsed);
    }
  }

  function getStationsList(snap) {
    const src = Array.isArray(snap?.stations) && snap.stations.length > 0
      ? snap.stations
      : FALLBACK_STATIONS;
    return src.map((st) => {
      const meta = STATION_META[st.id] || {};
      const x = Number.isFinite(st.x) ? st.x : (st.pos?.x ?? meta.x ?? 0);
      const z = Number.isFinite(st.z) ? st.z : (st.pos?.z ?? meta.z ?? 0);
      return {
        id: st.id,
        label: st.label || meta.short || st.id,
        x,
        z,
        wing: st.wing || meta.wing || (x >= 11.25 ? 'rm' : 'tc'),
        color: meta.color || '#38bdf8',
      };
    });
  }

  function drawLine(x1, z1, x2, z2) {
    const a = projectWorldToMinimap(x1, z1, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const b = projectWorldToMinimap(x2, z2, CANVAS_W, CANVAS_H, CANVAS_PAD);
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  }

  function fillWorldRect(x1, z1, x2, z2, fillStyle, strokeStyle = null, lineWidth = 1) {
    const a = projectWorldToMinimap(x1, z1, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const b = projectWorldToMinimap(x2, z2, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const rx = Math.min(a.px, b.px);
    const ry = Math.min(a.py, b.py);
    const rw = Math.abs(b.px - a.px);
    const rh = Math.abs(b.py - a.py);
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fillRect(rx, ry, rw, rh);
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.strokeRect(rx, ry, rw, rh);
    }
    return { rx, ry, rw, rh };
  }

  function drawMinimap(snap) {
    if (!ctx || !canvas) return;
    resizeCanvas();

    const { minX, maxX, minZ, maxZ } = HOSPITAL_BOUNDS;
    const stations = getStationsList(snap);
    cachedStations = stations;

    const activeObjId = getActiveObjectiveId(snap);
    const activeStation = stations.find((s) => s.id === activeObjId) || stations[0] || null;
    const playerPos = snap?.playerPos || { x: 0, y: 0, z: 7.2 };
    const playerYaw = Number.isFinite(snap?.playerYaw) ? snap.playerYaw : 0;

    // 1. Fondo clínico oscuro
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#070e1c';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Zonas de piso (Ala TC vs Ala RM 3.0T)
    fillWorldRect(minX, minZ, 4.2, maxZ, 'rgba(14, 165, 233, 0.11)'); // Sala TC + Recepción
    fillWorldRect(4.2, minZ, 11.25, maxZ, 'rgba(16, 185, 129, 0.08)'); // Sala Consola TC
    fillWorldRect(11.25, minZ, 17.2, maxZ, 'rgba(139, 92, 246, 0.11)'); // Zona III Consola RM
    fillWorldRect(17.2, minZ, maxX, maxZ, 'rgba(192, 132, 252, 0.12)'); // Zona IV Imán 3.0T

    // Resaltar ligeramente el ala activa
    if (snap?.activeWing === 'rm') {
      fillWorldRect(11.25, minZ, maxX, maxZ, 'rgba(192, 132, 252, 0.06)', 'rgba(192, 132, 252, 0.35)', 1);
    } else {
      fillWorldRect(minX, minZ, 11.25, maxZ, 'rgba(56, 189, 248, 0.05)', 'rgba(56, 189, 248, 0.32)', 1);
    }

    // 3. Perímetro exterior del hospital
    fillWorldRect(minX, minZ, maxX, maxZ, null, 'rgba(148, 163, 184, 0.55)', 1.25);

    // 4. Muros divisores internos con vanos de puertas y ventanas blindadas
    ctx.lineCap = 'square';

    // Muro X = 4.2 (Sala TC <-> Consola TC, vidrio plomado Z -5.8..0.8, puerta Z 2.0..4.6, pasillo RM Z 5.0..7.6)
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.lineWidth = 1.6;
    drawLine(4.2, minZ, 4.2, -5.8);
    drawLine(4.2, 0.8, 4.2, 2.0);
    drawLine(4.2, 4.6, 4.2, 5.0);
    drawLine(4.2, 7.6, 4.2, maxZ);
    // Vidrio plomado
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 1.4;
    drawLine(4.2, -5.8, 4.2, 0.8);

    // Muro X = 11.25 (Divisor Ala TC / Ala RM 3.0T, portal abierto Z 4.8..7.8)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.82)';
    ctx.lineWidth = 2;
    drawLine(11.25, minZ, 11.25, 4.8);
    drawLine(11.25, 7.8, 11.25, maxZ);
    // Marco portal RM
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.65)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    drawLine(11.25, 4.8, 11.25, 7.8);
    ctx.setLineDash([]);

    // Muro X = 17.2 (Zona III <-> Zona IV Imán, ventana Faraday Z -6.0..1.0, puerta RF Z 2.0..4.6)
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.72)';
    ctx.lineWidth = 1.6;
    drawLine(17.2, minZ, 17.2, -6.0);
    drawLine(17.2, 1.0, 17.2, 2.0);
    drawLine(17.2, 4.6, 17.2, maxZ);
    // Ventana RF cobre
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 1.4;
    drawLine(17.2, -6.0, 17.2, 1.0);

    // 5. Etiquetas discretas de zonas
    ctx.font = '700 7.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const lblTC = projectWorldToMinimap(-1.8, -6.5, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const lblCon = projectWorldToMinimap(7.7, -6.5, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const lblZ3 = projectWorldToMinimap(14.2, -6.5, CANVAS_W, CANVAS_H, CANVAS_PAD);
    const lblZ4 = projectWorldToMinimap(21.9, -6.5, CANVAS_W, CANVAS_H, CANVAS_PAD);
    ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
    ctx.fillText('SALA TC', lblTC.px, lblTC.py + 1);
    ctx.fillStyle = 'rgba(110, 231, 183, 0.72)';
    ctx.fillText('CONSOLA', lblCon.px, lblCon.py + 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.78)';
    ctx.fillText('RM Z-III', lblZ3.px, lblZ3.py + 1);
    ctx.fillStyle = 'rgba(216, 180, 254, 0.8)';
    ctx.fillText('IMÁN 3.0T', lblZ4.px, lblZ4.py + 1);

    // 6. Marcadores de equipos mayores: Escáner TC (-1.5, -2.5) e Imán RM (22.0, -2.2)
    // Tomógrafo TC + camilla
    fillWorldRect(-2.95, -3.15, -0.05, -1.85, 'rgba(56, 189, 248, 0.25)', 'rgba(125, 211, 252, 0.85)', 1.2);
    fillWorldRect(-1.95, -1.85, -1.05, 0.3, 'rgba(148, 163, 184, 0.32)', 'rgba(148, 163, 184, 0.65)', 0.9);
    const ctCenter = projectWorldToMinimap(-1.5, -2.5, CANVAS_W, CANVAS_H, CANVAS_PAD);
    ctx.beginPath();
    ctx.arc(ctCenter.px, ctCenter.py, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = snap?.xrayActive ? '#ef4444' : '#0284c7';
    ctx.fill();

    // Perímetro 5 Gauss + Imán RM 3.0T + camilla
    ctx.save();
    ctx.setLineDash([2, 2]);
    fillWorldRect(18.9, -4.4, 25.1, 2.0, null, 'rgba(250, 204, 21, 0.35)', 0.9);
    ctx.restore();
    fillWorldRect(20.7, -3.4, 23.3, -1.0, 'rgba(168, 85, 247, 0.28)', 'rgba(216, 180, 254, 0.88)', 1.2);
    fillWorldRect(21.55, -1.0, 22.45, 1.2, 'rgba(148, 163, 184, 0.32)', 'rgba(192, 132, 252, 0.65)', 0.9);
    const mriCenter = projectWorldToMinimap(22.0, -2.2, CANVAS_W, CANVAS_H, CANVAS_PAD);
    ctx.beginPath();
    ctx.arc(mriCenter.px, mriCenter.py, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = '#c084fc';
    ctx.fill();

    // 7. Línea guía direccional desde jugador hacia estación objetivo
    const pProj = projectWorldToMinimap(playerPos.x ?? 0, playerPos.z ?? 0, CANVAS_W, CANVAS_H, CANVAS_PAD);
    if (activeStation) {
      const tProj = projectWorldToMinimap(activeStation.x, activeStation.z, CANVAS_W, CANVAS_H, CANVAS_PAD);
      ctx.save();
      ctx.strokeStyle = activeStation.wing === 'rm'
        ? 'rgba(232, 121, 249, 0.72)'
        : 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.lineDashOffset = -animTime * 14;
      ctx.beginPath();
      ctx.moveTo(pProj.px, pProj.py);
      ctx.lineTo(tProj.px, tProj.py);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Todas las estaciones (resaltando el objetivo activo con anillo pulsante)
    for (const st of stations) {
      const sProj = projectWorldToMinimap(st.x, st.z, CANVAS_W, CANVAS_H, CANVAS_PAD);
      const isTarget = activeStation && st.id === activeStation.id;

      if (isTarget) {
        const pulse = (Math.sin(animTime * 4.2) + 1) * 0.5;
        ctx.beginPath();
        ctx.arc(sProj.px, sProj.py, 5.2 + pulse * 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = st.wing === 'rm'
          ? `rgba(232, 121, 249, ${0.85 - pulse * 0.55})`
          : `rgba(56, 189, 248, ${0.88 - pulse * 0.55})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(sProj.px, sProj.py, isTarget ? 4.0 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = st.color;
      ctx.fill();
      ctx.strokeStyle = isTarget ? '#ffffff' : 'rgba(15, 23, 42, 0.9)';
      ctx.lineWidth = isTarget ? 1.3 : 1;
      ctx.stroke();
    }

    // 9. Jugador + cono de visión usando playerYaw (forward = (-sin yaw, -cos yaw))
    const fx = -Math.sin(playerYaw);
    const fz = -Math.cos(playerYaw);
    const screenAngle = Math.atan2(fz, fx);
    const fovHalf = 0.48; // ~27.5°

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pProj.px, pProj.py);
    ctx.arc(pProj.px, pProj.py, 17, screenAngle - fovHalf, screenAngle + fovHalf);
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(pProj.px, pProj.py, 2, pProj.px, pProj.py, 17);
    coneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
    coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.02)');
    ctx.fillStyle = coneGrad;
    ctx.fill();

    // Punto del jugador
    ctx.beginPath();
    ctx.arc(pProj.px, pProj.py, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 10. Actualizar pie de brújula y chip colapsado
    if (activeStation) {
      const info = computeWaypointInfo(playerPos, playerYaw, activeStation);
      const { arrow } = getCompassFromWaypoint(info);
      const distStr = `${info.distanceM.toFixed(1)} m`;
      const nameStr = shortStationLabel(activeStation);
      if (compassEl) {
        compassEl.textContent = `${distStr} · ${arrow} ${nameStr}`;
      }
      if (chipDistEl) {
        chipDistEl.textContent = `${distStr} ${arrow}`;
      }
    }
    if (wingTagEl) {
      const isRM = snap?.activeWing === 'rm';
      wingTagEl.textContent = isRM ? 'ALA RM' : 'ALA TC';
      wingTagEl.classList.toggle('is-rm', isRM);
    }
  }

  function findStationAtClientPoint(clientX, clientY) {
    if (!canvas || cachedStations.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const mx = ((clientX - rect.left) / rect.width) * CANVAS_W;
    const my = ((clientY - rect.top) / rect.height) * CANVAS_H;

    let best = null;
    let bestDist = 16; // radio táctil generoso en px lógicos
    for (const st of cachedStations) {
      const p = projectWorldToMinimap(st.x, st.z, CANVAS_W, CANVAS_H, CANVAS_PAD);
      const d = Math.hypot(mx - p.px, my - p.py);
      if (d <= bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return best;
  }

  function handleCanvasClick(e) {
    const st = findStationAtClientPoint(e.clientX, e.clientY);
    if (!st || !api) return;
    const snap = api.getSnapshot?.() || lastSnapshot;
    api.audio?.play?.('click');

    if (snap?.activeWing && st.wing && st.wing !== snap.activeWing) {
      api.teleportWing?.(st.wing);
      return;
    }

    const playerPos = snap?.playerPos || { x: 0, z: 7.2 };
    const playerYaw = Number.isFinite(snap?.playerYaw) ? snap.playerYaw : 0;
    const info = computeWaypointInfo(playerPos, playerYaw, st);
    const { arrow, dirText } = getCompassFromWaypoint(info);
    const shortName = shortStationLabel(st);
    const dirSuffix = dirText ? ` (${arrow} ${dirText})` : '';
    api.notify?.(`📍 ${shortName}: a ${info.distanceM.toFixed(1)} m${dirSuffix}`, 2600);
  }

  function handleCanvasMove(e) {
    if (!canvas) return;
    const st = findStationAtClientPoint(e.clientX, e.clientY);
    canvas.style.cursor = st ? 'pointer' : 'default';
    canvas.title = st
      ? `${shortStationLabel(st)} — clic para ubicar o cambiar de ala`
      : 'Clic en una estación para guía o cambio de ala';
  }

  return {
    id: 'minimap',
    name: 'Minimapa y Brújula',
    icon: '🗺️',
    description: 'Plano 2D de Ala TC/RM y guía direccional al objetivo.',
    defaultEnabled: true,

    mount(pluginApi) {
      api = pluginApi;
      if (typeof document === 'undefined') return;
      const root = api?.uiRoot || document.getElementById('ui-root');
      if (!root) return;

      lastSnapshot = api?.getSnapshot?.() || null;
      lastViewportMobile = isMobileViewport(lastSnapshot);
      collapsed = lastViewportMobile;

      container = document.createElement('div');
      container.id = 'uipMinimap';
      container.className = 'uip-minimap';
      container.innerHTML = `
        <button type="button" class="uip-minimap-toggle hidden" id="uipMinimapToggle" title="Expandir minimapa hospitalario (M)">
          <span>🗺️ Mapa</span>
          <span class="uip-mini-dist" id="uipMinimapChipDist">— m</span>
        </button>
        <div class="uip-minimap-card ui-panel" id="uipMinimapCard">
          <div class="uip-minimap-head">
            <div class="uip-minimap-title">
              <span>🗺️ Mapa Hospital</span>
              <span class="uip-minimap-wing" id="uipMinimapWing">ALA TC</span>
            </div>
            <button type="button" class="uip-minimap-btn" id="uipMinimapCollapse" title="Minimizar minimapa" aria-label="Minimizar minimapa">—</button>
          </div>
          <div class="uip-minimap-stage">
            <canvas class="uip-minimap-canvas" id="uipMinimapCanvas" width="${CANVAS_W}" height="${CANVAS_H}"></canvas>
          </div>
          <div class="uip-minimap-foot">
            <span class="uip-minimap-compass" id="uipMinimapCompass">— m · Orden Médica</span>
          </div>
        </div>
      `;

      root.appendChild(container);
      cardEl = container.querySelector('#uipMinimapCard');
      toggleChip = container.querySelector('#uipMinimapToggle');
      chipDistEl = container.querySelector('#uipMinimapChipDist');
      canvas = container.querySelector('#uipMinimapCanvas');
      compassEl = container.querySelector('#uipMinimapCompass');
      wingTagEl = container.querySelector('#uipMinimapWing');
      ctx = canvas.getContext('2d');

      container.querySelector('#uipMinimapCollapse').addEventListener('click', () => {
        api.audio?.play?.('click');
        collapsed = true;
        if (isMobileViewport(lastSnapshot)) userExpandedMobile = false;
        else userToggledDesktop = true;
        applyCollapseUI();
      });

      toggleChip.addEventListener('click', () => {
        api.audio?.play?.('click');
        collapsed = false;
        if (isMobileViewport(lastSnapshot)) userExpandedMobile = true;
        else userToggledDesktop = false;
        applyCollapseUI();
        drawMinimap(api.getSnapshot?.() || lastSnapshot);
      });

      canvas.addEventListener('click', handleCanvasClick);
      canvas.addEventListener('mousemove', handleCanvasMove);

      onResizeBound = () => {
        const nowMobile = isMobileViewport(lastSnapshot);
        if (nowMobile !== lastViewportMobile) {
          lastViewportMobile = nowMobile;
          if (nowMobile) {
            collapsed = !userExpandedMobile;
          } else {
            collapsed = userToggledDesktop;
          }
          applyCollapseUI();
        }
        resizeCanvas();
        if (enabled && !collapsed) {
          drawMinimap(api?.getSnapshot?.() || lastSnapshot);
        }
      };
      window.addEventListener('resize', onResizeBound);

      applyCollapseUI();
      syncVisibility(lastSnapshot);
      drawMinimap(lastSnapshot);
    },

    update(dt, snapshot) {
      lastSnapshot = snapshot || lastSnapshot;
      animTime += Math.min(Number(dt) || 0, 0.1);

      const nowMobile = isMobileViewport(lastSnapshot);
      if (nowMobile !== lastViewportMobile) {
        lastViewportMobile = nowMobile;
        collapsed = nowMobile ? !userExpandedMobile : userToggledDesktop;
        applyCollapseUI();
      }

      syncVisibility(lastSnapshot);
      if (!enabled || (lastSnapshot?.mode || 'walk') !== 'walk') return;

      if (!collapsed) {
        drawMinimap(lastSnapshot);
      } else {
        // Actualizar solo la distancia compacta del chip sin repintar el canvas oculto
        const stations = getStationsList(lastSnapshot);
        const activeId = getActiveObjectiveId(lastSnapshot);
        const activeStation = stations.find((s) => s.id === activeId) || stations[0];
        if (activeStation && chipDistEl) {
          const p = lastSnapshot?.playerPos || { x: 0, z: 7.2 };
          const yaw = Number.isFinite(lastSnapshot?.playerYaw) ? lastSnapshot.playerYaw : 0;
          const info = computeWaypointInfo(p, yaw, activeStation);
          const { arrow } = getCompassFromWaypoint(info);
          chipDistEl.textContent = `${info.distanceM.toFixed(1)}m ${arrow}`;
        }
      }
    },

    onEvent(evt, payload) {
      if (evt === 'modeChanged' || evt === 'ctStateChanged' || evt === 'mriStateChanged') {
        const isSnap = payload
          && typeof payload === 'object'
          && ('mode' in payload || 'playerPos' in payload || 'activeWing' in payload);
        lastSnapshot = isSnap ? payload : (api?.getSnapshot?.() || lastSnapshot);
        syncVisibility(lastSnapshot);
        if (enabled && !collapsed && (lastSnapshot?.mode || 'walk') === 'walk') {
          drawMinimap(lastSnapshot);
        }
      }
    },

    setEnabled(next) {
      enabled = Boolean(next);
      const snap = api?.getSnapshot?.() || lastSnapshot;
      syncVisibility(snap);
      if (enabled && !collapsed && (snap?.mode || 'walk') === 'walk') {
        drawMinimap(snap);
      }
    },

    dispose() {
      if (onResizeBound && typeof window !== 'undefined') {
        window.removeEventListener('resize', onResizeBound);
        onResizeBound = null;
      }
      if (container) {
        container.remove();
        container = null;
      }
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('uip-minimap-collapsed');
      }
      cardEl = null;
      toggleChip = null;
      chipDistEl = null;
      canvas = null;
      ctx = null;
      compassEl = null;
      wingTagEl = null;
    },
  };
}

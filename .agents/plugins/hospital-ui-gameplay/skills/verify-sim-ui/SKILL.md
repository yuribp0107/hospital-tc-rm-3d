---
name: verify-sim-ui
description: Run layered verification (ES module syntax check, Node unit tests, and live desktop/mobile browser inspection) for the Hospital TC & RM 3.0T simulator UI plugins.
---

# Verify Simulator UI & Gameplay Plugins

Execute all three verification layers in order. Stop and fix any failure before marking work complete.

## Layer 1 — ES Module Syntax Check
Validate every JavaScript module under `src/` with Node's built-in parser:

```bash
for f in src/*.js src/**/*.js src/**/**/*.js; do
  [ -f "$f" ] && node --check "$f"
done
```

Also verify `.agents/plugins/hospital-ui-gameplay/plugin.json` parses cleanly as JSON.

## Layer 2 — Headless Node Unit Tests
Run the built-in Node test runner (zero external dependencies):

```bash
node --test tests/ui_plugins.test.mjs
```

Confirm all tests pass with **0 failures** and **0 skipped tests**, covering:
- `src/ui/uiPluginMath.js` (minimap bounds/clamping, waypoint distance/bearing, CT/MRI coach rules, rank progress).
- `src/ui/UIPluginManager.js` (registration, duplicate ID guard, enable/disable persistence, update/event filtering, disposal).
- `src/core/Save.js` (legacy v1 backward compatibility, isolated MRI tracks vs. CT `completed`, 25-case summary, plugin preferences).
- Workspace plugin metadata (`plugin.json`, `rules/AGENTS.md`, `skills/verify-sim-ui/SKILL.md`).

## Layer 3 — Live Browser Verification (Desktop & Mobile)
Serve the repository over local static HTTP (e.g. `python3 -m http.server 8081`) and inspect in a live browser:

1. **Desktop (`1280x720`)**:
   - Page loads with **0 console errors** and **0 failed network requests**.
   - Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Test hotkeys and interactive controls:
     - `M`: toggles Minimap & Compass plugin.
     - `C`: cycles 3D camera presets (`standard` / `wide` / `shoulder`).
     - `T`: cycles hospital lighting presets (`clinical_day` / `night_shift` / `high_contrast`).
     - `H`: toggles compact HUD mode (`body.hud-compact`).
     - `P` or `🧩 Plugins`: opens Plugins popover; `Escape` or outside click closes it.
   - Verify clickable HUD affordances (contextual prompt, mission steps, rank pill -> 25-case Progress Tracker modal with TC / RM PosiCoil / RM Planificador tabs).
   - Open CT Gantry panel and MRI PosiCoil panel to confirm live Clinical Coach rendering (and verify CT coach hides in `urgencia` mode).

2. **Mobile (`390x844`)**:
   - Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
   - Minimap starts collapsed into a non-intrusive chip and Quick Controls do not collide with `#touch-controls`.
   - Modals, popover, and HUD badges remain readable and touch-accessible.

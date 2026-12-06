# Hospital TC & RM 3.0T — Workspace Rules

## Architecture & Zero-Dependency Policy
- This repository uses **vanilla ES Modules** with a local Three.js r170 bundle under `vendor/three/` mapped in `index.html`.
- **Never** introduce `npm`, `package.json`, bundlers, TypeScript build steps, or external CDN scripts. All source files must execute directly in modern browsers over static HTTP.

## Pure Logic vs. DOM / 3D Separation
- Keep pure math, coordinate projections, clinical checklists, and progression calculations inside DOM-free, Three.js-free ES modules (such as `src/ui/uiPluginMath.js`) so they can be verified directly with `node --test`.
- Keep `src/core/Save.js` injectable (`new Save(storage)`) and strictly backward-compatible with legacy `simuladorTcRoblox.v1` JSON payloads. Never mix MRI completions into CT `data.completed`.

## Modular UI Plugin Architecture
- Every optional gameplay/HUD module must be registered through `UIPluginManager` (`src/ui/UIPluginManager.js`) using the lifecycle contract: `{ id, name, icon, description, defaultEnabled, mount, update, onEvent, setEnabled, dispose }`.
- Respect plugin enabled states in `update()` and `emit()`, persist toggles via `Save`, and guard plugin callbacks so a fault in one plugin never halts the simulation loop.
- Preserve clinical difficulty integrity: `evaluateCTCoach` and `ClinicalCoachPlugin` must hide coaching spoilers in `urgencia` mode and use summary-only feedback in `residente` mode.

## Input, Styling & Mobile Safety
- Never intercept browser shortcuts (`ctrlKey`, `metaKey`, `altKey`) or hijack typing/panel interactions inside `.modal-card`, `.gantry-panel`, `.ui-panel`, `input`, `select`, or `textarea` (except `Escape`).
- Mark floating interactive overlays with `.ui-panel` so pointer drags do not rotate the 3D camera.
- Ensure touch-safe responsive layouts at `<=780px` and `<=480px`: zero horizontal overflow (`scrollWidth <= innerWidth`) and zero overlap with `#touch-controls`.

## Git Hygiene
- Never run `git commit` or `git push` without explicit user approval.

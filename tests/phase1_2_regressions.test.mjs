// tests/phase1_2_regressions.test.mjs — Regression assertions for Phase 1-2 UI, modular architecture, icons, tokens, and assets

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UIPluginManager } from '../shared/ui/UIPluginManager.js';
import { Save } from '../shared/core/Save.js';
import { icon } from '../shared/ui/icons.js';
import { MRI_CASES, resetMRIStateForCase } from '../rm/src/sim/MRICases.js';
import {
  preloadScoutForCase,
  hasUserCustomScout,
  getRealCTAxialImage,
} from '../tc/src/sim/ScoutRenderer.js';
import {
  preloadMRIDatasetForAnatomy,
  offMRIDatasetLoad,
  hasBuiltinMRIPlaneDataset,
  hasBuiltinMRIResultAtlas,
} from '../rm/src/sim/MRIPlannerRenderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function walkFiles(dirPath) {
  const out = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function createMockDocument() {
  const docListeners = new Map();

  class MockElement {
    constructor(tagName = 'div') {
      this.tagName = String(tagName).toUpperCase();
      this.id = '';
      this.className = '';
      this.dataset = {};
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.listeners = new Map();
      this.checked = false;
      this.type = '';
      this.textContent = '';
      this._innerHTML = '';
      this._queryMap = new Map();
      const self = this;
      this.classList = {
        _set() {
          return new Set(self.className.split(/\s+/).filter(Boolean));
        },
        add(...cls) {
          const s = this._set();
          for (const c of cls) if (c) s.add(c);
          self.className = [...s].join(' ');
        },
        remove(...cls) {
          const s = this._set();
          for (const c of cls) s.delete(c);
          self.className = [...s].join(' ');
        },
        toggle(c, force) {
          const s = this._set();
          const has = s.has(c);
          const next = force === undefined ? !has : Boolean(force);
          if (next) s.add(c);
          else s.delete(c);
          self.className = [...s].join(' ');
          return next;
        },
        contains(c) {
          return this._set().has(c);
        },
      };
    }

    set innerHTML(val) {
      this._innerHTML = String(val ?? '');
      if (this._innerHTML === '') {
        this.children = [];
      }
    }

    get innerHTML() {
      return this._innerHTML;
    }

    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
    }

    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }

    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }

    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
        this.parentNode = null;
      }
    }

    contains(node) {
      if (node === this) return true;
      return this.children.some((c) => c.contains?.(node));
    }

    closest(selector) {
      const parts = String(selector).split(',').map((s) => s.trim());
      let cur = this;
      while (cur) {
        for (const p of parts) {
          if (p.startsWith('#') && cur.id === p.slice(1)) return cur;
          if (p.startsWith('.') && cur.classList.contains(p.slice(1))) return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    dispatchEvent(evt) {
      const list = this.listeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    }

    querySelector(sel) {
      if (this.id === 'uiPluginsPopover' || this._innerHTML.includes('plugins-popover-head')) {
        if (!this._queryMap.has(sel)) {
          const mockChild = new MockElement('button');
          this._queryMap.set(sel, mockChild);
        }
        return this._queryMap.get(sel);
      }
      for (const c of this.children) {
        if (sel.startsWith('#') && c.id === sel.slice(1)) return c;
        const found = c.querySelector?.(sel);
        if (found) return found;
      }
      return null;
    }
  }

  return {
    MockElement,
    createElement(tag) {
      return new MockElement(tag);
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!docListeners.has(type)) return;
      docListeners.set(type, docListeners.get(type).filter((f) => f !== fn));
    },
    dispatchDocument(type, evt) {
      for (const fn of (docListeners.get(type) || [])) {
        fn(evt);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 1. UIPluginManager audio.play('click') & #btnHubOpenPlugins exclusion
// ---------------------------------------------------------------------------

test('UIPluginManager calls audio.play("click") (zero audio.click) and excludes #btnHubOpenPlugins on outside click', () => {
  const src = readRepoFile('shared/ui/UIPluginManager.js');
  assert.doesNotMatch(src, /audio\??\.click\b/, 'UIPluginManager must never call broken audio.click()');
  assert.match(src, /#btnHubOpenPlugins/, 'UIPluginManager must exclude #btnHubOpenPlugins in pointerdown handler');
  assert.match(src, /getProgressSummary\?\.\(\)\?\.totalCases/, 'UIPluginManager must render dynamic totalCases');

  const quickSrc = readRepoFile('shared/ui/plugins/QuickControlsPlugin.js');
  assert.doesNotMatch(quickSrc, /25 casos/, 'QuickControlsPlugin must not contain stale 25 casos text');
  assert.match(quickSrc, /getProgressSummary\?\.\(\)\?\.totalCases/, 'QuickControlsPlugin must use dynamic totalCases');

  const prevDoc = globalThis.document;
  const mockDoc = createMockDocument();
  globalThis.document = mockDoc;

  try {
    const playCalls = [];
    let brokenClickCalls = 0;
    const mockAudio = {
      play(sound) { playCalls.push(sound); },
      click() { brokenClickCalls += 1; },
    };

    const hostRoot = mockDoc.createElement('div');
    const save = new Save(createMemoryStorage());
    const mgr = new UIPluginManager({ hostRoot, save, audio: mockAudio, onNotify: () => {} });
    mgr.register({
      id: 'sample',
      name: 'Sample Plugin',
      icon: '🩺',
      description: 'desc',
      defaultEnabled: true,
    });

    mgr.mountAll({
      getSnapshot: () => ({ cameraPreset: 'standard', lightingPreset: 'clinical_day', hudCompact: false }),
      cycleCameraPreset: () => {},
      cycleLightingPreset: () => {},
      toggleHudCompact: () => {},
    });

    const popover = mgr._popoverEl;
    assert.ok(popover, 'popover element should be built when DOM is available');

    // Trigger every interactive control inside popover
    popover.querySelector('[data-uip-action="close"]').dispatchEvent({ type: 'click' });
    popover.querySelector('[data-uip-preset="camera"]').dispatchEvent({ type: 'click' });
    popover.querySelector('[data-uip-preset="lighting"]').dispatchEvent({ type: 'click' });
    popover.querySelector('[data-uip-preset="hudCompact"]').dispatchEvent({ type: 'click' });
    popover.querySelector('[data-uip-preset="progress"]').dispatchEvent({ type: 'click' });

    const toggleCheckbox = mgr._toggleInputs.get('sample');
    assert.ok(toggleCheckbox, 'plugin checkbox should be registered');
    toggleCheckbox.checked = false;
    toggleCheckbox.dispatchEvent({ type: 'change' });

    assert.equal(brokenClickCalls, 0, 'audio.click() must never be invoked');
    assert.deepEqual(playCalls, ['click', 'click', 'click', 'click', 'click', 'click']);

    // Outside click check: clicking #btnHubOpenPlugins child icon must NOT close open menu
    mgr.openMenu();
    assert.equal(mgr.isMenuOpen(), true);

    const hubBtn = mockDoc.createElement('button');
    hubBtn.id = 'btnHubOpenPlugins';
    const hubIconChild = mockDoc.createElement('svg');
    hubBtn.appendChild(hubIconChild);

    mockDoc.dispatchDocument('pointerdown', { target: hubIconChild });
    assert.equal(mgr.isMenuOpen(), true, 'Clicking #btnHubOpenPlugins must leave menu open for toggleMenu()');

    // Clicking #btnOpenPlugins must also leave menu open
    const hudBtn = mockDoc.createElement('button');
    hudBtn.id = 'btnOpenPlugins';
    mockDoc.dispatchDocument('pointerdown', { target: hudBtn });
    assert.equal(mgr.isMenuOpen(), true);

    // Clicking an unrelated element outside must close menu
    const outsideEl = mockDoc.createElement('div');
    mockDoc.dispatchDocument('pointerdown', { target: outsideEl });
    assert.equal(mgr.isMenuOpen(), false, 'Outside pointerdown must close menu');

    mgr.dispose();
  } finally {
    globalThis.document = prevDoc;
  }
});

// ---------------------------------------------------------------------------
// 2. Monolith src/ deleted, legacy mri/ intact, zero dead refs, isolated prefixes & lazy preloads
// ---------------------------------------------------------------------------

test('src/ is deleted, legacy mri/ stays intact, zero dead refs across TCGame/TCHUD/RMGame/RMHUD/HubApp, and exclusive worklist prefixes', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'src')), false, 'Superseded src/ directory must be deleted');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'mri/posicoil/index.html')), true, 'mri/posicoil/index.html must stay intact');
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'mri/planificador/index.html')), true, 'mri/planificador/index.html must stay intact');

  const tcGameSrc = readRepoFile('tc/src/sim/TCGame.js');
  const tcHudSrc = readRepoFile('tc/src/ui/TCHUD.js');
  const rmGameSrc = readRepoFile('rm/src/sim/RMGame.js');
  const rmHudSrc = readRepoFile('rm/src/ui/RMHUD.js');
  const hubAppSrc = readRepoFile('hub/src/HubApp.js');

  for (const forbidden of [
    'MRIBridge',
    'AssetLoader',
    'mriModal',
    'syncMRIState',
    'onSelectMRICoil',
    'onSelectMRITab',
    'MRI_COIL_TABLE_Z',
    '_openMRIModal',
    '_handleMRIMessage',
  ]) {
    for (const [label, content] of [
      ['TCGame.js', tcGameSrc],
      ['TCHUD.js', tcHudSrc],
      ['RMGame.js', rmGameSrc],
      ['RMHUD.js', rmHudSrc],
      ['HubApp.js', hubAppSrc],
    ]) {
      assert.equal(content.includes(forbidden), false, `${label} must not reference ${forbidden}`);
    }
  }

  // activeWorklistUid assignments in TCGame.js only use tc: (or null)
  const tcUidAssignments = [...tcGameSrc.matchAll(/this\.activeWorklistUid\s*=\s*([^;\n]+)/g)].map((m) => m[1].trim());
  assert.ok(tcUidAssignments.length >= 1, 'TCGame.js must assign activeWorklistUid');
  for (const expr of tcUidAssignments) {
    if (expr === 'null' || expr === 'item.uid') continue;
    assert.match(expr, /^`tc:/, `Unexpected TCGame activeWorklistUid assignment: ${expr}`);
  }

  // activeWorklistUid assignments in RMGame.js only use mri_pos: or mri_plan: (or null)
  const rmUidAssignments = [...rmGameSrc.matchAll(/this\.activeWorklistUid\s*=\s*([^;\n]+)/g)].map((m) => m[1].trim());
  assert.ok(rmUidAssignments.length >= 4, 'RMGame.js must assign activeWorklistUid for pos/plan tracks');
  for (const expr of rmUidAssignments) {
    if (expr === 'null' || expr === 'item.uid') continue;
    assert.match(expr, /^`(?:mri_pos|mri_plan):/, `Unexpected RMGame activeWorklistUid assignment: ${expr}`);
  }
  assert.doesNotMatch(tcGameSrc + rmGameSrc, /activeWorklistUid\s*=\s*`(?:ct|pos|plan):/);

  // Zero preloadDefaultScouts / preloadDefaultMRIDatasets in TCGame & RMGame
  assert.doesNotMatch(tcGameSrc, /preloadDefaultScouts/);
  assert.doesNotMatch(rmGameSrc, /preloadDefaultMRIDatasets/);

  // Bound preload callbacks created once and reused cleanly
  assert.match(tcGameSrc, /this\._onCTScoutLoaded\s*=\s*\(/);
  assert.match(tcGameSrc, /preloadScoutForCase\(\s*this\.currentCase\.id\s*,\s*this\._onCTScoutLoaded\s*\)/);
  assert.match(rmGameSrc, /this\._onMRIDatasetLoaded\s*=\s*\(/);
  assert.match(rmGameSrc, /preloadMRIDatasetForAnatomy\(\s*targetAnat\s*,\s*this\._onMRIDatasetLoaded\s*\)/);

  // resetMRIStateForCase includes required defaults
  assert.equal(MRI_CASES.length, 14);
  const mriReset = resetMRIStateForCase(MRI_CASES[0]);
  assert.equal(mriReset.tablePosZ, 0);
  assert.equal(mriReset.safetyCleared, false);
  assert.equal(mriReset.lastScore, null);
  assert.equal(mriReset.completedCount, 0);
});

// ---------------------------------------------------------------------------
// 3. Preload helpers are safe no-ops in Node & deduplicate single-case/anatomy loads
// ---------------------------------------------------------------------------

test('preloadScoutForCase and preloadMRIDatasetForAnatomy are safe no-ops in Node and load single case/anatomy with listener cleanup', () => {
  assert.equal(typeof globalThis.Image, 'undefined');

  // Safe no-ops in Node
  assert.doesNotThrow(() => preloadScoutForCase('craneo'));
  assert.doesNotThrow(() => preloadScoutForCase('craneo', () => {}));
  assert.doesNotThrow(() => preloadMRIDatasetForAnatomy('brain'));
  assert.doesNotThrow(() => preloadMRIDatasetForAnatomy('shoulder', () => {}));
  assert.doesNotThrow(() => offMRIDatasetLoad(() => {}));

  assert.equal(hasUserCustomScout('craneo', 'LAT'), false);
  assert.equal(getRealCTAxialImage('craneo'), null);
  assert.equal(hasBuiltinMRIPlaneDataset('SAG', 'shoulder'), false);
  assert.equal(hasBuiltinMRIResultAtlas('shoulder'), false);

  // Mock Image verifies single-case / single-anatomy preload & no duplicate listeners
  const prevImage = globalThis.Image;
  const createdImages = [];
  class MockImage {
    constructor() {
      this._src = '';
      this.onload = null;
      this.onerror = null;
      createdImages.push(this);
    }
    set src(v) {
      this._src = v;
    }
    get src() {
      return this._src;
    }
  }
  globalThis.Image = MockImage;

  try {
    let ctCalls = 0;
    const ctListener = () => { ctCalls += 1; };
    preloadScoutForCase('torax', ctListener);
    preloadScoutForCase('torax', ctListener);

    const ctImages = createdImages.splice(0, createdImages.length);
    assert.equal(ctImages.length, 3, 'torax case must preload only LAT + AP + AXIAL (3 images)');
    assert.ok(ctImages.every((im) => im.src.includes('torax')));

    for (const im of ctImages) im.onload?.();
    assert.equal(ctCalls, 3, 'deduplicated listener fires once per loaded CT image');
    assert.ok(getRealCTAxialImage('torax'), 'axial image cached after onload');

    let mriCalls = 0;
    const mriListener = () => { mriCalls += 1; };
    preloadMRIDatasetForAnatomy('shoulder', mriListener);
    preloadMRIDatasetForAnatomy('shoulder', mriListener);

    const mriImages = createdImages.splice(0, createdImages.length);
    assert.equal(mriImages.length, 4, 'shoulder anatomy must preload only 3 sheets + 1 body atlas (4 images)');
    assert.equal(mriImages.filter((im) => im.src.includes('shoulder_')).length, 3);
    assert.equal(mriImages.filter((im) => im.src.includes('results_body_atlas')).length, 1);

    // Load first 3 sheets, then remove listener via offMRIDatasetLoad before atlas onload
    mriImages[0].onload?.();
    mriImages[1].onload?.();
    mriImages[2].onload?.();
    assert.equal(mriCalls, 3);

    offMRIDatasetLoad(mriListener);
    mriImages[3].onload?.();
    assert.equal(mriCalls, 3, 'removed listener must not fire after offMRIDatasetLoad');
    assert.equal(hasBuiltinMRIPlaneDataset('SAG', 'shoulder'), true);
    assert.equal(hasBuiltinMRIResultAtlas('shoulder'), true);
  } finally {
    globalThis.Image = prevImage;
  }
});

// ---------------------------------------------------------------------------
// 4. shared/ui/icons.js
// ---------------------------------------------------------------------------

test('shared/ui/icons.js exports icon() returning valid <svg> markup for key icons and "" for unknown names', () => {
  const keyIcons = [
    'hospital', 'ct', 'mri', 'brain', 'clipboard', 'coat', 'plugins', 'help',
    'volumeOn', 'volumeOff', 'close', 'eye', 'upload', 'reset', 'check', 'shield',
    'headphones', 'laser', 'target', 'play', 'arrowRight', 'chevronLeft', 'chevronRight',
    'trash', 'spark', 'database', 'syringe', 'timer', 'trophy', 'layers', 'sliders', 'alert',
  ];

  for (const name of keyIcons) {
    const svg = icon(name);
    assert.equal(typeof svg, 'string', `icon("${name}") must return string`);
    assert.ok(svg.startsWith('<svg'), `icon("${name}") must start with <svg`);
    assert.ok(svg.endsWith('</svg>'), `icon("${name}") must end with </svg>`);
    assert.ok(svg.includes('class="ui-ico"'), `icon("${name}") should apply default class`);
    assert.ok(svg.includes('viewBox="0 0 24 24"'), `icon("${name}") must include 24x24 viewBox`);
    assert.ok(svg.includes('aria-hidden="true"'), `icon("${name}") must be aria-hidden`);
  }

  const customSvg = icon('hospital', 'ui-ico ui-ico-lg');
  assert.ok(customSvg.includes('class="ui-ico ui-ico-lg"'));

  const escapedSvg = icon('ct', '" onclick="alert(1)');
  assert.ok(!escapedSvg.includes('" onclick="'), 'class attribute must be escaped');
  assert.ok(escapedSvg.includes('&quot;'));

  for (const bad of ['non_existent_icon', '', null, undefined, 42, 'toString', '__proto__']) {
    assert.equal(icon(bad), '', `unknown icon ${String(bad)} must return empty string`);
  }
});

// ---------------------------------------------------------------------------
// 5. Zero purple-on-dark colors across CSS & shared MinimapPlugin.js
// ---------------------------------------------------------------------------

test('Zero purple-on-dark hex or rgba colors exist in tokens.css, style.css, ui-plugins.css, or MinimapPlugin.js', () => {
  const forbiddenHexRe = /#(?:a855f7|c084fc|e879f9|f0abfc|7c3aed|db2777|6d28d9|9333ea|0a0819|0b081a|0f0a20)\b/i;
  const forbiddenRgbaRe = /rgba?\(\s*(?:168\s*,\s*85\s*,\s*247|192\s*,\s*132\s*,\s*252|139\s*,\s*92\s*,\s*246|217\s*,\s*70\s*,\s*239|232\s*,\s*121\s*,\s*249|244\s*,\s*114\s*,\s*182)\b/i;

  const targets = [
    'css/tokens.css',
    'css/style.css',
    'css/ui-plugins.css',
    'shared/ui/plugins/MinimapPlugin.js',
  ];

  for (const file of targets) {
    const content = readRepoFile(file);
    assert.equal(forbiddenHexRe.test(content), false, `${file} contains forbidden purple hex color`);
    assert.equal(forbiddenRgbaRe.test(content), false, `${file} contains forbidden purple rgba color`);
  }
});

// ---------------------------------------------------------------------------
// 6. Tokens, CSS cascade, reduced-motion, DOM hooks, HTML accessibility/Zero-CDN & asset budget
// ---------------------------------------------------------------------------

test('Design tokens, CSS cascade, reduced-motion, DOM hooks across Hub/TC/RM, Zero-CDN, assets < 11.0 MB, and zero package.json', () => {
  const tokensCss = readRepoFile('css/tokens.css');
  const styleCss = readRepoFile('css/style.css');
  const pluginsCss = readRepoFile('css/ui-plugins.css');

  // :root tokens exist and all var(--*) references resolve cleanly
  assert.match(tokensCss, /:root\s*\{/);
  for (const requiredToken of [
    '--bg-canvas', '--surface-0', '--surface-1', '--surface-2', '--surface-glass',
    '--accent-ct', '--accent-rm', '--status-ok', '--status-warn', '--status-danger',
    '--font-sans', '--font-mono', '--z-hud', '--z-modal',
  ]) {
    assert.ok(tokensCss.includes(`${requiredToken}:`), `Missing ${requiredToken} in css/tokens.css`);
  }

  const definedTokens = new Set([...tokensCss.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
  for (const [name, css] of [['tokens.css', tokensCss], ['style.css', styleCss], ['ui-plugins.css', pluginsCss]]) {
    const refs = [...css.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map((m) => m[1]);
    const missing = [...new Set(refs.filter((r) => !definedTokens.has(r) && r !== '--uip-mobile-top'))];
    assert.deepEqual(missing, [], `Undefined CSS variables in ${name}`);

    let braceBal = 0;
    for (const ch of css) {
      if (ch === '{') braceBal += 1;
      else if (ch === '}') braceBal -= 1;
    }
    assert.equal(braceBal, 0, `Unbalanced braces in ${name}`);
  }

  // @media (prefers-reduced-motion: reduce) exists in css/style.css
  assert.match(styleCss, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);

  // CSS cascade check: style.css orders <=780px before <=520px; ui-plugins.css <=780px does NOT override HUD buttons/pills
  const idx780Style = styleCss.indexOf('@media (max-width: 780px)');
  const idx520Style = styleCss.indexOf('@media (max-width: 520px)');
  assert.ok(idx780Style >= 0 && idx520Style > idx780Style, 'style.css must order <=520px after <=780px');

  const plugins780Match = pluginsCss.match(/@media\s*\(\s*max-width:\s*780px\s*\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(plugins780Match, 'ui-plugins.css should define @media (max-width: 780px)');
  assert.doesNotMatch(plugins780Match[1], /\.hud-right-group|\.hud-pill|\.hud-btn/, 'ui-plugins.css <=780px must not override .hud-right-group/.hud-pill/.hud-btn');
  assert.doesNotMatch(tokensCss + styleCss + pluginsCss, /https?:\/\//i, 'CSS files must not reference external URLs');

  // Verify HTML CSS link order, accessible viewport, meta description, and Zero-CDN across index.html, tc/index.html, rm/index.html
  const htmlPages = [
    { path: 'index.html', cssPrefix: './css/' },
    { path: 'tc/index.html', cssPrefix: '../css/' },
    { path: 'rm/index.html', cssPrefix: '../css/' },
  ];
  for (const page of htmlPages) {
    const html = readRepoFile(page.path);
    const idxTokens = html.indexOf(`${page.cssPrefix}tokens.css`);
    const idxStyle = html.indexOf(`${page.cssPrefix}style.css`);
    const idxPlugins = html.indexOf(`${page.cssPrefix}ui-plugins.css`);
    assert.ok(
      idxTokens >= 0 && idxStyle > idxTokens && idxPlugins > idxStyle,
      `${page.path}: CSS link order must be tokens.css -> style.css -> ui-plugins.css`
    );

    assert.match(html, /<meta\s+name="description"\s+content="[^"]+"/i, `${page.path} must include meta description`);
    const vpMatch = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i);
    assert.ok(vpMatch, `${page.path} must include viewport meta`);
    assert.match(vpMatch[1], /width=device-width/);
    assert.match(vpMatch[1], /initial-scale=1/);
    assert.doesNotMatch(vpMatch[1], /maximum-scale=1|user-scalable=no/i);

    const htmlWithoutSvgXmlns = html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
    assert.doesNotMatch(htmlWithoutSvgXmlns, /https?:\/\//i, `${page.path} must not contain external CDN URLs`);
  }

  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'package.json')), false, 'Zero-dependency repo must not introduce package.json');

  // Preserved DOM hooks across Hub, TC, and RM
  const baseHudSrc = readRepoFile('shared/ui/BaseHUD.js');
  const hubCombined = readRepoFile('index.html') + '\n' + readRepoFile('hub/src/HubApp.js');
  const tcCombined = readRepoFile('tc/index.html') + '\n' + readRepoFile('tc/src/ui/TCHUD.js') + '\n' + baseHudSrc;
  const rmCombined = readRepoFile('rm/index.html') + '\n' + readRepoFile('rm/src/ui/RMHUD.js') + '\n' + baseHudSrc;

  for (const hook of [
    'serviceHubModal', 'serviceHubTitle', 'hubProgressSummary', 'hubRankPill',
    'hubWorklistTabs', 'hubWorklistList', 'btnHubAttendNext', 'btnHubEnterTC',
    'btnHubEnterRM', 'btnHubEnterRX', 'helpModal', 'ui-panel',
  ]) {
    assert.ok(hubCombined.includes(hook), `Hub DOM hook missing: ${hook}`);
  }

  for (const hook of [
    'hud', 'orderModal', 'gantryPanel', 'consoleModal', 'resultsModal', 'helpModal',
    'ui-panel', 'btnOpenPlugins', 'hudRankPill', 'hudMissionSteps', 'btnBackToHospital', 'btnRisShiftNext',
  ]) {
    assert.ok(tcCombined.includes(hook), `TC DOM hook missing: ${hook}`);
  }

  for (const hook of [
    'hud', 'mriGantryPanel', 'mriResultsModal', 'mriConsoleModal', 'mriPlanResultsModal',
    'helpModal', 'ui-panel', 'btnOpenPlugins', 'hudRankPill', 'hudMriSteps',
    'btnBackToHospital', 'btnMriResRisShift', 'btnMriPlanResRisShift',
  ]) {
    assert.ok(rmCombined.includes(hook), `RM DOM hook missing: ${hook}`);
  }

  // Combined assets budget (tc/assets + rm/assets + assets/ATTRIBUTION.md) < 11.0 MB
  const tcBytes = walkFiles(path.join(REPO_ROOT, 'tc', 'assets')).reduce((sum, f) => sum + fs.statSync(f).size, 0);
  const rmBytes = walkFiles(path.join(REPO_ROOT, 'rm', 'assets')).reduce((sum, f) => sum + fs.statSync(f).size, 0);
  const attribBytes = fs.statSync(path.join(REPO_ROOT, 'assets', 'ATTRIBUTION.md')).size;
  const totalAssetBytes = tcBytes + rmBytes + attribBytes;
  assert.ok(totalAssetBytes < 11.0 * 1024 * 1024, `Combined assets size ${totalAssetBytes} exceeds 11.0 MB`);
});

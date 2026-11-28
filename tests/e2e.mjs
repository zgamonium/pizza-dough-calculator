
/**
 * End-to-end tests for the pizza dough calculator (WebView2 app = HTML + JS).
 * Drives a real Chrome/Edge instance over the Chrome DevTools Protocol,
 * without any npm dependencies.
 *
 * Usage:
 *   node tests/e2e.mjs                  # run every test
 *   node tests/e2e.mjs --filter=water   # run only tests whose name contains "water"
 *
 * Output: tests/last-run.json plus screenshots in tests/screens/.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PAGE_PORT = 0; // 0 = let the OS pick a free port
const PORT = 9333;
let PAGE_URL = '';
const SCREENS = path.join(__dirname, 'screens');
const PROFILE = path.join(__dirname, '.chrome-profile');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

const filterArg = process.argv.find((a) => a.startsWith('--filter='));
const FILTER = filterArg ? filterArg.slice('--filter='.length) : '';

function findChrome() {
  for (const p of CHROME_CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('Chrome/Edge not found');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.setTimeout(1000, () => req.destroy(new Error('timeout')));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
        else p.resolve(msg.result);
      } else if (msg.method) {
        const hs = this.events.get(msg.method) || [];
        hs.forEach((h) => h(msg.params));
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(method, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting ${method}`)), timeoutMs);
      const h = (params) => {
        clearTimeout(t);
        this.events.set(method, (this.events.get(method) || []).filter((x) => x !== h));
        resolve(params);
      };
      this.events.set(method, [...(this.events.get(method) || []), h]);
    });
  }

  async eval(expression, timeoutMs = 5000) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('JS exception: ' + (d.exception?.description || d.text));
    }
    return res.result.value;
  }

  async waitFor(expression, timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try { if (await this.eval(expression)) return true; } catch { /* retry */ }
      await sleep(50);
    }
    throw new Error('waitFor timeout: ' + expression);
  }
}

const tests = [];
function test(name, fn, opts = {}) {
  tests.push({ name, fn, ...opts });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const norm = (v) => (typeof v === 'string' ? v.replace(/[\u00A0\u202F]/g, ' ') : v);
function assertEq(actual, expected, msg) {
  if (norm(actual) !== norm(expected)) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function assertNear(actual, expected, tol, msg) {
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`${msg}: expected ${expected} ±${tol}, got ${actual}`);
}
function assertMatch(actual, re, msg) {
  if (!re.test(norm(actual))) throw new Error(`${msg}: "${actual}" does not match ${re}`);
}

/* ---------- helpers in page ---------- */
async function setInput(cdp, id, value, { change = false } = {}) {
  return cdp.eval(`(() => {
    const n = document.getElementById(${JSON.stringify(id)});
    n.focus();
    n.value = ${JSON.stringify(String(value))};
    n.dispatchEvent(new Event('input', { bubbles: true }));
    ${change ? "n.dispatchEvent(new Event('change', { bubbles: true })); n.blur();" : ''}
    return { field: n.value, slider: document.getElementById('p-' + ${JSON.stringify(id.replace(/^[np]-/, ''))}).value };
  })()`);
}

async function setSlider(cdp, param, value) {
  return cdp.eval(`(() => {
    const r = document.getElementById('p-${param}');
    r.value = ${JSON.stringify(String(value))};
    r.dispatchEvent(new Event('input', { bubbles: true }));
    return { slider: r.value, field: document.getElementById('n-${param}').value };
  })()`);
}

async function text(cdp, id) {
  return cdp.eval(`document.getElementById(${JSON.stringify(id)}).textContent`);
}

async function click(cdp, selector) {
  return cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('not found: ' + ${JSON.stringify(selector)}); el.click(); return true; })()`);
}

async function resetPage(cdp) {
  // Leave the page first (beforeunload still manages to save the state),
  // then clear localStorage through CDP and navigate back.
  const blank = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await blank.catch(() => {});
  await sleep(120);
  const origin = new URL(PAGE_URL).origin;
  await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' });
  const nav = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: PAGE_URL });
  await nav.catch(() => {});
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  await sleep(80);
}

async function screenshot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.mkdirSync(SCREENS, { recursive: true });
  fs.writeFileSync(path.join(SCREENS, name), Buffer.from(data, 'base64'));
}

/** Set clipboard stub text into window.__copied via button click */
async function copyRecipe(cdp) {
  await cdp.eval(`window.__copied = null; document.getElementById('copy-btn').click();`);
  await sleep(120);
  return cdp.eval('window.__copied');
}

/* ============================================================
   TESTS
   ============================================================ */

test('Load: title and initial values', async (cdp) => {
  assertEq(await cdp.eval('document.title'), 'Pizza Dough Calculator', 'title');
  assertEq(await text(cdp, 'r-total'), '250 g', 'default dough weight');
  assertEq(await text(cdp, 'r-ball'), '250 g', 'default ball weight');
  // 250*100/(100+62+2.8) = 151.7 -> 152
  assertEq(await text(cdp, 'r-flour'), '152 g', 'default flour');
  assertEq(await text(cdp, 'r-water'), '94 g', 'default water');
  assertEq(await text(cdp, 'r-salt'), '4.2 g', 'default salt');
  assertEq(await cdp.eval('document.getElementById("p-balls").max'), '50', 'max balls');
});

test('Arithmetic: 6 balls of 250 g add up to the dough weight', async (cdp) => {
  await setSlider(cdp, 'balls', 6);
  assertEq(await text(cdp, 'r-total'), '1,500 g', 'dough');
  // flour = 1500*100/164.8 = 910.19 -> 910; water = 564.3 -> 564; salt 25.49 -> 25.5
  assertEq(await text(cdp, 'r-flour'), '910 g', 'flour');
  assertEq(await text(cdp, 'r-water'), '564 g', 'water');
  assertEq(await text(cdp, 'r-salt'), '25.5 g', 'salt');
  const vals = await cdp.eval(`(() => {
    const g = (id) => parseFloat(document.getElementById(id).textContent.replace(/[\\s,]/g, ''));
    return { flour: g('r-flour'), water: g('r-water'), salt: g('r-salt'), oil: g('r-oil'), sugar: g('r-sugar') };
  })()`);
  const sum = vals.flour + vals.water + vals.salt + vals.oil + vals.sugar;
  assertNear(sum, 1500, 2, 'sum of the rounded ingredients ≈ dough weight');
});

test('Sync: slider updates the number field', async (cdp) => {
  await setSlider(cdp, 'water', 70);
  assertEq(await cdp.eval('document.getElementById("n-water").value'), '70', 'water field');
  assertEq(await text(cdp, 'r-sub'), 'Makes 1 × 250 g · total 172.8% of flour', 'subtitle');
});

test('Sync: number field updates the slider and the result', async (cdp) => {
  await setInput(cdp, 'n-balls', 7, { change: true });
  assertEq(await cdp.eval('document.getElementById("p-balls").value'), '7', 'balls slider');
  assertEq(await text(cdp, 'r-total'), '1,750 g', 'dough weight');
});

test('Validation: an out-of-range number is highlighted and normalized', async (cdp) => {
  await setInput(cdp, 'n-balls', 999);
  const state = await cdp.eval(`(() => {
    const n = document.getElementById('n-balls');
    return { field: n.value, invalid: n.classList.contains('invalid'), aria: n.getAttribute('aria-invalid') };
  })()`);
  assertEq(state.field, '999', 'the field keeps 999 until blur');
  assertEq(state.invalid, true, 'the field is highlighted as invalid');
  assertEq(state.aria, 'true', 'aria-invalid is set');
  assertEq(await text(cdp, 'r-total'), '12,500 g', 'the calculation is capped at 50 balls');
  await cdp.eval(`document.getElementById('n-balls').dispatchEvent(new Event('change', {bubbles:true}));`);
  const after = await cdp.eval(`(() => {
    const n = document.getElementById('n-balls');
    return { field: n.value, invalid: n.classList.contains('invalid') };
  })()`);
  assertEq(after.field, '50', 'after change the value is 50');
  assertEq(after.invalid, false, 'the error highlight is cleared');
});

test('Validation: an empty field keeps the recipe intact and recovers', async (cdp) => {
  await setInput(cdp, 'n-balls', '');
  const empty = await cdp.eval(`(() => {
    const n = document.getElementById('n-balls');
    return { field: n.value, invalid: n.classList.contains('invalid') };
  })()`);
  assertEq(empty.field, '', 'the field is empty');
  assertEq(empty.invalid, true, 'the empty field is highlighted');
  assertEq(await text(cdp, 'r-total'), '250 g', 'the recipe keeps the previous value (1 ball)');
  await cdp.eval(`document.getElementById('n-balls').dispatchEvent(new Event('change', {bubbles:true}));`);
  assertEq(await cdp.eval('document.getElementById("n-balls").value'), '1', 'after blur the value is 1 again');
});

test('A fractional ball count is rounded consistently', async (cdp) => {
  await setInput(cdp, 'n-balls', 2.5);
  assertEq(await text(cdp, 'r-total'), '750 g', '3 balls × 250 g');
  assertMatch(await text(cdp, 'r-sub'), /Makes 3 ×/, 'the subtitle matches the calculation');
  await cdp.eval(`document.getElementById('n-balls').dispatchEvent(new Event('change', {bubbles:true}));`);
  assertEq(await cdp.eval('document.getElementById("n-balls").value'), '3', 'after blur the value is the integer 3');
});

test('Presets: New York applies its own parameters', async (cdp) => {
  await click(cdp, '[data-preset="ny"]');
  const v = await cdp.eval(`(() => ({
    water: document.getElementById('n-water').value,
    salt: document.getElementById('n-salt').value,
    oil: document.getElementById('n-oil').value,
    sugar: document.getElementById('n-sugar').value,
    roomTime: document.getElementById('n-roomTime').value,
    coldTime: document.getElementById('n-coldTime').value,
    on: document.querySelector('[data-preset="ny"]').classList.contains('on')
  }))()`);
  assertEq(v.water, '63', 'NY hydration');
  assertEq(v.salt, '2.5', 'NY salt');
  assertEq(v.oil, '2.5', 'NY oil');
  assertEq(v.sugar, '1.5', 'NY sugar');
  assertEq(v.roomTime, '3', 'NY room time');
  assertEq(v.coldTime, '24', 'NY cold time');
  assert(v.on, 'the preset button is highlighted');
});

test('Manual edits clear the preset highlight', async (cdp) => {
  await click(cdp, '[data-preset="ny"]');
  await setSlider(cdp, 'water', 80);
  const on = await cdp.eval(`document.querySelector('[data-preset="ny"]').classList.contains('on')`);
  assertEq(on, false, 'after a manual hydration change the preset must not count as active');
});

test('Yeast: switching the type and the equivalents', async (cdp) => {
  const idy = await text(cdp, 'r-yeast');
  const idyVal = parseFloat(idy.replace(',', '.'));
  await click(cdp, '[data-yeast="fresh"]');
  assertEq(await text(cdp, 'r-yeast-label'), 'Yeast (fresh)', 'fresh yeast label');
  const freshVal = parseFloat((await text(cdp, 'r-yeast')).replace(',', '.'));
  assertNear(freshVal, idyVal * 3, 0.02, 'fresh = IDY × 3');
  const note = await text(cdp, 'r-yeast-note');
  assertMatch(note, /instant/, 'the equivalents list IDY');
  assert(!/fresh/.test(note), 'the equivalents do not repeat the current type (fresh)');
});

test('Timeline: steps and total duration', async (cdp) => {
  const tl = await cdp.eval(`Array.from(document.querySelectorAll('#timeline li')).map(li => li.innerText)`);
  assertEq(tl.length, 4, '4 steps: mix, room, cold, shaping');
  assertMatch(tl[0], /Mix/, 'the first step is mixing');
  assertMatch(tl[1], /4 h/, 'room time');
  assertMatch(tl[2], /24 h/, 'cold time');
  assertEq(await text(cdp, 'r-done'), 'The dough should be ready to bake about 29.5 h after mixing.', 'total time');
});

test('Timeline: the first step is labelled "start"', async (cdp) => {
  const first = await cdp.eval(`document.querySelector('#timeline li .t-time').textContent`);
  assertEq(first, 'start', 'the first step must say "start" rather than "by 0.0 h"');
});

test('Copy: a tiny yeast amount never becomes "0.0 g"', async (cdp) => {
  await setInput(cdp, 'n-balls', 1, { change: true });
  await setInput(cdp, 'n-ballWeight', 100, { change: true });
  await setSlider(cdp, 'coldTime', 96);
  await setSlider(cdp, 'coldTemp', 2);
  const shown = await text(cdp, 'r-yeast');
  assert(!/^0\.0 g$/.test(norm(shown)), `the UI shows ${shown} instead of "0.0 g"`);
  const copied = await copyRecipe(cdp);
  assert(copied !== null, 'recipe text was captured');
  const yeastLine = copied.split('\n').find((l) => l.includes('Yeast'));
  assert(yeastLine, 'the yeast line is present');
  assert(!/— 0\.0 g/.test(norm(yeastLine)), `the copied recipe must not contain "0.0 g": ${yeastLine}`);
});

test('Copy: zero oil and sugar are omitted', async (cdp) => {
  const copied = await copyRecipe(cdp);
  assert(copied, 'recipe text was captured');
  assert(!/Olive oil — 0\.0 g/.test(copied), 'oil at 0% must not appear in the recipe');
  assert(!/Sugar \/ honey — 0\.0 g/.test(copied), 'sugar at 0% must not appear in the recipe');
});

test('Copy: the recipe contains all core data', async (cdp) => {
  await click(cdp, '[data-preset="neapolitan"]');
  const copied = await copyRecipe(cdp);
  assert(copied, 'recipe text was captured');
  assertMatch(copied, /Flour — 152 g/, 'flour in the recipe');
  assertMatch(copied, /Water — 94 g/, 'water in the recipe');
  assertMatch(copied, /Total dough weight: 250 g/, 'dough weight in the recipe');
  assertMatch(copied, /Room: 4 h at 22 °C/, 'fermentation in the recipe');
  assertMatch(copied, /Yeast \(instant dry \(IDY\)\) — 0.18 g/, 'yeast in the recipe');
  assertMatch(copied, /Ready to bake in about 29.5 h/, 'ready time in the recipe');
});

test('Switching the yeast type does not duplicate equivalents', async (cdp) => {
  // control: after switching the yeast type the IDY amount is not repeated in the equivalents
  await click(cdp, '[data-yeast="active"]');
  const note = await text(cdp, 'r-yeast-note');
  assertMatch(note, /fresh/, 'the fresh equivalent is present');
  assertMatch(note, /instant/, 'the instant equivalent is present');
  assert(!/active/.test(note.replace(/^Equivalent: /, '')), 'the current type is not repeated');
});

test('Bounds: minimum hydration and maximum salt', async (cdp) => {
  await setSlider(cdp, 'water', 50);
  await setSlider(cdp, 'salt', 3.5);
  assertEq(await cdp.eval('document.getElementById("n-water").value'), '50', 'minimum hydration');
  assertEq(await cdp.eval('document.getElementById("n-salt").value'), '3.5', 'maximum salt');
  // flour = 250*100/(100+50+3.5) = 162.87; salt = 5.70
  assertEq(await text(cdp, 'r-salt'), '5.7 g', 'salt at 3.5%');
});

test('No fermentation: timeline and warning', async (cdp) => {
  await setSlider(cdp, 'roomTime', 0);
  await setSlider(cdp, 'coldTime', 0);
  const tl = await cdp.eval(`Array.from(document.querySelectorAll('#timeline li')).map(li => li.innerText)`);
  assertEq(tl.length, 2, 'only mixing and shaping');
  assertEq(await text(cdp, 'r-done'), 'The dough should be ready to bake about 1.5 h after mixing.', '1.5 h');
  const warn = await text(cdp, 'r-warn');
  assertMatch(warn, /No fermentation time set/i, 'a missing-fermentation warning is shown');
  assertEq(await cdp.eval('document.getElementById("r-warn").hidden'), false, 'the warning is visible');
});

test('Dark theme: the background changes', async (cdp) => {
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await sleep(100);
  const bg = await cdp.eval('getComputedStyle(document.body).backgroundColor');
  assertEq(bg, 'rgb(32, 32, 32)', 'dark background');
  await screenshot(cdp, 'dark.png');
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
});

test('Responsive: 800 px collapses to a single column', async (cdp) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(100);
  const cols = await cdp.eval(`getComputedStyle(document.querySelector('.layout')).gridTemplateColumns`);
  assert(!cols.includes(' '), 'there should be a single column: ' + cols);
  await screenshot(cdp, 'narrow-800.png');
  const scrollW = await cdp.eval('document.documentElement.scrollWidth');
  assertNear(scrollW, 800, 1, 'no horizontal scroll');
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('Accessibility: sliders have accessible names', async (cdp) => {
  const names = await cdp.eval(`Array.from(document.querySelectorAll('input[type=range]')).map(r => {
    const lab = r.id ? document.querySelector('label[for="' + r.id.replace('p-','n-') + '"]') : null;
    return { id: r.id, aria: r.getAttribute('aria-label'), labelledby: r.getAttribute('aria-labelledby'), labelText: lab ? lab.textContent.trim().slice(0,40) : null };
  })`);
  const unnamed = names.filter((n) => !n.aria && !n.labelledby);
  assertEq(unnamed.length, 0, 'all sliders have aria-label/aria-labelledby: ' + JSON.stringify(unnamed));
});

test('Accessibility: yeast and preset buttons expose aria-pressed', async (cdp) => {
  const bad = await cdp.eval(`Array.from(document.querySelectorAll('.preset, .yeast-btn')).filter(b => !b.hasAttribute('aria-pressed')).length`);
  assertEq(bad, 0, 'toggle buttons must have aria-pressed');
});

test('The Neapolitan preset is highlighted on start', async (cdp) => {
  const state = await cdp.eval(`(() => {
    const b = document.querySelector('[data-preset="neapolitan"]');
    return { on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed') };
  })()`);
  assertEq(state.on, true, 'the on class is set');
  assertEq(state.pressed, 'true', 'aria-pressed is set');
});

async function idyPercent(cdp) {
  const t = norm(await text(cdp, 'r-tech'));
  const m = t.match(/IDY ([0-9.]+)%/);
  assert(m, 'IDY line in the technical caption: ' + t);
  return parseFloat(m[1]);
}

test('Yeast model: reference points (Q10=2, A=0.024, p=1.25)', async (cdp) => {
  const cases = [
    { room: 24, roomT: 20, cold: 0, coldT: 4, expected: 0.054, tol: 0.006, name: '24 h at 20 °C' },
    { room: 0, roomT: 22, cold: 24, coldT: 4, expected: 0.215, tol: 0.008, name: '24 h at 4 °C' },
    { room: 0, roomT: 22, cold: 48, coldT: 4, expected: 0.090, tol: 0.006, name: '48 h at 4 °C' },
    { room: 0, roomT: 22, cold: 96, coldT: 10, expected: 0.023, tol: 0.003, name: '96 h at 10 °C' },
    { room: 3, roomT: 24, cold: 0, coldT: 4, expected: 0.512, tol: 0.02, name: '3 h at 24 °C' },
    { room: 4, roomT: 22, cold: 24, coldT: 4, expected: 0.121, tol: 0.006, name: '4 h + 24 h cold' },
  ];
  for (const c of cases) {
    await setSlider(cdp, 'roomTime', c.room);
    await setSlider(cdp, 'roomTemp', c.roomT);
    await setSlider(cdp, 'coldTime', c.cold);
    await setSlider(cdp, 'coldTemp', c.coldT);
    const pct = await idyPercent(cdp);
    assertNear(pct, c.expected, c.tol, c.name);
  }
});

test('Short fermentation: warning and the 1 h minimum', async (cdp) => {
  await setSlider(cdp, 'roomTime', 0.5);
  await setSlider(cdp, 'coldTime', 0);
  const warn = norm(await text(cdp, 'r-warn'));
  assertMatch(warn, /Very short fermentation/i, 'short fermentation warning');
  const pct = await idyPercent(cdp);
  assertNear(pct, 2.4, 0.05, 'IDY is capped at 2.4% (E_min = 1 h)');
});

test('22.5 °C is displayed without rounding to 23', async (cdp) => {
  await setSlider(cdp, 'roomTemp', 22.5);
  const tl = await cdp.eval(`Array.from(document.querySelectorAll('#timeline li')).map(li => li.innerText)`);
  assertMatch(tl[1], /22.5 °C/, 'the timeline shows 22.5 °C');
  const copied = await copyRecipe(cdp);
  assertMatch(copied, /at 22.5 °C/, 'the recipe shows 22.5 °C');
});

test('Timeline: step times are completion moments', async (cdp) => {
  const times = await cdp.eval(`Array.from(document.querySelectorAll('#timeline li .t-time')).map(e => e.textContent)`);
  assertEq(times[0], 'start', 'mixing is the start');
  assertEq(times[1], 'by 4 h', 'room fermentation ends at 4 h');
  assertEq(times[2], 'by 28 h', 'cold fermentation ends at 28 h');
  assertEq(times[3], 'by 29.5 h', 'proofing ends at 29.5 h');
});

test('Accessibility: sliders expose aria-valuetext with units', async (cdp) => {
  const vals = await cdp.eval(`(() => ({
    water: document.getElementById('p-water').getAttribute('aria-valuetext'),
    balls: document.getElementById('p-balls').getAttribute('aria-valuetext')
  }))()`);
  assertEq(vals.water, '62 %', 'water');
  assertEq(vals.balls, '1 pcs', 'balls');
});

test('The tooltip does not cause horizontal scrolling', async (cdp) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.eval(`document.querySelector('#n-water').closest('.param').querySelector('.tt').focus()`);
  await sleep(250);
  const state = await cdp.eval(`(() => {
    const box = document.querySelector('#n-water').closest('.param').querySelector('.ttbox');
    return { opacity: getComputedStyle(box).opacity, scrollW: document.documentElement.scrollWidth, innerW: innerWidth };
  })()`);
  assertEq(state.opacity, '1', 'the tooltip is visible on focus');
  assert(state.scrollW <= state.innerW, `horizontal scroll: ${state.scrollW} > ${state.innerW}`);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
});

test('Extreme values: no NaN or Infinity', async (cdp) => {
  await setSlider(cdp, 'balls', 50);
  await setSlider(cdp, 'ballWeight', 500);
  await setSlider(cdp, 'water', 85);
  await setSlider(cdp, 'salt', 3.5);
  await setSlider(cdp, 'oil', 6);
  await setSlider(cdp, 'sugar', 4);
  await setSlider(cdp, 'roomTime', 24);
  await setSlider(cdp, 'roomTemp', 32);
  await setSlider(cdp, 'coldTime', 96);
  await setSlider(cdp, 'coldTemp', 10);
  const texts = await cdp.eval(`Array.from(document.querySelectorAll('.r-val, .s-val, #r-tech, #r-warn, #r-done')).map(e => e.textContent)`);
  const bad = texts.filter((t) => /NaN|Infinity|undefined/.test(t));
  assertEq(bad.length, 0, 'no NaN/Infinity: ' + JSON.stringify(bad));
  assertEq(await text(cdp, 'r-total'), '25,000 g', '50 × 500 g');
  const copied = await copyRecipe(cdp);
  assert(!/NaN|Infinity|undefined/.test(copied), 'the recipe contains no NaN');
});

test('Ingredient sums match the dough weight for every preset', async (cdp) => {
  for (const preset of ['neapolitan', 'ny', 'roman', 'quick']) {
    await click(cdp, `[data-preset="${preset}"]`);
    const vals = await cdp.eval(`(() => {
      const num = (id) => parseFloat(document.getElementById(id).textContent.replace(/[\\s,]/g, ''));
      return { total: num('r-total'), flour: num('r-flour'), water: num('r-water'), salt: num('r-salt'), oil: num('r-oil'), sugar: num('r-sugar') };
    })()`);
    const sum = vals.flour + vals.water + vals.salt + vals.oil + vals.sugar;
    assertNear(sum, vals.total, 2.5, `sum for preset ${preset}`);
  }
});

test('Copy: NY oil and sugar are present', async (cdp) => {
  await click(cdp, '[data-preset="ny"]');
  const copied = await copyRecipe(cdp);
  assertMatch(copied, /Olive oil — 3.7 g/, 'NY oil');
  assertMatch(copied, /Sugar \/ honey — 2.2 g/, 'NY sugar');
});

test('Copy: the no-fermentation warning is included', async (cdp) => {
  await setSlider(cdp, 'roomTime', 0);
  await setSlider(cdp, 'coldTime', 0);
  const copied = await copyRecipe(cdp);
  assertMatch(copied, /⚠.*No fermentation time set/s, 'the warning is in the recipe');
});

test('Copy: confirmation toast', async (cdp) => {
  await copyRecipe(cdp);
  const toast = await cdp.eval(`(() => {
    const t = document.getElementById('toast');
    return { text: t.textContent, show: t.classList.contains('show'), role: t.getAttribute('role') };
  })()`);
  assertEq(toast.text, 'Recipe copied', 'toast text');
  assertEq(toast.show, true, 'the toast is shown');
  assertEq(toast.role, 'status', 'live-region role');
});

/* ---------- real keyboard input ---------- */
async function typeText(cdp, selector, value) {
  await cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select(); })()`);
  await cdp.send('Input.insertText', { text: value });
  await sleep(60);
  return cdp.eval(`document.querySelector(${JSON.stringify(selector)}).value`);
}

test('Comma decimal input in the number field', async (cdp) => {
  await setSlider(cdp, 'balls', 6);
  const val = await typeText(cdp, '#n-water', '62,5');
  assertEq(val, '62.5', 'the field must contain 62.5');
  assertEq(await text(cdp, 'r-sub'), 'Makes 6 × 250 g · total 165.3% of flour', 'the calculation uses 62.5%');
  assertEq(await text(cdp, 'r-water'), '567 g', 'water recalculated');
});

test('Settings survive a page reload', async (cdp) => {
  await setSlider(cdp, 'balls', 6);
  await setSlider(cdp, 'water', 65);
  await click(cdp, '[data-yeast="fresh"]');
  await sleep(350); // save debounce
  await cdp.send('Page.reload', { ignoreCache: true });
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  const saved = await cdp.eval(`(() => ({
    balls: document.getElementById('n-balls').value,
    water: document.getElementById('n-water').value,
    yeastFresh: document.querySelector('[data-yeast="fresh"]').classList.contains('on'),
    total: document.getElementById('r-total').textContent
  }))()`);
  assertEq(saved.balls, '6', 'balls restored');
  assertEq(saved.water, '65', 'hydration restored');
  assertEq(saved.yeastFresh, true, 'yeast type restored');
  assertEq(saved.total, '1,500 g', 'calculation restored');
});

test('Reset to defaults', async (cdp) => {
  await setSlider(cdp, 'balls', 6);
  await click(cdp, '[data-yeast="active"]');
  await click(cdp, '#reset-btn');
  const state = await cdp.eval(`(() => ({
    balls: document.getElementById('n-balls').value,
    water: document.getElementById('n-water').value,
    preset: document.querySelector('[data-preset].on')?.getAttribute('data-preset'),
    idy: document.querySelector('[data-yeast="idy"]').classList.contains('on')
  }))()`);
  assertEq(state.balls, '1', 'balls reset');
  assertEq(state.water, '62', 'hydration reset');
  assertEq(state.preset, 'neapolitan', 'the Neapolitan preset is active');
  assertEq(state.idy, true, 'yeast type reset to IDY');
});

/* ---------- interface languages ---------- */
test('Language switch: Russian UI', async (cdp) => {
  await click(cdp, '[data-lang="ru"]');
  await click(cdp, '#reset-btn');
  const ui = await cdp.eval(`(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    h1: document.querySelector('.app-header h1').textContent,
    reset: document.getElementById('reset-btn').textContent.trim(),
    balls: document.querySelector('label[for="n-balls"]').textContent.trim(),
    preset: document.querySelector('[data-preset="neapolitan"] .p-name').textContent.trim(),
    unit: document.querySelector('#n-balls').parentNode.querySelector('.unit').textContent,
    active: document.querySelectorAll('.lang-btn.on').length,
    ruPressed: document.querySelector('[data-lang="ru"]').getAttribute('aria-pressed'),
    total: document.getElementById('r-total').textContent,
    sub: document.getElementById('r-sub').textContent,
    tech: document.getElementById('r-tech').textContent,
    step: document.querySelector('#timeline li .t-label').textContent
  }))()`);
  assertEq(ui.lang, 'ru', 'html lang attribute');
  assertEq(ui.h1, 'Калькулятор теста для пиццы', 'header title');
  assertEq(ui.title, 'Калькулятор теста для пиццы', 'document title');
  assertEq(ui.reset, 'Сбросить', 'reset button');
  assertEq(ui.balls, 'Количество шариков теста', 'balls label');
  assertEq(ui.preset, 'Неаполитанская', 'preset name');
  assertEq(ui.unit, 'шт', 'unit label');
  assertEq(ui.active, 1, 'exactly one language button is active');
  assertEq(ui.ruPressed, 'true', 'RU button is pressed');
  assertEq(ui.total, '250 г', 'weight unit in Russian');
  assertEq(ui.sub, 'Выход: 1 × 250 г · всего 164,8% от муки', 'summary line');
  assertMatch(ui.tech, /^IDY [\d,]+% от муки · эквивалент ферментации/, 'technology line');
  assertEq(ui.step, 'Замесить тесто — все ингредиенты вместе', 'timeline step');

  const copied = await copyRecipe(cdp);
  assertMatch(copied, /🍕 Пицца — рецепт теста/, 'recipe header in Russian');
  assertMatch(copied, /• Мука — \d+ г/, 'ingredient line with Russian units');
});
test('Language switch: Russian number formatting', async (cdp) => {
  await click(cdp, '[data-lang="ru"]');
  await click(cdp, '#reset-btn');
  await setSlider(cdp, 'balls', 2);
  assertEq(await text(cdp, 'r-total'), '500 г', 'thousands and units');
  const typed = await typeText(cdp, '#n-water', '62,5');
  assertEq(typed, '62.5', 'the comma is accepted by the number field');
  assertEq(await text(cdp, 'r-sub'), 'Выход: 2 × 250 г · всего 165,3% от муки', 'comma decimal in the summary');
  assertEq(await text(cdp, 'r-water'), '189 г', 'water recalculated in Russian');
});

test('Language choice persists and can be switched back', async (cdp) => {
  // No ?lang= in the URL here: the stored choice must win on reload.
  const nav = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: PAGE_URL.replace('?lang=en', '') });
  await nav.catch(() => {});
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  await click(cdp, '[data-lang="ru"]');
  await sleep(350);
  await cdp.send('Page.reload', { ignoreCache: true });
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  assertEq(await cdp.eval(`document.documentElement.lang`), 'ru', 'language restored after reload');
  assertEq(await text(cdp, 'r-total'), '250 г', 'Russian format restored');
  await click(cdp, '[data-lang="en"]');
  assertEq(await cdp.eval(`document.documentElement.lang`), 'en', 'switched back to English');
  assertEq(await cdp.eval(`document.querySelector('.app-header h1').textContent`), 'Pizza Dough Calculator', 'English title restored');
  assertEq(await text(cdp, 'r-total'), '250 g', 'English number format restored');
});

test('?lang=ru forces Russian', async (cdp) => {
  const nav = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: PAGE_URL.replace('lang=en', 'lang=ru') });
  await nav.catch(() => {});
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  assertEq(await cdp.eval(`document.documentElement.lang`), 'ru', 'URL language wins');
  assertMatch(await text(cdp, 'r-sub'), /^Выход: 1 × 250 г/, 'Russian summary from the URL parameter');
});

/* ============================================================ */

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(SCREENS, { recursive: true });

  // Serve the app over HTTP so that localStorage and the clipboard behave the
  // same way as in WebView2 (https://pizza.local) instead of on file://.
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/' || url.pathname === '/index.html') {
      try {
        const html = fs.readFileSync(path.join(ROOT, 'app', 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
      } catch (e) {
        res.writeHead(500); res.end(String(e));
      }
    } else {
      res.writeHead(204); res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PAGE_PORT, '127.0.0.1', resolve);
  });
  PAGE_URL = `http://127.0.0.1:${server.address().port}/index.html?lang=en`;

  const chrome = spawn(findChrome(), [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--window-size=1280,900',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  const cleanup = () => { try { chrome.kill(); } catch { /* noop */ } };
  process.on('exit', cleanup);

  let targets = null;
  for (let i = 0; i < 100; i++) {
    try {
      targets = await httpJson(`http://127.0.0.1:${PORT}/json/list`);
      if (targets && targets.some((t) => t.type === 'page')) break;
    } catch { /* not ready */ }
    await sleep(100);
  }
  if (!targets) throw new Error('the CDP endpoint did not come up');
  const target = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new CDP(ws);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  try { await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }); } catch { /* older builds */ }
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }
    });`,
  });

  const nav = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: PAGE_URL });
  await nav.catch(() => {});
  await cdp.waitFor(`document.readyState === 'complete' && !!document.getElementById('r-flour')`);
  await sleep(150);

  const results = [];
  for (const t of tests) {
    if (FILTER && !t.name.toLowerCase().includes(FILTER.toLowerCase())) continue;
    let status = 'passed';
    let error = null;
    const started = Date.now();
    try {
      await resetPage(cdp);
      await t.fn(cdp);
    } catch (e) {
      status = 'failed';
      error = e.message;
    }
    results.push({ name: t.name, status, error, ms: Date.now() - started });
    const icon = status === 'passed' ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${t.name}${error ? '\n       → ' + error : ''}`);
  }

  // final screenshot of the main screen
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await resetPage(cdp);
  await screenshot(cdp, 'main-light.png');

  const failed = results.filter((r) => r.status === 'failed');
  const report = {
    app: 'pizza calculator',
    page: PAGE_URL,
    date: new Date().toISOString(),
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    results,
  };
  fs.writeFileSync(path.join(__dirname, 'last-run.json'), JSON.stringify(report, null, 2));
  console.log(`\nTotal: ${report.passed}/${report.total} passed, ${report.failed} failed`);
  if (failed.length) {
    console.log('\nFailures:');
    failed.forEach((f) => console.log(` - ${f.name}\n   ${f.error}`));
  }
  ws.close();
  cleanup();
  server.close();
  await sleep(300);
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch { /* the profile may still be locked */ }
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('Fatal test harness error:', e);
  process.exit(2);
});

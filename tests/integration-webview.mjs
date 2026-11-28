/**
 * Integration smoke test against the real application inside WebView2.
 * The application must be running with:
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334
 *   PIZZA_DATA_DIR=<workdir>\tests\appdata
 *
 * The script only reads and clicks page elements and takes a screenshot.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, 'webview2-smoke.json');
const SHOT = path.join(__dirname, 'screens', 'webview2.png');
const PORT = 9334;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => (typeof s === 'string' ? s.replace(/[\u00A0\u202F]/g, ' ') : s);

function httpJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(2000, () => req.destroy(new Error('timeout')));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result.value;
  }
}

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: !!ok, detail: detail === undefined ? null : detail });
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${ok ? '' : ' - ' + detail}`);
}

async function main() {
  const targets = await httpJson(`http://127.0.0.1:${PORT}/json/list`);
  const target = targets.find((t) => t.type === 'page');
  if (!target) throw new Error('The WebView2 page was not found');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await sleep(300);

  // Start from a clean state (this profile belongs to the test, not to a user).
  // The interface language follows navigator.languages, i.e. the Windows display
  // language, so pin it to English to keep the assertions below deterministic.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: "Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });" +
            "Object.defineProperty(navigator, 'language', { get: () => 'en-US' });"
  });
  await cdp.eval('localStorage.clear()');
  await cdp.send('Page.reload', { ignoreCache: true });
  await sleep(1500);

  const info = await cdp.eval(`(() => ({
    url: location.href,
    title: document.title,
    ready: document.readyState,
    webview: !!(window.chrome && window.chrome.webview),
    csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '',
    flour: document.getElementById('r-flour').textContent,
    yeast: document.getElementById('r-yeast').textContent,
    preset: document.querySelector('[data-preset].on')?.getAttribute('data-preset') || null,
    viewport: [innerWidth, innerHeight],
    scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight]
  }))()`);
  check('The page is loaded in WebView2', info.ready === 'complete' && info.url === 'https://pizza.local/index.html', JSON.stringify(info));
  check('Virtual host pizza.local', info.url.startsWith('https://pizza.local/'), info.url);
  check('The window.chrome.webview bridge is available', info.webview, info.webview);
  check('The CSP meta tag is present', info.csp.includes("default-src 'none'"), info.csp);
  check('The initial recipe is calculated', info.flour === '152 g', info.flour);
  check('The default preset is Neapolitan', info.preset === 'neapolitan', info.preset);

  // Reaction to a slider change
  await cdp.eval(`(() => {
    const r = document.getElementById('p-balls');
    r.value = 6;
    r.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const after = await cdp.eval(`(() => ({
    total: document.getElementById('r-total').textContent,
    flour: document.getElementById('r-flour').textContent,
    yeastPct: (document.getElementById('r-tech').textContent.match(/IDY ([0-9.]+)%/) || [])[1],
    preset: document.querySelector('[data-preset].on')?.getAttribute('data-preset') || null
  }))()`);
  check('Recalculation works in WebView2', norm(after.total) === '1,500 g' && norm(after.flour) === '910 g', JSON.stringify(after));
  check('The preset stays active when the ball count changes', after.preset === 'neapolitan', after.preset);
  check('IDY is displayed', /^0\.12\d?$/.test(after.yeastPct), after.yeastPct);

  // Switching the preset
  await cdp.eval(`document.querySelector('[data-preset="roman"]').click()`);
  const roman = await cdp.eval(`(() => ({
    water: document.getElementById('n-water').value,
    cold: document.getElementById('n-coldTime').value,
    done: document.getElementById('r-done').textContent,
    preset: document.querySelector('[data-preset].on')?.getAttribute('data-preset') || null
  }))()`);
  check('The Roman preset is applied', roman.water === '78' && roman.cold === '48', JSON.stringify(roman));
  check('The timeline is recalculated', roman.done.includes('53.5'), roman.done);

  // Copying inside the real WebView2
  await cdp.eval(`document.getElementById('copy-btn').click()`);
  await sleep(350);
  const toast = await cdp.eval(`(() => {
    const t = document.getElementById('toast');
    return { text: t.textContent, show: t.classList.contains('show') };
  })()`);
  check('Copying shows a confirmation', toast.text === 'Recipe copied' && toast.show, JSON.stringify(toast));

  // Screenshot of the real WebView2
  fs.mkdirSync(path.dirname(SHOT), { recursive: true });
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
  check('The WebView2 screenshot is saved', fs.existsSync(SHOT), path.relative(path.join(__dirname, '..'), SHOT));

  // External navigation must be blocked
  let navBlocked = false;
  try {
    const res = await cdp.send('Page.navigate', { url: 'https://example.com/' });
    navBlocked = !!res.errorText;
  } catch (e) {
    navBlocked = true;
  }
  await sleep(600);
  const urlAfter = await cdp.eval('location.href');
  check('External navigation is blocked', urlAfter === 'https://pizza.local/index.html', JSON.stringify({ navBlocked, urlAfter }));
  if (urlAfter !== 'https://pizza.local/index.html') {
    await cdp.send('Page.navigate', { url: 'https://pizza.local/index.html' });
    await sleep(800);
  }

  // Settings persistence (real WebView2 localStorage)
  await cdp.eval(`(() => { const r = document.getElementById('p-balls'); r.value = 7; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(400);
  await cdp.send('Page.reload', { ignoreCache: true });
  await sleep(1200);
  const restored = await cdp.eval(`(() => ({
    balls: document.getElementById('n-balls').value,
    total: document.getElementById('r-total').textContent
  }))()`);
  check('Settings persist in WebView2', restored.balls === '7' && norm(restored.total) === '1,750 g', JSON.stringify(restored));

  // Back to defaults and the reset button
  await cdp.eval(`document.getElementById('reset-btn').click()`);
  await sleep(300);
  const reset = await cdp.eval(`(() => ({
    balls: document.getElementById('n-balls').value,
    preset: document.querySelector('[data-preset].on')?.getAttribute('data-preset') || null,
    toast: document.getElementById('toast').textContent
  }))()`);
  check('Reset to defaults works', reset.balls === '1' && reset.preset === 'neapolitan', JSON.stringify(reset));

  // Interface languages inside the real shell
  await cdp.eval(`document.querySelector('[data-lang="ru"]').click()`);
  await sleep(250);
  const ru = await cdp.eval(`(() => ({
    lang: document.documentElement.lang,
    title: document.querySelector('.app-header h1').textContent,
    total: document.getElementById('r-total').textContent,
    unit: document.querySelector('#n-balls').parentNode.querySelector('.unit').textContent
  }))()`);
  check('The interface switches to Russian in WebView2',
    ru.lang === 'ru' && ru.title === 'Калькулятор теста для пиццы', JSON.stringify(ru));
  check('Russian units and number format', norm(ru.total) === '250 г' && ru.unit === 'шт', JSON.stringify(ru));

  await cdp.eval(`document.querySelector('[data-lang="en"]').click()`);
  await sleep(250);
  const backEn = await cdp.eval(`document.documentElement.lang + '|' + document.getElementById('r-total').textContent`);
  check('The interface switches back to English', backEn === 'en|250 g', backEn);

  const failed = checks.filter((c) => !c.ok);
  const report = {
    date: new Date().toISOString(),
    app: target.url,
    viewport: info.viewport,
    scroll: info.scroll,
    checks,
    passed: checks.length - failed.length,
    failed: failed.length,
  };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(`\nTotal: ${report.passed}/${checks.length} checks passed`);
  ws.close();
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('Integration test error:', e);
  process.exit(2);
});

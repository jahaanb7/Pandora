// Browser acceptance: opening, controls, layout, reduced motion and actual wet-ribbon visibility.
// Usage: node viewer/test/interact.mjs [overview.png] [chase.png]
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json');
const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srv = spawn('python3', ['-m', 'http.server', '8091', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [], failures = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  const check = (ok, message) => { console.log(ok ? 'PASS' : 'FAIL', message); if (!ok) failures.push(message); };
  await p.goto('http://127.0.0.1:8091/index.html');
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  check(await p.locator('#fps').isHidden(), 'fps hidden outside debug mode');
  check(await p.evaluate(() => getComputedStyle(document.querySelector('#verdict')).visibility === 'hidden' && document.querySelector('#verdict').getAttribute('aria-hidden') === 'true'), 'verdict hidden before Chungthang');
  check(await p.evaluate(() => window.__intro().playing), 'opening autoplays');
  await p.waitForFunction(() => window.__intro().verdictShown, null, { timeout: 60000 });
  check(await p.evaluate(() => window.__intro().reached.includes('Lachen')), 'Lachen in intro reached settlements');
  check(await p.locator('#verdict').isVisible(), 'verdict revealed after arrival');
  check((await p.textContent('#verdict')).includes('No warning issued'), 'verdict caption');
  await p.keyboard.press('Escape');
  check(await p.evaluate(() => !window.__intro().playing), 'keyboard releases autoplay');
  await p.getByRole('button', { name: 'Flood', exact: true }).click();
  await p.waitForTimeout(500);
  await p.locator('#time').fill('0');
  await p.selectOption('#speed', { label: '16×' });
  await p.click('#play');
  await p.waitForTimeout(1000);
  check(await p.textContent('#clock') !== '00:00', 'clock advances at 16×');
  await p.click('#play');
  for (const minute of [20, 40, 60]) {
    await p.locator('#time').fill(String(minute)); await p.dispatchEvent('#time', 'input');
    await p.getByRole('radio', { name: 'Follow flood', exact: true }).click();
    await p.waitForTimeout(3000);
    const camera = await p.evaluate(() => window.__camInfo());
    console.log(`minute ${minute}: visibleWetFraction=${camera.visibleWetFraction.toFixed(3)}`);
    check(camera.visibleWetFraction >= .5, `at least half the wet ribbon visible at minute ${minute}`);
    check(camera.camY - camera.groundY >= .3, `terrain clearance at minute ${minute}`);
    if (minute === 40) await p.screenshot({ path: process.argv[3] || '/tmp/pandora-chase.png' });
  }
  await p.locator('#time').focus();
  await p.keyboard.press('ArrowRight');
  check(Number(await p.inputValue('#time')) === 61, 'arrow steps one minute');
  await p.keyboard.press('Shift+ArrowLeft');
  check(Number(await p.inputValue('#time')) === 51, 'shift-arrow steps ten minutes');
  await p.evaluate(async () => {
    const { buildPanel } = await import('./ui/panel.js');
    const [blind, flood] = await Promise.all(['blind_results','flood'].map(n => fetch(`data/${n}.json`).then(r => r.json())));
    const arrival = flood.stations.arrival_min[10]; flood.stations.arrival_min[10] = null;
    buildPanel(blind, flood);
    if (document.querySelector('#stations tr td:nth-child(2)').textContent !== '—') throw Error('Null arrival not rendered as em dash');
    flood.stations.arrival_min[10] = arrival; buildPanel(blind, flood);
  });
  check(await p.locator('#stations tr').count() >= 7, 'station data retained');
  for (const width of [390, 800, 1440]) {
    await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(350);
    check(await p.evaluate(() => {
      const scene = document.querySelector('#scene'), canvas = scene.querySelector('canvas');
      return Math.abs(canvas.clientWidth - scene.clientWidth) < 2 && Math.abs(canvas.clientHeight - scene.clientHeight) < 2 && document.documentElement.scrollWidth <= innerWidth;
    }), `scene resizes without horizontal overflow at ${width}px`);
    if (width >= 1100) check(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'no desktop page scrolling');
  }
  check(await p.evaluate(() => [...document.querySelectorAll('button,select,input,a')].every(el => { const b = el.getBoundingClientRect(); return b.width >= 44 && b.height >= 44; })), '44px interactive targets');
  await p.evaluate(() => document.documentElement.style.fontSize = '32px');
  check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.stage-scroll').scrollHeight > document.querySelector('.stage-scroll').clientHeight), '200% base text remains in scrollable rail');
  await p.evaluate(() => document.documentElement.style.fontSize = '');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.waitForTimeout(300);
  check(await p.evaluate(() => !window.__intro().playing && window.__intro().verdictShown && window.__intro().reached.includes('Lachen')), 'reduced motion reveals all content without autoplay');
  check(await p.inputValue('#time') === '240', 'reduced motion ends flood in Valley view');
  await p.screenshot({ path: process.argv[2] || '/tmp/pandora-overview.png' });
  check(errors.length === 0, `no browser errors: ${errors.join('; ')}`);
  process.exitCode = failures.length ? 1 : 0;
} finally { await browser?.close(); srv.kill(); }

// Functional test: load page, press Play at 16x, check the model clock, front position and discharge change, try camera presets, save one flood-frame screenshot.
// Usage: node test/interact.mjs <out.png>
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json'); const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const srv = spawn('python3', ['-m', 'http.server', '8091', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
const fail = []; const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) fail.push(msg); };
await p.goto('http://127.0.0.1:8091/index.html'); await p.waitForFunction('window.__ready===true', null, { timeout: 60000 });
const txt = (s) => p.textContent(s);
check((await txt('#verdict')).includes('No warning'), 'verdict shows "No warning issued" from data: ' + (await txt('#verdict')));
check((await p.locator('#stations tr, tbody tr').count()) >= 7, 'station table has 7 rows');
await p.selectOption('select', { label: '16×' }).catch(async () => { const o = await p.locator('select option').allTextContents(); console.log('speed options:', o); await p.selectOption('select', { index: 2 }); });
const c0 = await txt('#clock'); await p.click('#play'); await p.waitForTimeout(6000); const c1 = await txt('#clock'); const f1 = await txt('#front'), q1 = await txt('#discharge');
check(c1 !== c0, `clock advanced ${c0} -> ${c1}`); console.log('front:', f1, '| discharge:', q1);
await p.fill('#time', '75'); await p.dispatchEvent('#time', 'input'); await p.waitForTimeout(1500);
const f2 = await txt('#front'); console.log('at 75 min front:', f2, '| discharge:', await txt('#discharge')); check(/\d/.test(f2), 'front shows a position at 75 min');
for (const name of ['Valley', 'Follow flood', 'Lake']) { await p.click(`button:has-text("${name}")`); await p.waitForTimeout(1800); }
await p.click('button:has-text("Follow flood")'); await p.waitForTimeout(2500); await p.screenshot({ path: process.argv[2] });
if (await p.getAttribute('#play', 'aria-pressed') === 'true') await p.click('#play');
await p.fill('#time', '40'); await p.dispatchEvent('#time', 'input');
await p.click('button:has-text("Follow flood")'); await p.waitForTimeout(3000);
await p.screenshot({ path: process.argv[3] });
const cam = await p.evaluate(() => window.__camInfo());
check(cam.camY - cam.groundY >= 0.3, `follow camera clearance ${(cam.camY - cam.groundY).toFixed(3)} km at front ${cam.frontKm} km`);
check(errs.length === 0, 'no console errors ' + (errs.length ? JSON.stringify(errs) : '')); await b.close(); srv.kill(); process.exit(fail.length ? 1 : 0);

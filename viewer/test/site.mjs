// Headless check of both sites: errors, DOM content, scroll-driven flood, one screenshot each. Usage: node test/site.mjs <outdir>
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json'); const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const srv = spawn('python3', ['-m', 'http.server', '8089', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0;
const ok = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) bad++; };
for (const site of ['south-lhonak', 'dig-tsho']) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e)));
  await p.goto(`http://127.0.0.1:8089/index.html?site=${site}`); await p.waitForFunction('window.__ready===true', null, { timeout: 40000 }); await p.waitForTimeout(2800);
  await p.screenshot({ path: `${process.argv[2]}/${site}-hero.png` });
  ok(`${site}: title`, (await p.textContent('h1')).length > 3); ok(`${site}: villages`, await p.locator('.place').count() >= 5); ok(`${site}: compare rows`, await p.locator('.compare .row').count() >= 1);
  ok(`${site}: blind section only for hindcast`, (await p.locator('#warning').isVisible()) === (site === 'south-lhonak'));
  await p.evaluate(() => scrollTo({ top: document.querySelector('#flood').offsetTop + 1500, behavior: 'instant' })); await p.waitForTimeout(600);
  const m = await p.evaluate('window.__camInfo().minute'); ok(`${site}: scroll drives flood (minute ${m.toFixed(0)})`, m > 20);
  await p.evaluate('window.__setMinute(45)'); await p.waitForTimeout(3500); await p.screenshot({ path: `${process.argv[2]}/${site}-flood.png` });
  console.log('  visibleWetFraction', (await p.evaluate('window.__camInfo().visibleWetFraction')).toFixed(2));
  ok(`${site}: no console errors ${errs.slice(0, 2)}`, !errs.length); await p.close();
}
await b.close(); srv.kill(); process.exit(bad ? 1 : 0);

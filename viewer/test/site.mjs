// Headless check of the map tool on all sites: errors, panels, playback, selection, charts, overflow; saves screenshots. Usage: node test/site.mjs <outdir>
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json'); const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const srv = spawn('python3', ['-m', 'http.server', '8089', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0;
const ok = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) bad++; }; const out = process.argv[2];
for (const site of ['bhote-koshi', 'dig-tsho', 'south-lhonak']) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e)));
    await p.goto(`http://127.0.0.1:8089/index.html${site === 'bhote-koshi' ? '?intro=0' : `?site=${site}`}`); await p.waitForFunction('window.__ready===true', null, { timeout: 40000 }); await p.waitForTimeout(2500);
    const tag = `${site} ${w}`;
    ok(`${tag}: site order`, (await p.locator('#switch a.chip').allTextContents()).join('|') === '1Bhote Koshi 2026|2Dig Tsho 1985|3South Lhonak 2023');
    ok(`${tag}: selected site`, await p.locator('#switch [aria-current="true"]').getAttribute('href') === `?site=${site}`);
    ok(`${tag}: no sideways scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    ok(`${tag}: title and stats`, (await p.textContent('#title')).length > 3 && await p.locator('#stats div').count() === 3);
    if (w === 1440) await p.screenshot({ path: `${out}/${site}-event.png` });
    await p.click('[data-tab=villages]'); await p.waitForTimeout(500); ok(`${tag}: village rows`, await p.locator('.place').count() >= 5);
    await p.locator('.place button').nth(1).click(); await p.waitForTimeout(2500); ok(`${tag}: selection card`, await p.locator('#selection').isVisible());
    if (w === 1440) await p.screenshot({ path: `${out}/${site}-villages.png` });
    const before = await p.evaluate('window.__camInfo().minute'); await p.click('[data-tab=event]'); await p.locator('#watch-bar').click(); await p.waitForTimeout(2500);
    ok(`${tag}: watch plays flood`, (await p.evaluate('window.__camInfo().minute')) > before);
    await p.evaluate('window.__setMinute(60)'); await p.waitForTimeout(4000); if (w === 1440) await p.screenshot({ path: `${out}/${site}-flood.png` });
    await p.click('[data-tab=numbers]'); await p.waitForTimeout(2200); ok(`${tag}: warning dials`, await p.locator('#ch-budget .dial').count() >= 5);
    if (w === 1440) await p.screenshot({ path: `${out}/${site}-numbers.png` });
    await p.click('[data-tab=pipeline]'); await p.waitForTimeout(500); ok(`${tag}: pipeline stages`, await p.locator('#steps li').count() === 5); await p.click('#pipe-run'); await p.waitForTimeout(400); ok(`${tag}: walkthrough opens`, await p.locator('#slides:not([hidden]) #sl-list p').count() === 3); await p.click('#sl-close');
    await p.click('[data-tab=scenarios]'); await p.click('#ens-run'); await p.waitForFunction(() => !document.querySelector('#ens-run').disabled, null, { timeout: 60000 }); ok(`${tag}: ensemble top view`, (await p.evaluate('window.__sat().preset')) === 'top');
    await p.click('[data-tab=check]'); await p.waitForTimeout(500); ok(`${tag}: record rows`, await p.locator('.compare .row').count() >= 1); ok(`${tag}: blind test only for hindcast`, (await p.locator('#warning').isVisible()) === (site === 'south-lhonak'));
    await p.fill('#vol', String(await p.evaluate(() => Number(document.querySelector('#vol').max)))).catch(() => {});
    ok(`${tag}: no console errors ${errs.slice(0, 2)}`, !errs.length); await p.close();
  }
}
await b.close(); srv.kill(); process.exit(bad ? 1 : 0);

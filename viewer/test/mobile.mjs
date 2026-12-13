// Sideways-scroll and layout check at phone and desktop widths; also writes preview.jpg from the hero. Usage: node test/mobile.mjs <outdir>
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json'); const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const srv = spawn('python3', ['-m', 'http.server', '8089', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800)); const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); await p.goto('http://127.0.0.1:8089/index.html?intro=0'); await p.waitForFunction('window.__ready===true', null, { timeout: 40000 }); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, wrap: [...document.querySelectorAll('.btn,.chip,.seg button')].filter(e => e.getClientRects()[0].height > 60).length, small: [...document.querySelectorAll('button,a.chip,input,select')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 40)).map(e => e.className || e.id).slice(0, 5) }));
  console.log(w, JSON.stringify(r), r.sw <= r.cw ? 'PASS no sideways scroll' : 'FAIL sideways scroll');
  if (w === 1440) { await p.screenshot({ path: `${process.argv[2]}/preview-full.png`, clip: { x: 120, y: 0, width: 1200, height: 630 } }); }
  if (w === 390) await p.screenshot({ path: `${process.argv[2]}/m390.png` });
  for (const id of ['flood','villages','numbers','record']) { await p.evaluate(i => scrollTo({ top: document.getElementById(i).offsetTop, behavior: 'instant' }), id); await p.waitForTimeout(1800); if (id==='flood') await p.evaluate('window.__setMinute(70)'), await p.waitForTimeout(3500); if (w === 1440) await p.screenshot({ path: `${process.argv[2]}/s-${id}.png` }); }
  await p.close();
}
await b.close(); srv.kill();

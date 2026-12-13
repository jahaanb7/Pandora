// Headless check: serve viewer/, load it, report errors and fps, save a screenshot. Usage: node test/shot.mjs <out.png>
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire('/Users/juhi/.claude/skills/sketch-to-3d/package.json'); const { chromium } = require('playwright');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const srv = spawn('python3', ['-m', 'http.server', '8089', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:8089/index.html'); try { await p.waitForFunction('window.__ready===true', null, { timeout: 30000 }); } catch (e) { console.log('NOT READY; page errors:', errs); await b.close(); srv.kill(); process.exit(1); } await p.waitForTimeout(3500);
console.log('fps(headless software GL, not representative):', await p.evaluate('window.__fps'), 'errors:', errs.length ? errs : 'none');
await p.screenshot({ path: process.argv[2] }); await b.close(); srv.kill();

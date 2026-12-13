import assert from 'node:assert/strict';
import { buildIntro } from '../ui/intro.js';
let now = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
class Element {
  constructor(text = '') { this.textContent = text; this.attrs = {}; this.events = {}; const set = new Set(); this.classList = { add: (...names) => names.forEach(n => set.add(n)), remove: (...names) => names.forEach(n => set.delete(n)), toggle: (n, value) => value ? set.add(n) : set.delete(n), contains: n => set.has(n) }; }
  setAttribute(k,v) { this.attrs[k] = v; }
  addEventListener(k,fn) { this.events[k] = fn; }
}
const nodes = Object.fromEntries(['question','verdict','caption','replay'].map(id => [`#${id}`,new Element(id === 'caption' ? 'A glacier lake bursts.' : '')]));
const events = {};
globalThis.document = { querySelector: s => nodes[s], body: new Element(), addEventListener: (name,fn) => events[name] = fn };
globalThis.window = {};
const reduced = { matches: false, addEventListener: (name,fn) => reduced.change = fn };
let started, released = 0;
const intro = buildIntro({ reduced, start: r => started = r, release: () => released++ });
intro.replay();
assert.equal(started, false); assert.equal(window.__intro().playing, true);
assert.equal(nodes['#verdict'].attrs['aria-hidden'], 'true');
intro.reach('Lachen'); assert.deepEqual(window.__intro().reached, ['Lachen']);
assert.equal(window.__intro().verdictShown, false);
intro.reach('Chungthang'); now = 240; intro.update(now,false);
assert.equal(nodes['#question'].textContent, 'Could satellites have warned us?');
assert.equal(window.__intro().verdictShown,false);
now = 439; intro.update(now,false); assert.equal(window.__intro().verdictShown,false);
now = 440; intro.update(now,false); assert.equal(window.__intro().verdictShown,true);
assert.equal(nodes['#verdict'].attrs['aria-hidden'],'false');
events.pointerdown({}); assert.equal(window.__intro().playing,false); assert.equal(released,1);
intro.replay(); assert.deepEqual(window.__intro().reached,[]); assert.equal(window.__intro().verdictShown,false);
events.keydown({}); assert.equal(window.__intro().playing,false);
reduced.matches = true; reduced.change();
assert.equal(started,true); assert.equal(window.__intro().playing,false); assert.equal(window.__intro().verdictShown,true);
console.log('PASS: reveal waits for Chungthang and 200ms beat; Lachen recorded; input cancels; replay resets; reduced motion reveals immediately.');

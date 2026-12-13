// A small pool of route workers. run(msg) resolves with the worker's reply; jobs queue when all workers are busy.
// Falls back to null (caller runs on the main thread) if module workers are unavailable.
export function routePool(path, size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))) {
  let workers;
  try { workers = Array.from({ length: size }, () => new Worker(new URL('./route-worker.js', import.meta.url), { type: 'module' })); }
  catch { return null; }
  const idle = [...workers], queue = [], pending = new Map(); let next = 1;
  const pump = () => { while (idle.length && queue.length) { const w = idle.pop(), job = queue.shift(); w.job = job; w.postMessage(job.msg); } };
  for (const w of workers) {
    w.postMessage({ init: { d_km: path.d_km, ground_m: path.ground_m } });
    w.onmessage = ({ data }) => { const job = w.job; w.job = null; idle.push(w); job.resolve(data); pump(); };
    w.onerror = e => { const job = w.job; w.job = null; idle.push(w); job?.reject(e); pump(); };
  }
  return { run: msg => new Promise((resolve, reject) => { queue.push({ msg: { ...msg, id: next++ }, resolve, reject }); pump(); }), size };
}

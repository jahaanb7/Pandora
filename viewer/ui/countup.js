const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const running = new WeakMap();
export function countUp(element, value, format = n => Math.round(n).toLocaleString('en')) {
  cancelAnimationFrame(running.get(element));
  if (reduced.matches) { element.textContent = format(value); return; }
  const start = performance.now();
  function frame(now) {
    const u = Math.min(1, (now - start) / 700);
    element.textContent = format(value * (1 - (1 - u) ** 3));
    if (u < 1 && !reduced.matches) running.set(element, requestAnimationFrame(frame));
    else element.textContent = format(value);
  }
  running.set(element, requestAnimationFrame(frame));
}
export function observeNumbers() {
  const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    observer.unobserve(target);
    if (target.matches('tr')) { target.classList.add('entered'); return; }
    const original = target.textContent, value = Number(original.replace(/[% ,]/g, ''));
    if (Number.isFinite(value)) countUp(target, value, n => original.includes('.') ? n.toFixed(original.split('.')[1].replace(/\D/g, '').length) + (original.endsWith('%') ? '%' : '') : Math.round(n).toLocaleString('en') + (original.endsWith('%') ? '%' : ''));
  }));
  document.querySelectorAll('.number, td, #stations tr').forEach((el, i) => { el.style.setProperty('--delay', `${i % 7 * 60}ms`); observer.observe(el); });
}

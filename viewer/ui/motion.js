// Spring motion for the glass UI, using Motion (motion.dev, MIT, vendored in vendor/motion).
// Only transform and opacity are animated, so the browser composites them without relayout.
// Does nothing if Motion failed to load or the user prefers reduced motion.
const M = globalThis.Motion;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.9 };

export function glassMotion($, $$) {
  if (!M || reduce) return { slide() {}, panel() {} };
  const { animate, stagger, press } = M;

  // Rail: one pill slides between the tab buttons instead of each button lighting up on its own.
  const rail = $('.rail'), pill = document.createElement('i');
  pill.className = 'rail-pill'; rail.prepend(pill); rail.classList.add('has-pill');
  let shown = false;
  const movePill = () => {
    const b = rail.querySelector('[data-tab][aria-pressed=true]');
    if (!b) { animate(pill, { opacity: 0, scale: 0.85 }, { duration: 0.2 }); shown = false; return; }
    const y = b.offsetTop, h = b.offsetHeight;
    if (!shown) { pill.style.height = `${h}px`; animate(pill, { y: [y, y], opacity: [0, 1], scale: [0.85, 1] }, SPRING); shown = true; }
    else animate(pill, { y, opacity: 1, scale: 1 }, SPRING);
  };
  new MutationObserver(movePill).observe(rail, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  addEventListener('resize', movePill);

  // Every button gives a small spring when pressed.
  press('.rail button, .btn, .cam button, .switch button', el => {
    animate(el, { scale: 0.94 }, { type: 'spring', stiffness: 700, damping: 30 });
    return () => animate(el, { scale: 1 }, { type: 'spring', stiffness: 500, damping: 18 });
  });

  // Panel: the open section's rows settle in one after another.
  const panel = () => {
    const sec = $$('[data-panel]').find(s => !s.hidden); if (!sec) return;
    animate([...sec.children].slice(0, 14), { opacity: [0, 1], y: [10, 0] }, { ...SPRING, delay: stagger(0.035) });
  };
  new MutationObserver(m => { if (m.some(r => r.target.hidden === false)) panel(); })
    .observe($('#panel'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });

  // Walkthrough: the card springs in, then title and paragraphs follow on each step.
  const card = $('#slides'); let wasHidden = card.hidden;
  new MutationObserver(() => {
    if (wasHidden && !card.hidden) animate(card, { opacity: [0, 1], y: [18, 0], scale: [0.97, 1] }, SPRING);
    wasHidden = card.hidden;
  }).observe(card, { attributes: true, attributeFilter: ['hidden'] });
  const slide = () => animate(['#sl-n', '#sl-title', ...$$('#sl-list > *'), '#sl-img'].map(s => typeof s === 'string' ? $(s) : s).filter(Boolean),
    { opacity: [0, 1], y: [12, 0] }, { ...SPRING, delay: stagger(0.05) });

  // Satellite card and selection card spring in when they appear.
  for (const id of ['#satcard', '#selection']) {
    const el = $(id); if (!el) continue; let h = el.hidden;
    el.style.animation = 'none';
    new MutationObserver(() => { if (h && !el.hidden) animate(el, { opacity: [0, 1], y: [14, 0], scale: [0.96, 1] }, SPRING); h = el.hidden; })
      .observe(el, { attributes: true, attributeFilter: ['hidden'] });
  }
  movePill();
  return { slide, panel };
}

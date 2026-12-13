export function buildRail(onStage) {
  const scroller = document.querySelector('.stage-scroll');
  const buttons = [...document.querySelectorAll('[data-stage]')];
  let observer, active = 'acquire';
  function select(id, notify = true) {
    active = id;
    buttons.forEach(b => b.dataset.stage === id ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    document.querySelector('#scene').dataset.stage = id;
    if (notify) onStage(id);
  }
  buttons.forEach(b => b.addEventListener('click', () => {
    document.getElementById(b.dataset.stage).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    select(b.dataset.stage);
  }));
  const mobile = matchMedia('(max-width:1099px)');
  function observe() {
    observer?.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting && e.target.id !== active) select(e.target.id);
    }, { root: mobile.matches ? null : scroller, rootMargin: mobile.matches ? '-60% 0px -5% 0px' : '0px 0px -65% 0px', threshold: 0 });
    document.querySelectorAll('.stage').forEach(s => observer.observe(s));
  }
  mobile.addEventListener('change', observe); observe();
  return u => { document.querySelector('#pipeline-dot').style.top = `${42 + Math.min(1, u) * 240}px`; };
}

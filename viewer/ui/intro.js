export function buildIntro({ reduced, start, release }) {
  const headline = document.querySelector('#question'), verdict = document.querySelector('#verdict'), caption = document.querySelector('#caption');
  const sentence = caption.textContent;
  let playing = false, reached = new Set(), verdictShown = false, began = 0, revealAt = null, questionAt = null;
  function reveal() { verdictShown = true; verdict.classList.add('revealed'); verdict.setAttribute('aria-hidden', 'false'); }
  function cancel(event) {
    if (!playing) return;
    playing = false; document.body.classList.remove('autoplay'); caption.textContent = sentence; release(event);
  }
  for (const event of ['pointerdown', 'wheel', 'keydown', 'input', 'change']) document.addEventListener(event, cancel, { capture: true, passive: true });
  function replay() {
    reached = new Set(); verdictShown = false; revealAt = null; questionAt = null;
    verdict.classList.remove('revealed'); verdict.setAttribute('aria-hidden', 'true');
    headline.textContent = 'A lake burst. A flood ran down the valley.'; headline.classList.remove('question', 'fading');
    playing = !reduced.matches; began = performance.now();
    document.body.classList.toggle('autoplay', playing);
    caption.textContent = sentence;
    start(reduced.matches);
    if (reduced.matches) { headline.textContent = 'Could satellites have warned us?'; headline.classList.add('question'); reveal(); }
  }
  document.querySelector('#replay').addEventListener('click', replay);
  reduced.addEventListener('change', () => { if (reduced.matches) replay(); });
  window.__intro = () => ({ playing, reached: [...reached], verdictShown });
  return {
    replay, cancel, get playing() { return playing; },
    reach(name) { reached.add(name); if (name === 'Chungthang' && questionAt === null && !verdictShown) { questionAt = performance.now(); headline.classList.add('fading'); } },
    update(now, done) {
      const typing = playing && now - began < 1200;
      const text = typing ? sentence.slice(0, Math.ceil(sentence.length * (now - began) / 1200)) : sentence;
      caption.setAttribute('aria-busy', String(typing));
      if (caption.textContent !== text) caption.textContent = text;
      if (questionAt !== null && now - questionAt >= 240 && revealAt === null) {
        headline.textContent = 'Could satellites have warned us?'; headline.classList.remove('fading'); headline.classList.add('question'); revealAt = now + 200;
      }
      if (revealAt !== null && now >= revealAt && !verdictShown) reveal();
      if (done && playing) { playing = false; document.body.classList.remove('autoplay'); }
    },
  };
}

(() => {
  const panel = document.getElementById('reader-calc-panel');
  const title = document.getElementById('reader-calc-title');
  const closeButton = document.getElementById('reader-calc-close');
  const buttons = [...document.querySelectorAll('[data-reader-calc]')];
  const base = 'https://ronandownes.github.io/calculator/';
  const versions = {new: base + 'menu/', old: base + '?view=scientific'};
  let active;
  function fit() {
    const bottom = document.querySelector('header').getBoundingClientRect().bottom;
    panel.style.setProperty('--calc-top', Math.ceil(bottom + 6) + 'px');
  }
  function show(next) {
    active = next;
    panel.hidden = !next;
    for (const button of buttons) {
      const kind = button.dataset.readerCalc;
      const selected = kind === next;
      button.setAttribute('aria-expanded', String(selected));
      const frame = document.getElementById('reader-calc-' + kind);
      frame.hidden = !selected;
      if (selected) {
        title.textContent = button.textContent;
        if (!frame.hasAttribute('src')) frame.src = versions[kind];
      }
    }
    if (next) fit();
  }
  for (const button of buttons) button.addEventListener('click', () => {
    const kind = button.dataset.readerCalc;
    show(active === kind ? null : kind);
  });
  function close() {
    const trigger = buttons.find(button => button.dataset.readerCalc === active);
    show(null);
    trigger?.focus();
  }
  closeButton.addEventListener('click', close);
  document.addEventListener('keydown', event => { if (active && !document.body.classList.contains('reader-fullscreen') && event.key === 'Escape' && !document.getElementById('directory').open) close(); });
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(document.querySelector('header'));
  window.addEventListener('resize', fit);
})();

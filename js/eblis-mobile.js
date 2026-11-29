import { find } from './eblis-dom.js';

export const smallSheet = matchMedia('(max-width: 790px), (max-width: 950px) and (orientation: landscape) and (pointer: coarse)');

const eblisPanes = {
  combate: ['combate'],
  pericias: ['pericias'],
  registros: ['registros', 'campaign'],
  liturgia: ['liturgia'],
  arquivo: ['arquivo', 'anotacoes'],
};

export function setupMobileSheet(panes = eblisPanes) {
  const destination = new Map(Object.entries(panes).flatMap(([pane, ids]) =>
    ids.map(id => ['#' + id, pane])));
  const nav = find('mobile-nav');
  const root = document.documentElement;
  const pinned = find('combat-pinned');
  const slot = find('mobile-combat-slot');
  const heading = find('combat-title');
  const viewport = window.visualViewport;
  let baselineHeight = 0;
  let baselineWidth = 0;
  let pendingFrame = 0;
  let currentPane;

  function activate(fragment, moveFocus = false) {
    const pane = destination.get(fragment) ?? 'combate';
    if (pane === 'pericias') find('skill-ledger').open = true;
    for (const [group, sections] of Object.entries(panes)) {
      for (const section of sections) find(section).hidden = group !== pane;
    }

    for (const item of nav.querySelectorAll('a')) {
      if (item.hash === '#' + pane) item.setAttribute('aria-current', 'location');
      else item.removeAttribute('aria-current');
    }

    currentPane = pane;
    if (!moveFocus) return;

    const target = find(destination.has(fragment) ? fragment.slice(1) : pane);
    const title = target.querySelector('h2, :scope > summary');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    if (pane === 'combate') window.scrollTo(0, 0);
    else target.scrollIntoView({ block: 'start' });
  }

  function onRoute() {
    if (smallSheet.matches) activate(window.location.hash, true);
  }

  function measure() {
    pendingFrame = 0;
    if (!smallSheet.matches) return;

    const active = document.activeElement;
    const editing = active?.matches('input:not([type="checkbox"], [type="file"]), textarea, [contenteditable="true"]');
    const height = viewport?.height ?? window.innerHeight;
    const width = viewport?.width ?? window.innerWidth;
    const atNormalScale = !viewport || Math.abs(viewport.scale - 1) < .05;

    if (atNormalScale && (!editing || Math.abs(width - baselineWidth) > 35)) {
      baselineWidth = width;
      baselineHeight = Math.max(height, window.innerHeight);
    }

    const keyboard = editing && atNormalScale && Math.max(baselineHeight, window.innerHeight) - height > 110;
    const hadKeyboard = root.hasAttribute('data-sheet-keyboard');
    root.toggleAttribute('data-sheet-keyboard', keyboard);
    root.style.setProperty('--sheet-visual-height', height + 'px');
    root.style.setProperty('--sheet-visual-top', (viewport?.offsetTop ?? 0) + 'px');
    root.style.setProperty('--sheet-pinned-height', (keyboard ? 0 : slot.offsetHeight) + 'px');

    if (keyboard && !hadKeyboard) active.scrollIntoView({ block: 'nearest' });
  }

  function queueMeasure() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(measure);
  }

  function applySize() {
    const mobile = smallSheet.matches;
    nav.hidden = !mobile;
    slot.hidden = !mobile;
    find('mobile-live-status').hidden = !mobile;
    root.toggleAttribute('data-mobile-sheet', mobile);

    if (mobile) {
      slot.append(pinned);
      activate(window.location.hash);
      baselineHeight = window.innerHeight;
      baselineWidth = window.innerWidth;
      queueMeasure();
    } else {
      heading.after(pinned);
      for (const ids of Object.values(panes)) for (const id of ids) find(id).hidden = false;
      root.removeAttribute('data-sheet-keyboard');
      for (const key of ['--sheet-visual-height', '--sheet-visual-top', '--sheet-pinned-height']) root.style.removeProperty(key);
      currentPane = undefined;
    }
  }

  document.addEventListener('click', event => {
    if (!smallSheet.matches || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor || !destination.has(anchor.hash)) return;

    event.preventDefault();
    const fragment = anchor.hash;
    // Os links também funcionam no HTML offline, em que History pode ser restrito.
    if (window.location.hash !== fragment) {
      try {
        window.history.pushState(null, '', fragment);
      } catch {
        window.location.hash = fragment;
      }
    }
    activate(fragment, true);
    queueMeasure();
  });

  window.addEventListener('popstate', () => {
    if (destination.get(window.location.hash) !== currentPane) onRoute();
  });
  window.addEventListener('hashchange', onRoute);
  smallSheet.addEventListener('change', applySize);
  window.addEventListener('resize', queueMeasure);
  viewport?.addEventListener('resize', queueMeasure);
  viewport?.addEventListener('scroll', queueMeasure);
  document.addEventListener('focusin', queueMeasure);
  document.addEventListener('focusout', queueMeasure);
  if (typeof ResizeObserver === 'function') new ResizeObserver(queueMeasure).observe(slot);
  applySize();
}

export function mobileDownload(onDownload) {
  const panel = find('prepared-download');
  const link = find('download-file');
  const share = find('share-file');
  let url;
  let file;

  function clear() {
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    file = undefined;
    panel.hidden = true;
    link.removeAttribute('href');
    share.hidden = true;
  }

  link.addEventListener('click', () => { if (url) onDownload(); });
  share.addEventListener('click', async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
      onDownload();
    } catch (error) {
      if (error.name !== 'AbortError') link.focus();
    }
  });
  window.addEventListener('pagehide', event => { if (!event.persisted) clear(); });
  smallSheet.addEventListener('change', event => { if (!event.matches) clear(); });

  return {
    clear,
    prepare(blob, name) {
      clear();
      url = URL.createObjectURL(blob);
      link.href = url;
      link.download = name;
      link.textContent = 'Baixar ' + (name.endsWith('.json') ? 'JSON' : 'HTML');
      if (typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
        file = new File([blob], name, { type: blob.type });
        share.hidden = !navigator.canShare({ files: [file] });
      }
      panel.hidden = false;
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
    },
  };
}

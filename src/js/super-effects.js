import { enhanceSelects, restoreSelects, setupCustomSelects } from './custom-select.js';

let installed = false;
let cursor = null;
let ambient = null;
let frame = 0;
let pointerX = 0;
let pointerY = 0;

function enabled() {
  return document.body.dataset.superEffects === 'true';
}

function ensureElements() {
  document.documentElement.style.cursor = 'none';
  document.body.style.cursor = 'none';
  if (!cursor) {
    cursor = document.createElement('div');
    cursor.className = 'super-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cursor);
  }
  if (!ambient) {
    ambient = document.createElement('div');
    ambient.className = 'super-ambient';
    ambient.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ambient);
  }
}

function removeElements() {
  document.documentElement.style.cursor = '';
  document.body.style.cursor = '';
  cursor?.remove();
  ambient?.remove();
  cursor = null;
  ambient = null;
}

function paintCursor() {
  frame = 0;
  if (!cursor) return;
  cursor.style.transform = `translate3d(${pointerX}px, ${pointerY}px, 0)`;
}

function onMove(event) {
  if (!enabled()) return;
  pointerX = event.clientX;
  pointerY = event.clientY;
  cursor?.classList.add('visible');
  if (!frame) frame = requestAnimationFrame(paintCursor);
}

function onLeave() {
  cursor?.classList.remove('visible');
}

function onClick(event) {
  if (!enabled()) return;
  const nav = event.target.closest('.nav-item[data-route]');
  if (nav) {
    nav.classList.remove('nav-activated');
    void nav.offsetWidth;
    nav.classList.add('nav-activated');
    setTimeout(() => nav.classList.remove('nav-activated'), 900);
  }
  const target = event.target.closest('.btn, .nav-item, .tab, .filter-chip, .resource-card, .news-card, .settings-card, .menu-item, .accent-swatch, .source-option');
  if (!target) return;
  const rect = target.getBoundingClientRect();
  if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
  const ripple = document.createElement('span');
  ripple.className = 'super-ripple';
  ripple.style.left = `${event.clientX - rect.left}px`;
  ripple.style.top = `${event.clientY - rect.top}px`;
  target.appendChild(ripple);
  setTimeout(() => ripple.remove(), 750);
}

export function setupSuperEffects() {
  if (installed) return;
  installed = true;
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave, { passive: true });
  document.addEventListener('pointerdown', onClick, { passive: true });
  const sync = () => {
    document.documentElement.dataset.superEffects = enabled() ? 'true' : 'false';
    if (enabled()) {
      ensureElements();
      document.body.classList.add('super-effects-on');
      enhanceSelects(document);
    } else {
      document.body.classList.remove('super-effects-on');
      removeElements();
      restoreSelects();
    }
  };
  setupCustomSelects();
  sync();
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-super-effects'] });
}

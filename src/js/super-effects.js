import { enhanceSelects, restoreSelects, setupCustomSelects } from './custom-select.js';

let installed = false;
let cursor = null;
let ambient = null;
let cursorRaf = 0;
let targetX = 0;
let targetY = 0;
let cursorX = 0;
let cursorY = 0;
let magneticButton = null;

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
  if (cursorRaf) cancelAnimationFrame(cursorRaf);
  cursorRaf = 0;
  cursor?.remove();
  ambient?.remove();
  cursor = null;
  ambient = null;
}

function animateCursor() {
  cursorRaf = 0;
  if (!cursor) return;
  cursorX += (targetX - cursorX) * 0.22;
  cursorY += (targetY - cursorY) * 0.22;
  cursor.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`;
  if (Math.abs(targetX - cursorX) > 0.1 || Math.abs(targetY - cursorY) > 0.1) {
    cursorRaf = requestAnimationFrame(animateCursor);
  }
}

function onMove(event) {
  if (!enabled()) return;
  targetX = event.clientX;
  targetY = event.clientY;
  cursor?.classList.add('visible');
  if (!cursorRaf) cursorRaf = requestAnimationFrame(animateCursor);
  const button = event.target.closest?.('[data-hero-play]');
  if (button) {
    const rect = button.getBoundingClientRect();
    const dx = Math.max(-9, Math.min(9, (event.clientX - rect.left - rect.width / 2) * 0.18));
    const dy = Math.max(-7, Math.min(7, (event.clientY - rect.top - rect.height / 2) * 0.18));
    button.style.translate = `${dx}px ${dy}px`;
    button.style.scale = '1.035';
    button.classList.add('magnetic-live');
    magneticButton = button;
  } else if (magneticButton) {
    magneticButton.style.translate = '';
    magneticButton.style.scale = '';
    magneticButton.classList.remove('magnetic-live');
    magneticButton = null;
  }
}

function onLeave() {
  cursor?.classList.remove('visible');
  if (magneticButton) {
    magneticButton.style.translate = '';
    magneticButton.style.scale = '';
    magneticButton.classList.remove('magnetic-live');
    magneticButton = null;
  }
}
function runRangeInertia(state) {
  const { input, velocity } = state;
  if (!input.isConnected || !Number.isFinite(velocity) || Math.abs(velocity) < 0.001) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const step = Number(input.step) || 1;
  const clamp = (value) => Math.min(max, Math.max(min, value));
  const current = Number(input.value);
  const projected = clamp(current + Math.max(-step * 4, Math.min(step * 4, velocity * 18)));
  const snap = clamp(Math.round(projected / step) * step);
  const overshoot = clamp(snap + Math.sign(velocity) * Math.min(step * 1.5, Math.abs(velocity) * 6));
  const started = performance.now();
  const duration = 190;
  let phase = 1;
  const tick = (now) => {
    if (!input.isConnected) return;
    if (phase === 1) {
      const t = Math.min(1, (now - started) / duration);
      const value = current + (overshoot - current) * (1 - Math.pow(1 - t, 3));
      input.value = String(Number(value.toFixed(2)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (t >= 1) {
        phase = 2;
        state.started = now;
      }
      requestAnimationFrame(tick);
    } else {
      const t = Math.min(1, (now - state.started) / 170);
      const value = overshoot + (snap - overshoot) * (1 - Math.pow(1 - t, 3));
      input.value = String(Number(value.toFixed(2)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (t >= 1) {
        input.value = String(Number(snap.toFixed(2)));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      requestAnimationFrame(tick);
    }
  };
  requestAnimationFrame(tick);
}

function setupRangeInertia() {
  document.addEventListener('pointerdown', (event) => {
    const input = event.target.closest?.('input[type="range"]');
    if (!input || input.disabled || !enabled()) return;
    const state = {
      input,
      lastValue: Number(input.value),
      lastTime: performance.now(),
      velocity: 0,
      moved: false,
      started: 0,
    };
    const move = (moveEvent) => {
      const now = performance.now();
      const value = Number(input.value);
      const dt = Math.max(1, now - state.lastTime);
      state.velocity = (value - state.lastValue) / dt;
      state.lastValue = value;
      state.lastTime = now;
      state.moved = true;
    };
    const onInput = () => {
      const now = performance.now();
      const value = Number(input.value);
      const dt = Math.max(1, now - state.lastTime);
      state.velocity = (value - state.lastValue) / dt;
      state.lastValue = value;
      state.lastTime = now;
      state.moved = true;
    };
    input.addEventListener('input', onInput);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      input.removeEventListener('input', onInput);
      if (state.moved) runRangeInertia(state);
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up, { once: true });
  }, { passive: true });
}

let revealObserver = null;
let revealScanTimer = 0;
const revealSelector = '.page-header, .hero, .section, .settings-card, .resource-card, .news-card, .instance-card, .version-card, .version-row, .queue-item, .ai-hero, .ai-suggest-card, .empty-state';

export function refreshScrollReveal() {
  if (!enabled() || !('IntersectionObserver' in window)) return;
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  }
  const nodes = Array.from(document.querySelectorAll(revealSelector)).filter((node) => !node.classList.contains('super-reveal'));
  nodes.forEach((node, index) => {
    node.classList.add('super-reveal');
    node.style.setProperty('--reveal-delay', `${Math.min(index, 8) * 42}ms`);
    revealObserver.observe(node);
  });
}

function scheduleRevealScan() {
  if (revealScanTimer) return;
  revealScanTimer = setTimeout(() => {
    revealScanTimer = 0;
    refreshScrollReveal();
  }, 140);
}

function animateNavIcon(nav) {
  const icon = nav.querySelector('.nav-icon');
  if (!icon) return;
  icon.getAnimations().forEach((animation) => animation.cancel());
  const route = nav.dataset.route;
  const base = { duration: 900, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'none' };
  if (route === 'multiplayer') {
    icon.animate([
      { transform: 'rotate(0deg) scale(1)', offset: 0 },
      { transform: 'rotate(310deg) scale(1.14)', offset: 0.72 },
      { transform: 'rotate(352deg) scale(1.04)', offset: 0.9 },
      { transform: 'rotate(360deg) scale(1)', offset: 1 },
    ], { ...base, duration: 1320, easing: 'cubic-bezier(.12,.72,.18,1)' });
    return;
  }
  if (route === 'versions') {
    const paths = Array.from(icon.querySelectorAll('svg path'));
    paths.forEach((path, index) => {
      path.getAnimations().forEach((animation) => animation.cancel());
      path.animate([
        { opacity: 0, transform: 'translateX(-9px) scale(.82)' },
        { opacity: 1, transform: 'translateX(1px) scale(1.03)', offset: 0.72 },
        { opacity: 1, transform: 'translateX(0) scale(1)' },
      ], { ...base, duration: 680, delay: index * 70 });
    });
    icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.45 }, { transform: 'scale(1)' }], base);
    return;
  }
  if (route === 'resources') {
    icon.animate([
      { transform: 'rotate(0deg) scale(1)', offset: 0 },
      { transform: 'rotate(285deg) scale(1.18)', offset: 0.58 },
      { transform: 'rotate(342deg) scale(1.07)', offset: 0.8 },
      { transform: 'rotate(354deg) scale(1.03)', offset: 0.92 },
      { transform: 'rotate(360deg) scale(1)', offset: 1 },
    ], { duration: 2000, easing: 'cubic-bezier(.12,.68,.16,1)', fill: 'none' });
    return;
  }
  const keyframes = route === 'news'
    ? [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg) scale(1.08)', offset: 0.55 }, { transform: 'rotateY(360deg)' }]
    : route === 'settings'
      ? [{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg) scale(1.1)', offset: 0.6 }, { transform: 'rotate(180deg)' }]
      : [{ transform: 'scale(1)' }, { transform: 'scale(1.22) translateY(-2px)', offset: 0.45 }, { transform: 'scale(1)' }];
  icon.animate(keyframes, base);
}

function onClick(event) {
  if (!enabled()) return;
  const burst = document.createElement('span');
  burst.className = 'super-click-burst';
  burst.style.left = `${event.clientX}px`;
  burst.style.top = `${event.clientY}px`;
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 620);
  const nav = event.target.closest('.nav-item[data-route]');
  if (nav) {
    nav.classList.remove('nav-activated');
    void nav.offsetWidth;
    nav.classList.add('nav-activated');
    animateNavIcon(nav);
    setTimeout(() => nav.classList.remove('nav-activated'), 1350);
  }
  const target = event.target.closest('button, a, [role="button"], .nav-item, .tab, .filter-chip, .resource-card, .news-card, .settings-card, .setting-row, .menu-item, .accent-swatch, .source-option, .manager-row, .manager-action, .ai-suggest-card, .ai-msg-tools button, .instance-card, .version-card, .mod-card');
  if (!target) return;
  const rect = target.getBoundingClientRect();
  if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
  const ripple = document.createElement('span');
  ripple.className = 'super-ripple';
  ripple.style.left = `${event.clientX - rect.left}px`;
  ripple.style.top = `${event.clientY - rect.top}px`;
  target.appendChild(ripple);
  target.classList.add('super-clicked');
  setTimeout(() => target.classList.remove('super-clicked'), 360);
  setTimeout(() => ripple.remove(), 750);
}

export function showSuperVeil() {
  const veil = document.createElement('div');
  veil.className = 'super-switch-veil';
  document.body.appendChild(veil);
  requestAnimationFrame(() => veil.classList.add('ready'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    veil.classList.add('leaving');
    setTimeout(() => veil.remove(), 380);
  };
  close.cover = new Promise((resolve) => setTimeout(resolve, 90));
  return close;
}

export function setupSuperEffects() {
  if (installed) return;
  installed = true;
  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerleave', onLeave, { passive: true });
  document.addEventListener('pointerdown', onClick, { passive: true });
  setupRangeInertia();
  const sync = () => {
    document.documentElement.dataset.superEffects = enabled() ? 'true' : 'false';
    if (enabled()) {
      ensureElements();
      document.body.classList.add('super-effects-on');
      const enhance = () => enhanceSelects(document);
      if (window.requestIdleCallback) window.requestIdleCallback(enhance, { timeout: 500 });
      else setTimeout(enhance, 120);
      refreshScrollReveal();
    } else {
      document.body.classList.remove('super-effects-on');
      removeElements();
      restoreSelects();
    }
  };
  setupCustomSelects();
  new MutationObserver(scheduleRevealScan).observe(document.body, { childList: true, subtree: true });
  sync();
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-super-effects'] });
}

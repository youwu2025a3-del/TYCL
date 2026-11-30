import { openMenu } from './components.js';

const enhanced = new WeakMap();

function optionItems(select) {
  return Array.from(select.options).map((option) => ({
    label: option.textContent || option.value,
    onClick: () => {
      if (select.value !== option.value) {
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    },
  }));
}

function updateLabel(select) {
  const record = enhanced.get(select);
  if (!record) return;
  const option = select.options[select.selectedIndex];
  record.label.textContent = option ? option.textContent : '';
  record.button.disabled = select.disabled;
}

function enhance(select) {
  if (enhanced.has(select) || select.multiple || select.dataset.nativeSelect === 'true') return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${select.className || 'select'} super-select-trigger`;
  button.innerHTML = '<span class="super-select-label"></span><span class="super-select-arrow">⌄</span>';
  const label = button.querySelector('.super-select-label');
  select.classList.add('super-select-native');
  select.style.display = 'none';
  select.after(button);
  const record = { button, label, observer: null };
  enhanced.set(select, record);
  updateLabel(select);
  select.addEventListener('change', () => updateLabel(select));
  button.addEventListener('click', () => {
    if (select.disabled) return;
    openMenu(button, optionItems(select), { align: 'left' });
  });
  record.observer = new MutationObserver(() => updateLabel(select));
  record.observer.observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
}

export function enhanceSelects(root = document) {
  if (document.body.dataset.superEffects !== 'true') return;
  root.querySelectorAll('select').forEach(enhance);
}

export function restoreSelects() {
  document.querySelectorAll('select.super-select-native').forEach((select) => {
    const record = enhanced.get(select);
    if (record) {
      record.observer?.disconnect();
      record.button.remove();
      enhanced.delete(select);
    }
    select.classList.remove('super-select-native');
    select.style.display = '';
  });
}

export function setupCustomSelects() {
  const pending = new Set();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const roots = Array.from(pending);
    pending.clear();
    for (const root of roots) {
      if (root.isConnected) enhanceSelects(root);
    }
  };
  const observer = new MutationObserver((mutations) => {
    if (document.body.dataset.superEffects !== 'true') return;
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === 1) pending.add(node);
      }
    }
    if (!pending.size || scheduled) return;
    scheduled = true;
    if (window.requestIdleCallback) window.requestIdleCallback(flush, { timeout: 320 });
    else setTimeout(flush, 80);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  enhanceSelects(document);
}

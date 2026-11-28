export const find = id => document.getElementById(id);
export const display = value => value ?? '—';

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function setValue(input, value) {
  const next = value == null ? '' : String(value);
  if (input.value !== next) input.value = next;
}

export function numberOf(input) {
  const value = input.valueAsNumber;
  return Number.isSafeInteger(value) ? value : null;
}

export function inputField(name, options = {}) {
  const label = el('label', name);
  const input = el(options.multiline ? 'textarea' : 'input');
  if (!options.multiline) input.type = options.type ?? 'text';
  if (options.key) input.dataset.focusKey = options.key;
  if (options.min != null) input.min = options.min;
  if (options.max != null) input.max = options.max;
  if (options.type === 'number') input.inputMode = 'numeric';
  else input.maxLength = options.multiline ? 15000 : 120;
  setValue(input, options.value);
  label.append(input);
  return { label, input };
}

export function button(text, action, key) {
  const control = el('button', text);
  control.type = 'button';
  if (key) control.dataset.focusKey = key;
  if (action) control.addEventListener('click', action);
  return control;
}

export function option(value, text, selected = false) {
  return new Option(text, value, false, selected);
}

export function replaceContents(container, ...elements) {
  const active = document.activeElement;
  const focusKey = container.contains(active) ? active.dataset.focusKey : undefined;
  const opened = new Set(Array.from(container.querySelectorAll('details[open][data-key]'), node => node.dataset.key));
  container.replaceChildren(...elements);
  for (const detail of container.querySelectorAll('details[data-key]')) {
    if (opened.has(detail.dataset.key)) detail.open = true;
  }
  if (focusKey) {
    Array.from(container.querySelectorAll('[data-focus-key]'))
      .find(node => node.dataset.focusKey === focusKey)?.focus({ preventScroll: true });
  }
}

export function showMessage(id, message) {
  const messageNode = find(id);
  messageNode.textContent = message;
  messageNode.hidden = !message;
}

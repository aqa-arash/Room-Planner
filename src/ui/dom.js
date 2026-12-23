/** Tiny element builder. Text is always inserted as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

export const $ = (id) => document.getElementById(id);
export const button = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);

export function numberField(label, value, onchange, { min = 0, max = 2000, step = 0.1, disabled = false } = {}) {
  return h('label', {}, label, h('input', {
    type: 'number', inputMode: 'decimal', value: Math.round(value * 10) / 10, min, max, step, disabled,
    onchange: (e) => {
      const v = e.target.valueAsNumber;
      onchange(Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : value);
    },
  }));
}

export function selectField(label, value, options, onchange) {
  return h('label', {}, label, h('select', { onchange: (e) => onchange(e.target.value) },
    options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
}

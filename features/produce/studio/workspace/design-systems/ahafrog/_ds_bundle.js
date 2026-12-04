/* @ds-bundle: {"format":4,"namespace":"Ahafrog20DesignSystem_1a6632","components":[{"name":"Button","sourcePath":"components/actions/Button.jsx"},{"name":"IconButton","sourcePath":"components/actions/IconButton.jsx"},{"name":"Badge","sourcePath":"components/display/Badge.jsx"},{"name":"Card","sourcePath":"components/display/Card.jsx"},{"name":"Tabs","sourcePath":"components/display/Tabs.jsx"},{"name":"Tag","sourcePath":"components/display/Tag.jsx"},{"name":"Dialog","sourcePath":"components/feedback/Dialog.jsx"},{"name":"Toast","sourcePath":"components/feedback/Toast.jsx"},{"name":"Tooltip","sourcePath":"components/feedback/Tooltip.jsx"},{"name":"Checkbox","sourcePath":"components/forms/Checkbox.jsx"},{"name":"Input","sourcePath":"components/forms/Input.jsx"},{"name":"Radio","sourcePath":"components/forms/Radio.jsx"},{"name":"Select","sourcePath":"components/forms/Select.jsx"},{"name":"Switch","sourcePath":"components/forms/Switch.jsx"}],"sourceHashes":{"components/actions/Button.jsx":"5787f106f31d","components/actions/IconButton.jsx":"b04dea0264a2","components/display/Badge.jsx":"d88b640e449e","components/display/Card.jsx":"d1cce42c0591","components/display/Tabs.jsx":"7c83a763a8fc","components/display/Tag.jsx":"4bc8bee11514","components/feedback/Dialog.jsx":"48bf20c32820","components/feedback/Toast.jsx":"4f3f58f332e6","components/feedback/Tooltip.jsx":"19166bf76979","components/forms/Checkbox.jsx":"65c9c485313f","components/forms/Input.jsx":"7ff964db7081","components/forms/Radio.jsx":"b94fe3a06aff","components/forms/Select.jsx":"ba5f05754ed9","components/forms/Switch.jsx":"08bc63bd3e03"},"inlinedExternals":[],"unexposedExports":[]} */

(() => {

const __ds_ns = (window.Ahafrog20DesignSystem_1a6632 = window.Ahafrog20DesignSystem_1a6632 || {});

const __ds_scope = {};

(__ds_ns.__errors = __ds_ns.__errors || []);

// components/actions/Button.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-btn-css', `
.af-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:var(--font-body);font-weight:var(--weight-bold);border-radius:var(--radius-pill);border:1.5px solid transparent;cursor:pointer;color:var(--text-body);transition:background var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce),box-shadow var(--duration-quick) var(--ease-soft)}
.af-btn:hover:not(:disabled){transform:translateY(-1px)}
.af-btn:active:not(:disabled){transform:translateY(0);box-shadow:var(--shadow-press)}
.af-btn:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-btn:disabled{opacity:.45;cursor:not-allowed}
.af-btn--sm{height:var(--control-h-sm);padding:0 14px;font-size:var(--text-body-sm)}
.af-btn--md{height:var(--control-h-md);padding:0 20px;font-size:var(--text-body-md)}
.af-btn--lg{height:var(--control-h-lg);padding:0 26px;font-size:16px}
.af-btn--primary{background:var(--accent-primary)}
.af-btn--primary:hover:not(:disabled){background:var(--accent-primary-hover)}
.af-btn--secondary{background:var(--accent-secondary)}
.af-btn--secondary:hover:not(:disabled){background:var(--pink-100)}
.af-btn--outline{background:var(--surface-card);border-color:var(--sand-100)}
.af-btn--outline:hover:not(:disabled){background:var(--surface-cream)}
.af-btn--ghost{background:transparent}
.af-btn--ghost:hover:not(:disabled){background:var(--surface-mint)}
.af-btn--danger{background:var(--status-danger);color:var(--text-on-accent)}
.af-btn--danger:hover:not(:disabled){background:var(--coral-400)}`);
function Button({
  variant = 'primary',
  size = 'md',
  iconLeft,
  iconRight,
  disabled,
  children,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button",
    className: `af-btn af-btn--${variant} af-btn--${size}`,
    disabled: disabled
  }, rest), iconLeft, children, iconRight);
}
Object.assign(__ds_scope, { Button });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/actions/Button.jsx", error: String((e && e.message) || e) }); }

// components/actions/IconButton.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-iconbtn-css', `
.af-iconbtn{display:inline-flex;align-items:center;justify-content:center;border-radius:var(--radius-pill);border:1.5px solid transparent;cursor:pointer;color:var(--text-body);background:var(--surface-card);transition:background var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce)}
.af-iconbtn:hover:not(:disabled){transform:translateY(-1px)}
.af-iconbtn:active:not(:disabled){transform:none;box-shadow:var(--shadow-press)}
.af-iconbtn:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-iconbtn:disabled{opacity:.45;cursor:not-allowed}
.af-iconbtn--sm{width:var(--control-h-sm);height:var(--control-h-sm)}
.af-iconbtn--md{width:var(--control-h-md);height:var(--control-h-md)}
.af-iconbtn--lg{width:var(--control-h-lg);height:var(--control-h-lg)}
.af-iconbtn--primary{background:var(--accent-primary)}
.af-iconbtn--primary:hover:not(:disabled){background:var(--accent-primary-hover)}
.af-iconbtn--secondary{background:var(--accent-secondary)}
.af-iconbtn--secondary:hover:not(:disabled){background:var(--pink-100)}
.af-iconbtn--outline{border-color:var(--sand-100)}
.af-iconbtn--outline:hover:not(:disabled){background:var(--surface-cream)}
.af-iconbtn--ghost{background:transparent}
.af-iconbtn--ghost:hover:not(:disabled){background:var(--surface-mint)}`);
function IconButton({
  variant = 'outline',
  size = 'md',
  label,
  children,
  disabled,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("button", _extends({
    type: "button",
    "aria-label": label,
    title: label,
    className: `af-iconbtn af-iconbtn--${variant} af-iconbtn--${size}`,
    disabled: disabled
  }, rest), children);
}
Object.assign(__ds_scope, { IconButton });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/actions/IconButton.jsx", error: String((e && e.message) || e) }); }

// components/display/Badge.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-badge-css', `
.af-badge{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 10px;border-radius:var(--radius-pill);font-family:var(--font-body);font-size:var(--text-caption);font-weight:var(--weight-bold)}
.af-badge__dot{width:6px;height:6px;border-radius:50%;background:currentColor}
.af-badge--success{background:var(--status-success-soft);color:var(--green-500)}
.af-badge--info{background:var(--status-info-soft);color:var(--aqua-400)}
.af-badge--warning{background:var(--status-warning-soft);color:#a8834b}
.af-badge--danger{background:var(--status-danger-soft);color:var(--coral-400)}
.af-badge--neutral{background:var(--surface-cream);color:var(--text-soft)}`);
function Badge({
  tone = 'neutral',
  dot,
  children
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: `af-badge af-badge--${tone}`
  }, dot && /*#__PURE__*/React.createElement("span", {
    className: "af-badge__dot"
  }), children);
}
Object.assign(__ds_scope, { Badge });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Badge.jsx", error: String((e && e.message) || e) }); }

// components/display/Card.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-card-css', `
.af-card{background:var(--surface-card);border:var(--border-card);border-radius:var(--radius-lg);box-shadow:var(--shadow-card);overflow:hidden;font-family:var(--font-body);color:var(--text-body)}
.af-card__strip{height:12px}
.af-card__illo{width:100%;display:block;object-fit:cover}
.af-card__body{padding:var(--space-5)}
.af-card__title{font-family:var(--font-display);font-weight:var(--weight-heading);font-size:var(--text-h4);margin:0}
.af-card__subtitle{font-size:var(--text-body-sm);color:var(--text-soft);margin:4px 0 0}
.af-card__children{margin-top:var(--space-3);font-size:var(--text-body-md);line-height:var(--leading-body)}
.af-card__children:first-child{margin-top:0}
.af-card__footer{padding:var(--space-3) var(--space-5);border-top:1.5px solid var(--border-soft);background:var(--cream-000);display:flex;gap:var(--space-2);align-items:center}`);
function Card({
  title,
  subtitle,
  pattern = 'none',
  illustration,
  footer,
  children,
  style
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "af-card",
    style: style
  }, pattern !== 'none' && /*#__PURE__*/React.createElement("div", {
    className: `af-card__strip pattern-${pattern}`,
    style: {
      '--gingham-size': '16px'
    }
  }), illustration && /*#__PURE__*/React.createElement("img", {
    className: "af-card__illo",
    src: illustration,
    alt: ""
  }), /*#__PURE__*/React.createElement("div", {
    className: "af-card__body"
  }, title && /*#__PURE__*/React.createElement("h3", {
    className: "af-card__title"
  }, title), subtitle && /*#__PURE__*/React.createElement("p", {
    className: "af-card__subtitle"
  }, subtitle), children && /*#__PURE__*/React.createElement("div", {
    className: "af-card__children"
  }, children)), footer && /*#__PURE__*/React.createElement("div", {
    className: "af-card__footer"
  }, footer));
}
Object.assign(__ds_scope, { Card });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Card.jsx", error: String((e && e.message) || e) }); }

// components/display/Tabs.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-tabs-css', `
.af-tabs{display:inline-flex;gap:4px;background:var(--surface-cream);border-radius:var(--radius-pill);padding:4px;font-family:var(--font-body)}
.af-tabs__tab{border:none;cursor:pointer;background:transparent;height:32px;padding:0 16px;border-radius:var(--radius-pill);font:inherit;font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-soft);transition:background var(--duration-quick) var(--ease-soft),color var(--duration-quick) var(--ease-soft)}
.af-tabs__tab:hover{color:var(--text-body)}
.af-tabs__tab:focus-visible{outline:none;box-shadow:var(--ring-focus)}
.af-tabs__tab--active{background:var(--surface-card);color:var(--text-body);box-shadow:var(--shadow-card)}`);
function Tabs({
  items = [],
  activeId,
  onChange
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "af-tabs",
    role: "tablist"
  }, items.map(it => /*#__PURE__*/React.createElement("button", {
    key: it.id,
    type: "button",
    role: "tab",
    "aria-selected": it.id === activeId,
    className: `af-tabs__tab${it.id === activeId ? ' af-tabs__tab--active' : ''}`,
    onClick: () => onChange && onChange(it.id)
  }, it.label)));
}
Object.assign(__ds_scope, { Tabs });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Tabs.jsx", error: String((e && e.message) || e) }); }

// components/display/Tag.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-tag-css', `
.af-tag{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:var(--radius-pill);font-family:var(--font-body);font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-body)}
.af-tag--mint{background:var(--green-100)}.af-tag--blush{background:var(--pink-050)}.af-tag--sky{background:var(--aqua-200)}.af-tag--lilac{background:var(--lilac-050)}.af-tag--cream{background:var(--cream-100)}.af-tag--peach{background:var(--peach-050)}
.af-tag__x{border:none;background:none;cursor:pointer;font:inherit;color:var(--text-faint);padding:0;line-height:1;font-size:15px}
.af-tag__x:hover{color:var(--text-body)}`);
function Tag({
  color = 'mint',
  onRemove,
  children
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: `af-tag af-tag--${color}`
  }, children, onRemove && /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "af-tag__x",
    "aria-label": "remove",
    onClick: onRemove
  }, "\xD7"));
}
Object.assign(__ds_scope, { Tag });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/display/Tag.jsx", error: String((e && e.message) || e) }); }

// components/feedback/Dialog.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-dialog-css', `
.af-dialog__scrim{position:fixed;inset:0;background:rgba(65,75,54,.35);display:flex;align-items:center;justify-content:center;padding:24px;z-index:50}
.af-dialog{background:var(--surface-card);border-radius:var(--radius-xl);box-shadow:var(--shadow-float);max-width:420px;width:100%;padding:var(--space-6);font-family:var(--font-body);color:var(--text-body);position:relative;animation:af-dialog-in var(--duration-normal) var(--ease-bounce)}
@keyframes af-dialog-in{from{transform:scale(.92);opacity:0}to{transform:scale(1);opacity:1}}
.af-dialog__title{font-family:var(--font-display);font-weight:var(--weight-heading);font-size:var(--text-h3);margin:0 24px 8px 0}
.af-dialog__body{font-size:var(--text-body-md);line-height:var(--leading-body);color:var(--text-soft)}
.af-dialog__footer{display:flex;justify-content:flex-end;gap:var(--space-2);margin-top:var(--space-6)}
.af-dialog__close{position:absolute;top:16px;right:16px;border:none;background:var(--surface-cream);width:28px;height:28px;border-radius:50%;cursor:pointer;font-size:15px;color:var(--text-soft);line-height:1}
.af-dialog__close:hover{background:var(--peach-050);color:var(--text-body)}`);
function Dialog({
  open,
  onClose,
  title,
  footer,
  children
}) {
  if (!open) return null;
  return /*#__PURE__*/React.createElement("div", {
    className: "af-dialog__scrim",
    onClick: e => {
      if (e.target === e.currentTarget && onClose) onClose();
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "af-dialog",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": title
  }, onClose && /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "af-dialog__close",
    "aria-label": "close",
    onClick: onClose
  }, "\xD7"), title && /*#__PURE__*/React.createElement("h3", {
    className: "af-dialog__title"
  }, title), /*#__PURE__*/React.createElement("div", {
    className: "af-dialog__body"
  }, children), footer && /*#__PURE__*/React.createElement("div", {
    className: "af-dialog__footer"
  }, footer)));
}
Object.assign(__ds_scope, { Dialog });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/feedback/Dialog.jsx", error: String((e && e.message) || e) }); }

// components/feedback/Toast.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-toast-css', `
.af-toast{display:flex;align-items:flex-start;gap:12px;background:var(--surface-card);border:var(--border-card);border-radius:var(--radius-lg);box-shadow:var(--shadow-float);padding:14px 16px;font-family:var(--font-body);color:var(--text-body);max-width:360px}
.af-toast__icon{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;flex:none}
.af-toast--success .af-toast__icon{background:var(--status-success-soft);color:var(--green-500)}
.af-toast--info .af-toast__icon{background:var(--status-info-soft);color:var(--aqua-400)}
.af-toast--warning .af-toast__icon{background:var(--status-warning-soft);color:#a8834b}
.af-toast--danger .af-toast__icon{background:var(--status-danger-soft);color:var(--coral-400)}
.af-toast__title{font-weight:var(--weight-bold);font-size:var(--text-body-md);margin:0}
.af-toast__desc{font-size:var(--text-body-sm);color:var(--text-soft);margin:2px 0 0}
.af-toast__x{border:none;background:none;cursor:pointer;color:var(--text-faint);font-size:16px;padding:2px;line-height:1;margin-left:auto}
.af-toast__x:hover{color:var(--text-body)}`);
const glyphs = {
  success: '✓',
  info: 'i',
  warning: '!',
  danger: '!'
};
function Toast({
  tone = 'info',
  title,
  description,
  onDismiss
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: `af-toast af-toast--${tone}`,
    role: "status"
  }, /*#__PURE__*/React.createElement("span", {
    className: "af-toast__icon",
    "aria-hidden": "true"
  }, glyphs[tone]), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("p", {
    className: "af-toast__title"
  }, title), description && /*#__PURE__*/React.createElement("p", {
    className: "af-toast__desc"
  }, description)), onDismiss && /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "af-toast__x",
    "aria-label": "dismiss",
    onClick: onDismiss
  }, "\xD7"));
}
Object.assign(__ds_scope, { Toast });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/feedback/Toast.jsx", error: String((e && e.message) || e) }); }

// components/feedback/Tooltip.jsx
try { (() => {
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-tooltip-css', `
.af-tooltip{position:relative;display:inline-flex}
.af-tooltip__bubble{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%) translateY(4px);background:var(--ink-900);color:var(--cream-050);font-family:var(--font-body);font-size:var(--text-caption);font-weight:var(--weight-bold);padding:6px 10px;border-radius:var(--radius-sm);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity var(--duration-quick) var(--ease-soft),transform var(--duration-quick) var(--ease-bounce);z-index:40}
.af-tooltip__bubble::after{content:'';position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-top-color:var(--ink-900)}
.af-tooltip:hover .af-tooltip__bubble,.af-tooltip:focus-within .af-tooltip__bubble{opacity:1;transform:translateX(-50%) translateY(0)}`);
function Tooltip({
  label,
  children
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "af-tooltip"
  }, children, /*#__PURE__*/React.createElement("span", {
    className: "af-tooltip__bubble",
    role: "tooltip"
  }, label));
}
Object.assign(__ds_scope, { Tooltip });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/feedback/Tooltip.jsx", error: String((e && e.message) || e) }); }

// components/forms/Checkbox.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-check-css', `
.af-check{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-check--disabled{opacity:.5;cursor:not-allowed}
.af-check input{position:absolute;opacity:0;width:0;height:0}
.af-check__box{width:20px;height:20px;border-radius:7px;border:1.5px solid var(--sand-100);background:var(--surface-card);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:transparent;transition:background var(--duration-quick) var(--ease-bounce),border-color var(--duration-quick) var(--ease-soft)}
.af-check:hover:not(.af-check--disabled) .af-check__box{border-color:var(--green-300)}
.af-check input:checked+.af-check__box{background:var(--accent-primary);border-color:var(--accent-primary);color:var(--ink-900)}
.af-check input:focus-visible+.af-check__box{box-shadow:var(--ring-focus)}`);
function Checkbox({
  label,
  checked,
  onChange,
  disabled,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("label", {
    className: `af-check${disabled ? ' af-check--disabled' : ''}`
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "checkbox",
    checked: checked,
    onChange: onChange,
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "af-check__box",
    "aria-hidden": "true"
  }, "\u2713"), label && /*#__PURE__*/React.createElement("span", null, label));
}
Object.assign(__ds_scope, { Checkbox });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Checkbox.jsx", error: String((e && e.message) || e) }); }

// components/forms/Input.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-field-css', `
.af-field{display:flex;flex-direction:column;gap:6px;font-family:var(--font-body)}
.af-field__label{font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-body)}
.af-field__hint{font-size:var(--text-caption);color:var(--text-faint)}
.af-field__hint--error{color:var(--coral-400);font-weight:var(--weight-bold)}
.af-input{display:flex;align-items:center;gap:8px;background:var(--surface-card);border:var(--border-control);border-radius:var(--radius-pill);padding:0 16px;transition:border-color var(--duration-quick) var(--ease-soft),box-shadow var(--duration-quick) var(--ease-soft)}
.af-input:focus-within{border-color:var(--focus-ring);box-shadow:var(--ring-focus)}
.af-input--error{border-color:var(--coral-300)}
.af-input--disabled{background:var(--surface-cream);opacity:.6}
.af-input--sm{height:var(--control-h-sm)}.af-input--md{height:var(--control-h-md)}.af-input--lg{height:var(--control-h-lg)}
.af-input input{flex:1;min-width:0;border:none;outline:none;background:transparent;font:inherit;font-size:var(--text-body-md);color:var(--text-body)}
.af-input input::placeholder{color:var(--ink-300)}
.af-input__affix{color:var(--text-faint);font-size:var(--text-body-sm);display:inline-flex}`);
function Input({
  label,
  hint,
  error,
  size = 'md',
  prefix,
  suffix,
  disabled,
  id,
  ...rest
}) {
  const uid = React.useId(),
    inputId = id || uid;
  return /*#__PURE__*/React.createElement("label", {
    className: "af-field",
    htmlFor: inputId
  }, label && /*#__PURE__*/React.createElement("span", {
    className: "af-field__label"
  }, label), /*#__PURE__*/React.createElement("span", {
    className: `af-input af-input--${size}${error ? ' af-input--error' : ''}${disabled ? ' af-input--disabled' : ''}`
  }, prefix && /*#__PURE__*/React.createElement("span", {
    className: "af-input__affix"
  }, prefix), /*#__PURE__*/React.createElement("input", _extends({
    id: inputId,
    disabled: disabled
  }, rest)), suffix && /*#__PURE__*/React.createElement("span", {
    className: "af-input__affix"
  }, suffix)), (error || hint) && /*#__PURE__*/React.createElement("span", {
    className: `af-field__hint${error ? ' af-field__hint--error' : ''}`
  }, error || hint));
}
Object.assign(__ds_scope, { Input });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Input.jsx", error: String((e && e.message) || e) }); }

// components/forms/Radio.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-radio-css', `
.af-radio{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-radio--disabled{opacity:.5;cursor:not-allowed}
.af-radio input{position:absolute;opacity:0;width:0;height:0}
.af-radio__dot{width:20px;height:20px;border-radius:50%;border:1.5px solid var(--sand-100);background:var(--surface-card);display:inline-flex;align-items:center;justify-content:center;transition:border-color var(--duration-quick) var(--ease-soft)}
.af-radio__dot::after{content:'';width:10px;height:10px;border-radius:50%;background:var(--accent-primary);transform:scale(0);transition:transform var(--duration-quick) var(--ease-bounce)}
.af-radio:hover:not(.af-radio--disabled) .af-radio__dot{border-color:var(--green-300)}
.af-radio input:checked+.af-radio__dot{border-color:var(--accent-primary)}
.af-radio input:checked+.af-radio__dot::after{transform:scale(1)}
.af-radio input:focus-visible+.af-radio__dot{box-shadow:var(--ring-focus)}`);
function Radio({
  label,
  checked,
  onChange,
  name,
  value,
  disabled,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("label", {
    className: `af-radio${disabled ? ' af-radio--disabled' : ''}`
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "radio",
    name: name,
    value: value,
    checked: checked,
    onChange: onChange,
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "af-radio__dot",
    "aria-hidden": "true"
  }), label && /*#__PURE__*/React.createElement("span", null, label));
}
Object.assign(__ds_scope, { Radio });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Radio.jsx", error: String((e && e.message) || e) }); }

// components/forms/Select.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-field-css', `
.af-field{display:flex;flex-direction:column;gap:6px;font-family:var(--font-body)}
.af-field__label{font-size:var(--text-body-sm);font-weight:var(--weight-bold);color:var(--text-body)}
.af-field__hint{font-size:var(--text-caption);color:var(--text-faint)}
.af-field__hint--error{color:var(--coral-400);font-weight:var(--weight-bold)}
.af-input{display:flex;align-items:center;gap:8px;background:var(--surface-card);border:var(--border-control);border-radius:var(--radius-pill);padding:0 16px;transition:border-color var(--duration-quick) var(--ease-soft),box-shadow var(--duration-quick) var(--ease-soft)}
.af-input:focus-within{border-color:var(--focus-ring);box-shadow:var(--ring-focus)}
.af-input--error{border-color:var(--coral-300)}
.af-input--disabled{background:var(--surface-cream);opacity:.6}
.af-input--sm{height:var(--control-h-sm)}.af-input--md{height:var(--control-h-md)}.af-input--lg{height:var(--control-h-lg)}
.af-input input{flex:1;min-width:0;border:none;outline:none;background:transparent;font:inherit;font-size:var(--text-body-md);color:var(--text-body)}
.af-input input::placeholder{color:var(--ink-300)}
.af-input__affix{color:var(--text-faint);font-size:var(--text-body-sm);display:inline-flex}`);
css('af-select-css', `
.af-select{position:relative;display:flex;align-items:center;background:var(--surface-card);border:var(--border-control);border-radius:var(--radius-pill);transition:border-color var(--duration-quick) var(--ease-soft),box-shadow var(--duration-quick) var(--ease-soft)}
.af-select:focus-within{border-color:var(--focus-ring);box-shadow:var(--ring-focus)}
.af-select--disabled{background:var(--surface-cream);opacity:.6}
.af-select--sm{height:var(--control-h-sm)}.af-select--md{height:var(--control-h-md)}.af-select--lg{height:var(--control-h-lg)}
.af-select select{appearance:none;-webkit-appearance:none;width:100%;height:100%;border:none;outline:none;background:transparent;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body);padding:0 36px 0 16px;cursor:pointer}
.af-select__chev{position:absolute;right:14px;pointer-events:none;color:var(--text-faint);font-size:12px}`);
function Select({
  label,
  hint,
  error,
  size = 'md',
  options = [],
  disabled,
  id,
  ...rest
}) {
  const uid = React.useId(),
    selId = id || uid;
  return /*#__PURE__*/React.createElement("label", {
    className: "af-field",
    htmlFor: selId
  }, label && /*#__PURE__*/React.createElement("span", {
    className: "af-field__label"
  }, label), /*#__PURE__*/React.createElement("span", {
    className: `af-select af-select--${size}${disabled ? ' af-select--disabled' : ''}`
  }, /*#__PURE__*/React.createElement("select", _extends({
    id: selId,
    disabled: disabled
  }, rest), options.map(o => /*#__PURE__*/React.createElement("option", {
    key: o.value,
    value: o.value
  }, o.label))), /*#__PURE__*/React.createElement("span", {
    className: "af-select__chev"
  }, "\u25BC")), (error || hint) && /*#__PURE__*/React.createElement("span", {
    className: `af-field__hint${error ? ' af-field__hint--error' : ''}`
  }, error || hint));
}
Object.assign(__ds_scope, { Select });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Select.jsx", error: String((e && e.message) || e) }); }

// components/forms/Switch.jsx
try { (() => {
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
const css = (id, s) => {
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const t = document.createElement('style');
    t.id = id;
    t.textContent = s;
    document.head.appendChild(t);
  }
};
css('af-switch-css', `
.af-switch{display:inline-flex;align-items:center;gap:10px;cursor:pointer;font-family:var(--font-body);font-size:var(--text-body-md);color:var(--text-body)}
.af-switch--disabled{opacity:.5;cursor:not-allowed}
.af-switch input{position:absolute;opacity:0;width:0;height:0}
.af-switch__track{width:42px;height:24px;border-radius:var(--radius-pill);background:var(--sand-100);padding:3px;box-sizing:border-box;transition:background var(--duration-normal) var(--ease-soft);display:inline-flex}
.af-switch__thumb{width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(65,75,54,.25);transition:transform var(--duration-normal) var(--ease-bounce)}
.af-switch input:checked+.af-switch__track{background:var(--accent-primary)}
.af-switch input:checked+.af-switch__track .af-switch__thumb{transform:translateX(18px)}
.af-switch input:focus-visible+.af-switch__track{box-shadow:var(--ring-focus)}`);
function Switch({
  label,
  checked,
  onChange,
  disabled,
  ...rest
}) {
  return /*#__PURE__*/React.createElement("label", {
    className: `af-switch${disabled ? ' af-switch--disabled' : ''}`
  }, /*#__PURE__*/React.createElement("input", _extends({
    type: "checkbox",
    role: "switch",
    checked: checked,
    onChange: onChange,
    disabled: disabled
  }, rest)), /*#__PURE__*/React.createElement("span", {
    className: "af-switch__track",
    "aria-hidden": "true"
  }, /*#__PURE__*/React.createElement("span", {
    className: "af-switch__thumb"
  })), label && /*#__PURE__*/React.createElement("span", null, label));
}
Object.assign(__ds_scope, { Switch });
})(); } catch (e) { __ds_ns.__errors.push({ path: "components/forms/Switch.jsx", error: String((e && e.message) || e) }); }

__ds_ns.Button = __ds_scope.Button;

__ds_ns.IconButton = __ds_scope.IconButton;

__ds_ns.Badge = __ds_scope.Badge;

__ds_ns.Card = __ds_scope.Card;

__ds_ns.Tabs = __ds_scope.Tabs;

__ds_ns.Tag = __ds_scope.Tag;

__ds_ns.Dialog = __ds_scope.Dialog;

__ds_ns.Toast = __ds_scope.Toast;

__ds_ns.Tooltip = __ds_scope.Tooltip;

__ds_ns.Checkbox = __ds_scope.Checkbox;

__ds_ns.Input = __ds_scope.Input;

__ds_ns.Radio = __ds_scope.Radio;

__ds_ns.Select = __ds_scope.Select;

__ds_ns.Switch = __ds_scope.Switch;

})();

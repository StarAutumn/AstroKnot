// ============================================================
//  UI/tooltip.js — 全局主题化提示框（替代浏览器原生 title 提示）
// ============================================================
let _tipEl = null;
let _showTimer = null;
let _currentEl = null;

const SHOW_DELAY = 350;

function ensureTipEl() {
  if (_tipEl) return _tipEl;
  _tipEl = document.getElementById('appTooltip');
  if (!_tipEl) {
    _tipEl = document.createElement('div');
    _tipEl.id = 'appTooltip';
    document.body.appendChild(_tipEl);
  }
  return _tipEl;
}

// 还原原生 title 属性，避免丢失无障碍文案或其他代码读取
function restoreTitle(el) {
  if (!el) return;
  const restore = el.getAttribute('data-app-tooltip-restore');
  if (restore !== null) {
    if (!el.hasAttribute('title')) el.setAttribute('title', restore);
    el.removeAttribute('data-app-tooltip-restore');
  }
}

function hideTip() {
  if (_showTimer) {
    clearTimeout(_showTimer);
    _showTimer = null;
  }
  // 指针仍悬停在元素上时先不还原原生 title：否则点击按钮（菜单不关闭）后
  // 鼠标未移出、不会再有 mouseover，浏览器会弹出默认的原生提示框
  if (_currentEl) {
    let stillHovered = false;
    try { stillHovered = _currentEl.matches(':hover'); } catch (e) {}
    if (!stillHovered) restoreTitle(_currentEl);
  }
  _currentEl = null;
  if (_tipEl) _tipEl.classList.remove('show');
}

function positionTip(el) {
  if (!_tipEl) return;
  const rect = el.getBoundingClientRect();
  const tipRect = _tipEl.getBoundingClientRect();
  const winW = window.innerWidth;
  const winH = window.innerHeight;
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(6, Math.min(left, winW - tipRect.width - 6));
  let top = rect.top - tipRect.height - 8;
  if (top < 6) top = Math.min(rect.bottom + 8, winH - tipRect.height - 6);
  _tipEl.style.left = left + 'px';
  _tipEl.style.top = Math.max(6, top) + 'px';
}

function showTip(el, text) {
  const tip = ensureTipEl();
  tip.textContent = text;
  tip.classList.add('show');
  positionTip(el);
}

function getTipText(el) {
  if (!el) return '';
  const dt = el.getAttribute('data-tooltip');
  if (dt && dt.trim()) return dt.trim();
  const t = el.getAttribute('title');
  if (t && t.trim()) return t.trim();
  const r = el.getAttribute('data-app-tooltip-restore');
  if (r && r.trim()) return r.trim();
  return '';
}

function onMouseOver(e) {
  const target = e.target instanceof Element ? e.target : null;
  if (!target || target.closest('#appTooltip')) return;
  const el = target.closest('[data-tooltip], [title], [data-app-tooltip-restore]');
  if (!el) {
    hideTip();
    return;
  }
  if (el === _currentEl) return;
  hideTip();
  const text = getTipText(el);
  if (!text) return;
  // 暂存并移除原生 title，防止浏览器自带提示框同时弹出
  if (el.hasAttribute('title')) {
    el.setAttribute('data-app-tooltip-restore', el.getAttribute('title'));
    el.removeAttribute('title');
  }
  _currentEl = el;
  _showTimer = setTimeout(() => {
    _showTimer = null;
    if (_currentEl === el) showTip(el, text);
  }, SHOW_DELAY);
}

function onMouseOut(e) {
  const related = e.relatedTarget instanceof Node ? e.relatedTarget : null;
  if (_currentEl) {
    if (related && _currentEl.contains(related)) return;
    hideTip();
    return;
  }
  // 已 hideTip 但 title 暂未还原（点击后仍悬停）：离开元素时补还原
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  const el = target.closest('[data-app-tooltip-restore]');
  if (el && !(related && el.contains(related))) restoreTitle(el);
}

export function initGlobalTooltip() {
  if (window.__appTooltipInited) return;
  window.__appTooltipInited = true;
  ensureTipEl();
  document.addEventListener('mouseover', onMouseOver, true);
  // mousemove 兜底：元素在静止鼠标下出现/点击后继续悬停时不会再触发 mouseover
  document.addEventListener('mousemove', onMouseOver, true);
  document.addEventListener('mouseout', onMouseOut, true);
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('click', hideTip, true);
  document.addEventListener('wheel', hideTip, { capture: true, passive: true });
  document.addEventListener('scroll', hideTip, true);
  window.addEventListener('blur', hideTip);
}

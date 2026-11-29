// ============================================================
//  richEditor/core/annotations.js — 文字批注（高亮 + 便签条）
// ============================================================
//  选中文字 → 右键「添加批注」：选区套上半透明高亮 span
//  （data-annotation-id 唯一标识），旁边弹出便签条可输入文字；
//  点击高亮文字切换便签展开/折叠；双击便签进入编辑状态；
//  点击便签以外区域折叠；被批注文字滚出视口时便签消失。
//  便签内容（富文本 HTML）持久化在 span 的 data-note 属性中，
//  随节点内容保存/加载。
//  便签卡片挂在编辑器 body 内并标记 data-mce-bogus="all"：
//  不参与 getContent 序列化，但选区落在便签文字上时，
//  开始工具栏的字体/段落命令（字号/颜色/对齐/行距等）可直接生效。
// ============================================================

const ANNO_BG = 'rgba(255,213,79,0.30)'; // 批注高亮底色

let noteEl = null;
let noteContent = null;
let currentSpan = null; // 当前便签锚定的批注 span
let noteEditor = null;  // 便签操作对应的编辑器实例
let saveTimer = 0;
let lastToggleAt = 0;   // 双击高亮时吞掉第二次 toggle
let lastToggleSpan = null;

function setContentEditable(on) {
  if (noteContent) noteContent.setAttribute('contenteditable', on ? 'true' : 'false');
}

function ensureNote() {
  if (!noteEl) {
    noteEl = document.createElement('div');
    noteEl.id = 'tmceAnnotationNote';
    // bogus=all：序列化时整体剔除；contenteditable=false 容器避免头部/按钮进入编辑
    noteEl.setAttribute('data-mce-bogus', 'all');
    noteEl.setAttribute('contenteditable', 'false');
    noteEl.style.cssText =
      'position:fixed;z-index:10040;width:236px;display:none;' +
      'background:#16242f;border:1px solid #8a6d2f;border-radius:8px;' +
      'padding:8px;box-shadow:0 6px 24px rgba(0,0,0,0.65);box-sizing:border-box;';
    noteEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
      '<span style="color:#c9a45c;font-size:12px;font-weight:bold;">\uD83D\uDCDD \u6279\u6CE8</span>' +
      '<span style="display:flex;align-items:center;gap:7px;">' +
      '<span style="color:#5a8a9a;font-size:11px;">\u53CC\u51FB\u7F16\u8F91</span>' +
      '<span id="tmceAnnoDelete" title="\u5220\u9664\u6279\u6CE8" style="cursor:pointer;font-size:13px;color:#5a8a9a;padding:0 3px;border-radius:4px;transition:color .12s;">\uD83D\uDDD1\uFE0F</span>' +
      '</span></div>' +
      '<div class="tmce-anno-note-content" contenteditable="false" style="min-height:96px;max-height:260px;overflow:auto;' +
      'background:#0a1820;color:#dde;border:1px solid #1e3a44;border-radius:6px;padding:6px 8px;' +
      'font-size:13px;line-height:1.5;outline:none;word-break:break-word;"></div>';
    noteContent = noteEl.querySelector('.tmce-anno-note-content');

    // 输入防抖持久化
    noteContent.addEventListener('input', function () {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(persistNote, 400);
    });
    // 失焦：立即保存并退出编辑态
    noteContent.addEventListener('blur', function () {
      persistNote();
      setContentEditable(false);
    });
    // 双击进入编辑态
    noteContent.addEventListener('dblclick', function () {
      setContentEditable(true);
      noteContent.focus();
    });
    // 便签内按键不冒泡给编辑器快捷键层
    noteEl.addEventListener('keydown', function (e) { e.stopPropagation(); });
    // 删除批注按钮：解除高亮包裹（保留内部嵌套格式）并记入撤销栈
    // 用 pointerup 直接触发：触屏上 bogus 区域内的 tap 合成 click 会被 TinyMCE
    // 的非编辑区触摸处理吞掉（点击删除无反应的根因），pointer 事件不经过该链路
    const delBtn = noteEl.querySelector('#tmceAnnoDelete');
    delBtn.addEventListener('mouseenter', function () { this.style.color = '#e57373'; this.style.background = 'rgba(229,115,115,0.12)'; });
    delBtn.addEventListener('mouseleave', function () { this.style.color = '#5a8a9a'; this.style.background = ''; });
    delBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); });
    delBtn.addEventListener('pointerup', function (e) { e.preventDefault(); e.stopPropagation(); deleteAnnotation(); });
  }
  // 保证挂载在当前编辑器 body 内（Undo/Redo 恢复内容快照时可能被移出 DOM）
  const body = noteEditor ? noteEditor.getBody() : null;
  if (body && !body.contains(noteEl)) body.appendChild(noteEl);
}

function persistNote() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  if (currentSpan && currentSpan.isConnected && noteEl && noteEl.isConnected) {
    currentSpan.setAttribute('data-note', noteContent.innerHTML);
  }
}

function positionNote() {
  if (!currentSpan || !currentSpan.isConnected) { hideNote(); return; }
  const r = currentSpan.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) { hideNote(); return; }
  // 被批注文字完全滚出视口（上下左右任一方向）→ 便签消失
  if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
    hideNote();
    return;
  }
  const w = noteEl.offsetWidth || 236;
  const h = noteEl.offsetHeight || 140;
  let left = r.right + 10;
  if (left + w > window.innerWidth - 8) left = r.left - w - 10;
  if (left < 8) left = 8;
  let top = r.top - 4;
  if (top + h > window.innerHeight - 8) top = window.innerHeight - h - 8;
  if (top < 8) top = 8;
  noteEl.style.left = left + 'px';
  noteEl.style.top = top + 'px';
}

function hideNote() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  persistNote();
  if (noteEl) noteEl.style.display = 'none';
  setContentEditable(false);
  currentSpan = null;
}

// 展开便签；edit=true 直接进入编辑态（新建或无内容时）
function showNote(span, edit) {
  ensureNote();
  persistNote(); // 保存上一条
  currentSpan = span;
  noteContent.innerHTML = span.getAttribute('data-note') || '';
  setContentEditable(!!edit);
  noteEl.style.display = 'block';
  positionNote();
  if (edit) {
    noteContent.focus();
    const sel = window.getSelection();
    const rng = document.createRange();
    rng.selectNodeContents(noteContent);
    rng.collapse(false);
    sel.removeAllRanges();
    sel.addRange(rng);
  }
}

// ─── 创建批注：选区套高亮 span 并弹出便签（编辑态） ───
// fallbackRng：菜单打开时的选区快照；点击菜单项时实时选区可能已被折叠，
// 先恢复快照再套格式（无快照且选区折叠时静默返回）
export function createAnnotation(editor, fallbackRng) {
  try {
    noteEditor = editor;
    if (fallbackRng) {
      try { editor.selection.setRng(fallbackRng); } catch (err) { /* 快照失效则用实时选区 */ }
    }
    const selText = editor.selection.getContent({ format: 'text' });
    if (!selText || !selText.trim()) {
      console.warn('[批注] 无有效选区，取消创建');
      return;
    }
    const id = 'anno-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    editor.undoManager.transact(function () {
      editor.formatter.register('tmceAnnotation', {
        inline: 'span',
        classes: ['tmce-annotation'],
        attributes: { 'data-annotation-id': id },
        styles: { 'background-color': ANNO_BG }
      });
      editor.formatter.apply('tmceAnnotation');
    });
    const node = editor.selection.getNode();
    const span = node && node.closest ? node.closest('.tmce-annotation') : null;
    if (span) {
      showNote(span, true);
    } else {
      console.warn('[批注] 高亮 span 未找到，跳过便签显示');
    }
  } catch (err) {
    console.error('[批注] 创建失败:', err);
  }
}

// 删除当前批注：formatter 对跨段落/跨格式的选区会把同一次批注拆成多个
// 同 id 的 span，须按 data-annotation-id 全量解除，只解开锚定 span 会残留高亮
function deleteAnnotation() {
  const editor = noteEditor;
  if (!editor) return;
  if (!currentSpan || !currentSpan.isConnected) { hideNote(); return; }
  const annoId = currentSpan.getAttribute('data-annotation-id');
  hideNote();
  editor.undoManager.transact(function () {
    const body = editor.getBody();
    let targets;
    try {
      targets = annoId ? Array.from(body.querySelectorAll('span.tmce-annotation[data-annotation-id="' + annoId + '"]')) : [currentSpan];
    } catch (err) {
      targets = [currentSpan];
    }
    for (const span of targets) {
      const parent = span.parentNode;
      if (!parent) continue;
      while (span.firstChild) parent.insertBefore(span.firstChild, span);
      if (span.parentNode === parent) parent.removeChild(span);
    }
  });
}

// ─── 事件绑定：点击高亮切换展开/折叠、点击外部折叠、滚动重定位 ───
export function setupAnnotations(editor) {
  if (!editor) return;
  noteEditor = editor;
  const body = editor.getBody();
  if (!body) return;
  ensureNote();
  const doc = body.ownerDocument;
  if (!doc) return;

  doc.addEventListener('click', function (e) {
    const span = e.target && e.target.closest ? e.target.closest('.tmce-annotation') : null;
    if (!span || !body.contains(span)) return;
    // 双击高亮会连触发两次 click：350ms 内同目标的第二次吞掉，避免闪动
    const now = Date.now();
    if (span === lastToggleSpan && now - lastToggleAt < 350) return;
    lastToggleAt = now;
    lastToggleSpan = span;
    if (currentSpan === span && noteEl.style.display === 'block') {
      hideNote();
    } else {
      const noteHtml = span.getAttribute('data-note') || '';
      const hasText = noteHtml.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;
      showNote(span, !hasText);
    }
  }, true);

  // 点击编辑区正文（便签/高亮以外）→ 折叠便签。
  // 工具栏及其所有下拉面板/弹窗（原生 .tox-*、自绘色板/下划线/渐变/字距面板、
  // 段落间距弹窗等）都挂在编辑器 body 之外，"仅正文内点击才折叠"天然豁免它们，
  // 无需逐个枚举；样式修改流程中便签保持展开。
  doc.addEventListener('mousedown', function (e) {
    if (!currentSpan || noteEl.style.display !== 'block') return;
    if (noteEl.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.tmce-annotation')) return;
    if (!body.contains(e.target)) return;
    hideNote();
  }, true);

  // 滚动/窗口尺寸变化时重定位
  const reposition = function () {
    if (currentSpan && noteEl.style.display === 'block') positionNote();
  };
  doc.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition);

  // 工具栏命令作用于便签文字时（编辑态），同步富文本内容到 data-note
  editor.on('ExecCommand', function () {
    if (!currentSpan || noteEl.style.display !== 'block') return;
    if (noteContent.getAttribute('contenteditable') !== 'true') return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(persistNote, 300);
  });

  // Undo/Redo 恢复内容快照时便签节点可能被移出 body，重新挂载并校正位置
  editor.on('Undo Redo', function () {
    if (!currentSpan) return;
    ensureNote();
    if (noteEl.style.display === 'block') positionNote();
  });
}

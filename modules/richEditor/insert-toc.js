// ============================================================
// insert-toc.js — 右键将选中文字添加到右侧目录栏
// ============================================================

import { renumberAllHeadings } from './lists.js';
import { getStylesForLevel } from './heading-templates.js';
import { insertTinyImage } from './images-files.js';
import { createAnnotation } from './core/annotations.js';

let _ctxMenuEl = null;

// ─── 右键菜单 ───

export function showTocContextMenu(editor, x, y) {
  hideTocContextMenu();

  var rng = editor.selection.getRng();
  var hasSelection = !rng.collapsed;

  // 选区几何快照（getRng 是活引用，必须 cloneRange）：点击菜单项时若选区已被
  // 折叠（inline 编辑器浮层交互时序），「添加批注」可据此恢复选区再套格式
  var selRngSnap = hasSelection ? rng.cloneRange() : null;

  // 右键时选区完好：快照选中内容，供 execCommand('copy') 失败时降级写入剪贴板
  var selHtmlSnap = hasSelection ? editor.selection.getContent({ format: 'html' }) : '';
  var selTextSnap = hasSelection ? editor.selection.getContent({ format: 'text' }) : '';

  _ctxMenuEl = document.createElement('div');
  _ctxMenuEl.id = 'tmceTocCtxMenu';

  var items = [];

  // 复制 / 粘贴 — 常用操作置顶
  if (hasSelection) {
    items.push('<div data-action="copy">\uD83D\uDCCB \u590D\u5236</div>');
  }
  items.push('<div data-action="paste">\uD83D\uDCE5 \u7C98\u8D34</div>');
  items.push('<div class="tmce-ctx-sep"></div>');

  if (hasSelection) {
    items.push('<div data-action="annotate">\uD83D\uDCDD \u6DFB\u52A0\u6279\u6CE8</div>');
    // 有选中文字 → 弹出标题级别子菜单
    var levels = [
      { text: '\u6807\u9898 1', level: 1 },
      { text: '\u6807\u9898 2', level: 2 },
      { text: '\u6807\u9898 3', level: 3 },
      { text: '\u6807\u9898 4', level: 4 },
      { text: '\u6807\u9898 5', level: 5 },
      { text: '\u6807\u9898 6', level: 6 }
    ];
    items.push('<div class="tmce-ctx-label">\u63D2\u5165\u76EE\u5F55 (\u4F5C\u4E3A)</div>');
    levels.forEach(function (lv) {
      items.push('<div data-action="toc-' + lv.level + '">\u2514 ' + lv.text + '</div>');
    });
  } else {
    // 没选中 → 提示
    items.push('<div class="tmce-ctx-label">\u63D2\u5165\u76EE\u5F55</div>');
    items.push('<div class="tmce-ctx-disabled">\u8BF7\u5148\u9009\u4E2D\u6587\u5B57</div>');
  }

  // 重新编号 — 始终可用
  items.push('<div class="tmce-ctx-sep"></div>');
  items.push('<div data-action="renumber">\uD83D\uDD04 \u91CD\u65B0\u7F16\u53F7\u6240\u6709\u6807\u9898</div>');

  _ctxMenuEl.innerHTML = items.join('');

  // 阻止 mousedown 默认行为：避免点击菜单项时浏览器折叠编辑区选区（inline 模式下复制/粘贴依赖选区）
  _ctxMenuEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
  _ctxMenuEl.style.cssText =
    'position:fixed;z-index:10010;background:#0d1f2b;border:1px solid #2c6e7e;border-radius:8px;' +
    'padding:4px 0;min-width:170px;box-shadow:0 4px 20px rgba(0,0,0,0.7);' +
    'left:' + x + 'px;top:' + y + 'px;';

  // 样式
  var labels = _ctxMenuEl.querySelectorAll('.tmce-ctx-label');
  labels.forEach(function (el) {
    el.style.cssText = 'padding:4px 14px;color:#5a8a9a;font-size:11px;white-space:nowrap;';
  });
  var disabled = _ctxMenuEl.querySelectorAll('.tmce-ctx-disabled');
  disabled.forEach(function (el) {
    el.style.cssText = 'padding:7px 14px;color:#4a5a6a;font-size:12px;white-space:nowrap;font-style:italic;';
  });
  var seps = _ctxMenuEl.querySelectorAll('.tmce-ctx-sep');
  seps.forEach(function (el) {
    el.style.cssText = 'border-top:1px solid #1e3a44;margin:4px 0;';
  });

  var actionItems = _ctxMenuEl.querySelectorAll('[data-action]');
  actionItems.forEach(function (el) {
    el.style.cssText = 'padding:7px 14px 7px 20px;color:#ccd;cursor:pointer;font-size:13px;white-space:nowrap;transition:background .12s;';
    el.addEventListener('mouseenter', function () {
      this.style.background = '#2c6e7e';
      this.style.color = '#fff';
    });
    el.addEventListener('mouseleave', function () {
      this.style.background = '';
      this.style.color = '#ccd';
    });
    el.addEventListener('click', function () {
      var action = el.getAttribute('data-action');
      hideTocContextMenu();
      if (action && action.startsWith('toc-')) {
        var level = parseInt(action.split('-')[1]);
        var selText = editor.selection.getContent({ format: 'text' }).trim();
        if (selText) {
          addToToc(editor, selText, level);
        }
      } else if (action === 'copy') {
        copySelection(editor, selHtmlSnap, selTextSnap);
      } else if (action === 'paste') {
        pasteFromClipboard(editor);
      } else if (action === 'annotate') {
        createAnnotation(editor, selRngSnap);
      } else if (action === 'renumber') {
        renumberAllHeadings(editor, true);  // 手动触发：强制编号（可为从未编号的文档启用）并进撤销栈
      }
    });
  });

  document.body.appendChild(_ctxMenuEl);

  // 点击其他地方关闭
  var close = function (e) {
    if (_ctxMenuEl && !_ctxMenuEl.contains(e.target)) {
      hideTocContextMenu();
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', escClose, true);
    }
  };
  var escClose = function (e) {
    if (e.key === 'Escape') {
      hideTocContextMenu();
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', escClose, true);
    }
  };
  setTimeout(function () {
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', escClose, true);
  }, 0);
}

export function hideTocContextMenu() {
  if (_ctxMenuEl) {
    _ctxMenuEl.remove();
    _ctxMenuEl = null;
  }
}

// ─── 核心：将选中文字转为标题 → 自动出现在右侧目录栏 ───

// 扫描编辑区内所有现有 h1-h6，计算新标题的层级编号
function _detectNextNumber(editor, level) {
  var body = editor.getBody();
  if (!body) return '1';

  var allH = body.querySelectorAll('h1,h2,h3,h4,h5,h6');
  var counters = [0, 0, 0, 0, 0, 0];

  // 遍历所有现有标题，推进计数器
  allH.forEach(function (el) {
    var lv = parseInt(el.tagName.substring(1));
    counters[lv - 1]++;
    for (var i = lv; i < 6; i++) counters[i] = 0;
  });

  // 新标题在当前层级递增，更深层级归零
  counters[level - 1]++;
  for (var i = level; i < 6; i++) counters[i] = 0;

  return counters.slice(0, level).join('.');
}

function addToToc(editor, text, level) {
  if (!text) return;

  var tagName = 'h' + level;

  editor.undoManager.transact(function () {
    // 删除选中内容
    editor.execCommand('Delete');

    // 生成唯一 ID（右侧 toc 导航需要）
    var id = 'toc-h-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);

    // 自动检测编号
    var num = _detectNextNumber(editor, level);

    var safeText = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // 读取当前模板中对应级别的内联样式
    var tplStyles = getStylesForLevel(level);
    var styleParts = [];
    Object.keys(tplStyles).forEach(function (prop) {
      styleParts.push(prop + ':' + tplStyles[prop]);
    });
    var styleAttr = styleParts.length > 0 ? ' style="' + styleParts.join(';') + '"' : '';

    var html = '<' + tagName + ' id="' + id + '" data-toc-title="' + safeText + '"' + styleAttr + '>' +
      '<span class="toc-num" contenteditable="false">' + num + '</span> ' +
      safeText +
      '</' + tagName + '>';

    editor.insertContent(html);
  });

  // 右侧目录栏的 NodeChange 监听会自动刷新，无需手动调用
}

// ─── 复制：优先原生 execCommand（选区保真写入剪贴板 HTML+纯文本），失败降级 Async Clipboard API ───

function copySelection(editor, selHtmlSnap, selTextSnap) {
  var ok = false;
  try { ok = editor.getDoc().execCommand('copy'); } catch (err) { ok = false; }
  if (ok || !selTextSnap) return;
  try {
    if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
      navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([selTextSnap], { type: 'text/plain' }),
        'text/html': new Blob([selHtmlSnap], { type: 'text/html' })
      })]).catch(function () {});
    } else if (navigator.clipboard.writeText) {
      navigator.clipboard.writeText(selTextSnap).catch(function () {});
    }
  } catch (err) { /* 剪贴板不可用时静默 */ }
}

// ─── 粘贴：截图（纯位图）走应用图片管线；Electron 下原生 execCommand 走 TinyMCE 粘贴管线；浏览器降级 Async Clipboard ───

function pasteFromClipboard(editor) {
  editor.focus();
  if (!(navigator.clipboard && navigator.clipboard.read)) {
    pasteViaCommandOrText(editor, null);
    return;
  }
  navigator.clipboard.read().then(function (clipItems) {
    // 纯位图（无 text/html、text/plain）→ 截图：TinyMCE paste_data_images:false 会剥离截图，
    // execCommand('paste') 路径贴不出图，需直接走应用图片管线（insertTinyImage）
    var items = clipItems || [];
    var imageOnly = items.length > 0 && items.every(function (item) {
      var types = item.types || [];
      return types.indexOf('text/html') === -1 && types.indexOf('text/plain') === -1 &&
        types.some(function (t) { return t.indexOf('image/') === 0; });
    });
    if (imageOnly) {
      pasteImageItems(items);
    } else {
      pasteViaCommandOrText(editor, items);
    }
  }).catch(function () {
    pasteViaCommandOrText(editor, null);
  });
}

// 剪贴板纯位图 → 转为 File 复用应用的图片插入管线（可缩放 wrapper + 右键菜单）
function pasteImageItems(items) {
  for (var i = 0; i < items.length; i++) {
    var types = items[i].types || [];
    for (var j = 0; j < types.length; j++) {
      if (types[j].indexOf('image/') === 0) {
        (function (item, type) {
          item.getType(type).then(function (blob) {
            var ext = (type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png';
            insertTinyImage(new File([blob], 'paste.' + ext, { type: type }));
          }).catch(function () {});
        })(items[i], types[j]);
        return;
      }
    }
  }
}

function pasteViaCommandOrText(editor, clipItems) {
  var ok = false;
  try { ok = editor.getDoc().execCommand('paste'); } catch (err) { ok = false; }
  if (ok) return;

  if (!navigator.clipboard) return;
  var insert = function (html, text) {
    if (!html && !text) return;
    editor.undoManager.transact(function () {
      editor.execCommand('mceInsertClipboardContent', false, { html: html || undefined, text: text || undefined });
    });
  };
  var readTextFallback = function () {
    if (navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (t) { insert('', t); }).catch(function () {});
    }
  };
  var readItems = function (items) {
    if (!items || items.length === 0) { readTextFallback(); return; }
    var html = '', text = '';
    Promise.all(items.map(function (item) {
      var jobs = [];
      if (item.types.indexOf('text/html') !== -1) {
        jobs.push(item.getType('text/html').then(function (b) { return b.text(); })
          .then(function (s) { if (!html) html = s; }).catch(function () {}));
      }
      if (item.types.indexOf('text/plain') !== -1) {
        jobs.push(item.getType('text/plain').then(function (b) { return b.text(); })
          .then(function (s) { if (!text) text = s; }).catch(function () {}));
      }
      return Promise.all(jobs);
    })).then(function () {
      if (html || text) { insert(html, text); return; }
      readTextFallback();
    }).catch(readTextFallback);
  };
  if (clipItems) {
    readItems(clipItems);
  } else if (navigator.clipboard.read) {
    navigator.clipboard.read().then(readItems).catch(readTextFallback);
  } else if (navigator.clipboard.readText) {
    readTextFallback();
  }
}

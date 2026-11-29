// ============================================================
//  richEditor/core/table-resize.js — 表格列宽/行高拖拽调整
// ============================================================
//  TinyMCE 7.x 开源版移除了表格拖拽把手（6.x 的 ephemeral resize bars，
//  本地 lib 为主库+插件原版字节级核对确认），这里在应用层补齐：
//  悬停单元格边缘显示拖拽条，拖动实时调整列宽/行高，结束记入撤销栈。
//  列宽写入 colgroup <col>（TinyMCE 7 新建表格自带 colgroup）；
//  无 colgroup 的旧表格退化为写首行单元格宽度。
//  拖动前把表格宽度从 100% 冻结为像素值并启用 fixed 布局，
//  避免与全局 table{width:100%} 样式争抢。
// ============================================================

let colBar = null;
let rowBar = null;
let hoverCtx = null;   // 悬停命中的边界上下文（pointerdown 时取用）
let activeDrag = null; // 拖拽进行中的上下文
let pendingFrame = 0;

const EDGE = 5;    // 边缘命中半径（px）
const MIN_W = 24;  // 最小列宽（px）
const MIN_H = 20;  // 最小行高（px）
const BAR_Z = 10030;

function ensureBars() {
  if (colBar) return;
  colBar = document.createElement('div');
  colBar.style.cssText = 'position:fixed;z-index:' + BAR_Z + ';width:7px;margin-left:-4px;cursor:col-resize;display:none;background:rgba(44,110,126,0.85);border-radius:3px;touch-action:none;';
  document.body.appendChild(colBar);
  rowBar = document.createElement('div');
  rowBar.style.cssText = 'position:fixed;z-index:' + BAR_Z + ';height:7px;margin-top:-4px;cursor:row-resize;display:none;background:rgba(44,110,126,0.85);border-radius:3px;touch-action:none;';
  document.body.appendChild(rowBar);
  bindBarDrag(colBar, 'col');
  bindBarDrag(rowBar, 'row');
}

function hideBars() {
  if (colBar) colBar.style.display = 'none';
  if (rowBar) rowBar.style.display = 'none';
}

// 单元格在列维度上占据的 [startIdx, endIdx)（累计 colspan，兼容合并单元格）
function cellColRange(td) {
  const row = td.parentElement;
  let start = 0;
  for (const cell of row.cells) {
    if (cell === td) return [start, start + (cell.colSpan || 1)];
    start += cell.colSpan || 1;
  }
  return null;
}

function tableColCount(table) {
  const cg = table.querySelector('colgroup');
  if (cg && cg.children.length) return cg.children.length;
  const firstRow = table.rows[0];
  if (!firstRow) return 0;
  let n = 0;
  for (const cell of firstRow.cells) n += cell.colSpan || 1;
  return n;
}

// 读取第 k 列当前宽度：一律以首行覆盖单元格的实测渲染宽度为准。
// 不能解析 col.style.width：TinyMCE 7 建表写入的是百分比（如 25%），
// parseFloat 会截成 25 被当 25px 误用，冻结后剩余宽度被按比例摊到所有列，
// 造成拖 A 列时左侧分隔线跟着移动。<col> 无渲染盒，无法直接 rect 量取。
function getColWidth(table, k) {
  const firstRow = table.rows[0];
  if (!firstRow) return 0;
  let idx = 0;
  for (const cell of firstRow.cells) {
    const span = cell.colSpan || 1;
    if (k >= idx && k < idx + span) {
      return cell.getBoundingClientRect().width / span;
    }
    idx += span;
  }
  return 0;
}

// 写入第 k 列宽度
function setColWidth(table, k, w) {
  const cg = table.querySelector('colgroup');
  if (cg && cg.children[k]) {
    cg.children[k].style.width = w + 'px';
    return;
  }
  const firstRow = table.rows[0];
  if (!firstRow) return;
  let idx = 0;
  for (const cell of firstRow.cells) {
    const span = cell.colSpan || 1;
    if (k >= idx && k < idx + span) {
      if (span === 1) cell.style.width = w + 'px';
      break;
    }
    idx += span;
  }
}

// 首次拖动冻结表格：全部列宽物化为 px + fixed 布局 + 表宽转 px
function freezeTableWidth(table) {
  if (table.style.width && table.style.tableLayout === 'fixed') return;
  const total = tableColCount(table);
  const widths = [];
  for (let k = 0; k < total; k++) widths.push(getColWidth(table, k));
  table.style.tableLayout = 'fixed';
  table.style.width = table.getBoundingClientRect().width + 'px';
  for (let k = 0; k < total; k++) {
    if (widths[k]) setColWidth(table, k, widths[k]);
  }
}

function bindBarDrag(bar, type) {
  bar.addEventListener('pointerdown', function (e) {
    if (!hoverCtx) return;
    e.preventDefault();
    e.stopPropagation();
    const ctx = hoverCtx;
    const editor = ctx.editor;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    try { editor.undoManager.beforeChange(); } catch (err) { /* 撤销钩子失败可忽略 */ }
    try { bar.setPointerCapture(e.pointerId); } catch (err) { /* 捕获失败退化为普通监听 */ }

    const onMove = function (ev) {
      if (type === 'col') {
        const dx = ev.clientX - startX;
        if (Math.abs(dx) < 1) return;
        moved = true;
        freezeTableWidth(ctx.table);
        const k = ctx.boundary;
        if (k >= ctx.totalCols) {
          // 最后一列右缘：只改该列并扩表
          const w = Math.max(MIN_W, ctx.leftW + dx);
          setColWidth(ctx.table, k - 1, w);
          ctx.table.style.width = (ctx.tableW + (w - ctx.leftW)) + 'px';
        } else {
          const newLeft = Math.max(MIN_W, ctx.leftW + dx);
          const delta = newLeft - ctx.leftW;
          const newRight = Math.max(MIN_W, ctx.rightW - delta);
          setColWidth(ctx.table, k - 1, newLeft);
          setColWidth(ctx.table, k, newRight);
        }
      } else {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) < 1) return;
        moved = true;
        ctx.tr.style.height = Math.max(MIN_H, ctx.rowH + dy) + 'px';
      }
    };
    const onUp = function () {
      bar.removeEventListener('pointermove', onMove);
      activeDrag = null;
      hideBars();
      if (moved && editor.undoManager) {
        try { editor.undoManager.add(); } catch (err) { /* 撤销记录失败可忽略 */ }
      }
    };
    bar.addEventListener('pointermove', onMove);
    bar.addEventListener('pointerup', onUp, { once: true });
    bar.addEventListener('pointercancel', onUp, { once: true });
  });
}

export function setupTableResize(editor) {
  if (!editor) return;
  const body = editor.getBody();
  if (!body) return;
  ensureBars();
  const doc = body.ownerDocument;
  if (!doc) return;

  const onMouseMove = function (e) {
    if (activeDrag) return;
    if (e.target === colBar || e.target === rowBar) return; // 悬停在拖拽条上保持现状
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(function () {
      pendingFrame = 0;
      if (activeDrag) return;
      const target = e.target;
      const td = target && target.closest ? target.closest('td,th') : null;
      if (!td || !body.contains(td) || td.closest('[contenteditable="false"]')) { hoverCtx = null; hideBars(); return; }
      const table = td.closest('table');
      if (!table || !body.contains(table)) { hoverCtx = null; hideBars(); return; }
      const cellRect = td.getBoundingClientRect();
      const tableRect = table.getBoundingClientRect();
      const range = cellColRange(td);
      const x = e.clientX, y = e.clientY;

      // 列边界：右缘 → 该单元格结束列；左缘 → 该单元格起始列（首列除外）
      let boundary = null, barX = null;
      if (range && x > cellRect.right - EDGE && x < cellRect.right + EDGE) {
        boundary = range[1]; barX = cellRect.right;
      } else if (range && range[0] > 0 && x > cellRect.left - EDGE && x < cellRect.left + EDGE) {
        boundary = range[0]; barX = cellRect.left;
      }
      if (boundary !== null) {
        const totalCols = tableColCount(table);
        colBar.style.display = 'block';
        colBar.style.left = barX + 'px';
        colBar.style.top = tableRect.top + 'px';
        colBar.style.height = tableRect.height + 'px';
        rowBar.style.display = 'none';
        hoverCtx = {
          editor: editor, type: 'col', table: table, boundary: boundary,
          totalCols: totalCols,
          leftW: getColWidth(table, boundary - 1),
          rightW: boundary < totalCols ? getColWidth(table, boundary) : 0,
          tableW: tableRect.width
        };
        return;
      }

      // 行底缘 → 调整该行行高
      if (y > cellRect.bottom - EDGE && y < cellRect.bottom + EDGE) {
        rowBar.style.display = 'block';
        rowBar.style.left = tableRect.left + 'px';
        rowBar.style.top = cellRect.bottom + 'px';
        rowBar.style.width = tableRect.width + 'px';
        colBar.style.display = 'none';
        hoverCtx = {
          editor: editor, type: 'row', table: table,
          tr: td.parentElement,
          rowH: td.parentElement.getBoundingClientRect().height
        };
        return;
      }

      hoverCtx = null;
      hideBars();
    });
  };

  const onMouseLeave = function () {
    if (!activeDrag) { hoverCtx = null; hideBars(); }
  };
  const onScroll = function () {
    if (!activeDrag) hideBars();
  };

  doc.addEventListener('mousemove', onMouseMove);
  doc.addEventListener('mouseleave', onMouseLeave);
  doc.addEventListener('scroll', onScroll, true);

  // ---- 触屏支持 ----
  // 长按单元格（400ms）→ 桥接 touch→mouse：TinyMCE 的单元格拖选由鼠标事件流驱动，
  // 触屏 touchmove 不产生 mousemove，需合成分发（elementFromPoint 定位目标单元格）。
  // 激活时临时关闭正文文本选择，避免原生长按选字与单元格选区叠加。
  let touchSelCtx = null;
  const bridgeMouse = function (type, x, y) {
    const targetEl = type === 'mousedown' ? touchSelCtx.startTd : (document.elementFromPoint(x, y) || touchSelCtx.startTd);
    targetEl.dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, view: window,
      clientX: x, clientY: y, button: 0
    }));
  };

  body.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    const td = e.target.closest ? e.target.closest('td,th') : null;
    if (!td || !body.contains(td)) return;
    const t = e.touches[0];
    touchSelCtx = {
      startX: t.clientX, startY: t.clientY, startTd: td, active: false,
      timer: setTimeout(function () {
        if (!touchSelCtx) return;
        touchSelCtx.active = true;
        body.style.webkitUserSelect = 'none';
        bridgeMouse('mousedown', touchSelCtx.startX, touchSelCtx.startY);
      }, 400)
    };
  }, { passive: true });

  body.addEventListener('touchmove', function (e) {
    if (!touchSelCtx) return;
    const t = e.touches[0];
    const dx = t.clientX - touchSelCtx.startX;
    const dy = t.clientY - touchSelCtx.startY;
    if (!touchSelCtx.active) {
      if (dx * dx + dy * dy > 144) {  // 移动超 12px → 判定为滚动，放弃长按拖选
        clearTimeout(touchSelCtx.timer);
        touchSelCtx = null;
      }
      return;
    }
    e.preventDefault();  // 拖选模式下阻止页面滚动
    bridgeMouse('mousemove', t.clientX, t.clientY);
  }, { passive: false });

  const finishTouchSel = function (x, y) {
    if (!touchSelCtx) return;
    if (touchSelCtx.active) {
      bridgeMouse('mouseup', x, y);
      body.style.webkitUserSelect = '';
    }
    clearTimeout(touchSelCtx.timer);
    touchSelCtx = null;
  };
  body.addEventListener('touchend', function (e) {
    if (!touchSelCtx) return;
    const t = e.changedTouches[0];
    finishTouchSel(t ? t.clientX : touchSelCtx.startX, t ? t.clientY : touchSelCtx.startY);
  }, { passive: true });
  body.addEventListener('touchcancel', function () {
    finishTouchSel(touchSelCtx ? touchSelCtx.startX : 0, touchSelCtx ? touchSelCtx.startY : 0);
  }, { passive: true });
}

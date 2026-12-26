// ============================================================
//  richEditor/editor-events.js — 编辑器事件绑定（初始化后）
// ============================================================

import { state } from '../shared-state.js';
import { appState } from '../../module0_AppState.js';
import { switchProjectWithTransition } from '../../VisualComponents/projectTransition.js';
import { resolveLinkedProject } from '../../TreeData/index.js';
import { toolbarDock, ckContainer } from '../dom-refs.js';
import { showTinyImageContextMenu, showFileLinkContextMenu, insertTinyFileFromFile, insertTinyImage } from '../images-files.js';
import { syncLineNumbersDebounced } from './code-blocks.js';
import { addLineNumbersToPreBlocks } from './code-blocks.js';
import { openTinyMceCodeEditor } from './code-blocks.js';
import { setEditingFormulaImg } from '../utils.js';
import { bindOverlayEvents } from './overlay/index.js';
import { injectMenuBar, injectToggleButton } from './toolbar-layout.js';
import { bindWordCount } from '../word-count.js';
import { showTocContextMenu } from '../insert-toc.js';
import { setupTableResize } from './table-resize.js';
import { setupAnnotations } from './annotations.js';

export function bindEditorPostInit(editors) {
    state.tinyEditor = editors[0];

    bindOverlayEvents();
    bindWordCount();
    setupTableResize(state.tinyEditor);
    setupAnnotations(state.tinyEditor);

    let body = state.tinyEditor.getBody();
    if (body) {
      let editorDoc = body.ownerDocument;
      if (editorDoc) {
        editorDoc.addEventListener('contextmenu', function (e) {
          if (!body.contains(e.target)) return;
          // 内嵌脑图块：右键菜单由块内 canvas 自绘（capture 阶段先于块内监听，这里直接放行）
          if (e.target.closest && e.target.closest('.mindmap-embed')) return;
          let overlayImg = e.target.closest('.oly-img-item');
          if (overlayImg) return;
          let wrapper = e.target.closest('.tmce-resizable-image-wrapper');
          if (wrapper) {
            e.preventDefault();
            e.stopImmediatePropagation();
            showTinyImageContextMenu(wrapper, e);
            return;
          }
          let fileLink = e.target.closest('.file-link');
          if (fileLink) {
            e.preventDefault();
            e.stopImmediatePropagation();
            showFileLinkContextMenu(fileLink, e);
            return;
          }
          // 表格：放行给 TinyMCE table 插件原生右键菜单（单元格属性/行列操作/合并拆分单元格）
          if (e.target.closest && e.target.closest('table')) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          showTocContextMenu(state.tinyEditor, e.clientX, e.clientY);
          return;
        }, true);

        // ---- Ctrl+V 截图支持：剪贴板纯位图时走应用图片管线 ----
        // TinyMCE paste_data_images:false 会剥离截图类 data-URI 图片；这里在 capture 阶段
        // 先拦截：剪贴板只有位图（无文字内容）时直接经 insertTinyImage 插图，其余放行给 TinyMCE 管线
        editorDoc.addEventListener('paste', function (e) {
          if (!body.contains(e.target)) return;
          // 内嵌脑图块：内部自行处理粘贴（capture 阶段先于块内监听，这里直接放行）
          if (e.target.closest && e.target.closest('.mindmap-embed')) return;
          let cd = e.clipboardData;
          if (!cd) return;
          let types = Array.from(cd.types || []);
          let plain = '';
          try { plain = types.indexOf('text/plain') !== -1 ? cd.getData('text/plain') : ''; } catch (err) { plain = ''; }
          if (plain && plain.trim()) return;  // 有文字 → 交给 TinyMCE 粘贴管线
          let imgFiles = [];
          for (let i = 0; i < cd.items.length; i++) {
            let it = cd.items[i];
            if (it.kind === 'file' && it.type && it.type.indexOf('image/') === 0) {
              let f = it.getAsFile();
              if (f) imgFiles.push(f);
            }
          }
          if (imgFiles.length === 0) return;  // 无位图 → 原行为
          e.preventDefault();
          e.stopImmediatePropagation();
          for (const f of imgFiles) {
            insertTinyImage(f);
          }
        }, true);
      }

      let observer = new MutationObserver(function () {
        syncLineNumbersDebounced(state.tinyEditor);
      });
      observer.observe(body, {
        childList: true,
        subtree: true
      });

      // ---- 外部文件拖入编辑区 → 自动变成文件按钮 ----
      // 使用捕获阶段确保自定义处理器在 TinyMCE 默认处理之前执行
      body.addEventListener('dragover', function (e) {
        if (!e.dataTransfer || !e.dataTransfer.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        e.dataTransfer.dropEffect = 'copy';
        body.classList.add('tmce-drag-over');
      }, true);

      body.addEventListener('dragleave', function (e) {
        if (!body.contains(e.relatedTarget)) {
          body.classList.remove('tmce-drag-over');
        }
      }, true);

      body.addEventListener('drop', function (e) {
        if (!e.dataTransfer || !e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        body.classList.remove('tmce-drag-over');
        state.tinyEditor.focus();
        const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
        if (range) {
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        for (const file of e.dataTransfer.files) {
          insertTinyFileFromFile(file);
        }
      }, true);

      // 勾选框：用 body 原生事件委托处理点击切换
      // （TinyMCE 的 on('click') 对 contenteditable=false 内联元素不可靠，overlay 块同此做法）
      if (!body._todoCheckBound) {
        body._todoCheckBound = true;
        body.addEventListener('click', function (e) {
          let todoCheck = e.target.closest('.tmce-todo-check');
          if (!todoCheck) return;
          e.preventDefault();
          e.stopPropagation();
          let checked = todoCheck.getAttribute('data-checked') === 'true';
          todoCheck.setAttribute('data-checked', checked ? 'false' : 'true');
          // 标记内容变更，触发自动保存
          if (state.tinyEditor) state.tinyEditor.fire('change');
          // 把光标移到勾选框后面，方便继续输入
          try {
            let rng = state.tinyEditor.dom.createRng();
            rng.setStartAfter(todoCheck);
            rng.collapse(true);
            state.tinyEditor.selection.setRng(rng);
            state.tinyEditor.focus();
          } catch (err) { /* 忽略光标定位异常 */ }
        });
      }

      // 同样在 TinyMCE 编辑器事件层拦截
      state.tinyEditor.on('DragOver', function (e) {
        if (!e.event || !e.event.dataTransfer || !Array.from(e.event.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
      });
      state.tinyEditor.on('Drop', function (e) {
        if (!e.event || !e.event.dataTransfer || !e.event.dataTransfer.files || e.event.dataTransfer.files.length === 0) return;
        e.preventDefault();
      });
    }

    let zoomSlider = document.getElementById('editorZoomSlider');
    let zoomInput = document.getElementById('editorZoomInput');

    function applyEditorZoom(val) {
      if (!body) return;
      body.style.zoom = (val / 100);
      if (zoomSlider && parseFloat(zoomSlider.value) !== val) zoomSlider.value = val;
      if (zoomInput && parseFloat(zoomInput.value) !== val) zoomInput.value = val;

      let needScroll = val > 100;
      let editWrapper = document.querySelector('.edit-area-wrapper');
      if (editWrapper) {
        editWrapper.style.setProperty('overflow-x', needScroll ? 'auto' : 'hidden', 'important');
      }
      let quickBody = document.querySelector('.quick-editor-body');
      if (quickBody) {
        quickBody.style.overflowX = needScroll ? 'auto' : '';
      }
    }

    if (zoomSlider) {
      zoomSlider.addEventListener('input', function () {
        applyEditorZoom(parseFloat(this.value));
      });
    }

    if (zoomInput) {
      zoomInput.addEventListener('input', function () {
        let v = parseFloat(this.value);
        if (isNaN(v)) return;
        v = Math.max(25, Math.min(300, v));
        applyEditorZoom(v);
      });
      zoomInput.addEventListener('change', function () {
        let v = parseFloat(this.value);
        if (isNaN(v) || v < 25) this.value = 25;
        if (v > 300) this.value = 300;
        applyEditorZoom(parseFloat(this.value));
      });
      zoomInput.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          let v = parseFloat(this.value) || 100;
          v += (e.key === 'ArrowUp' ? 5 : -5);
          v = Math.max(25, Math.min(300, v));
          this.value = v;
          applyEditorZoom(v);
        }
      });
    }

    applyEditorZoom(100);

    addLineNumbersToPreBlocks(state.tinyEditor);

    (function setupEditorSearch() {
      let body = state.tinyEditor.getBody();
      let container = document.querySelector('.caption-buttons');
      if (!body || !container) return;

      let searchWrap = document.createElement('div');
      searchWrap.className = 'editor-search-bar';
      searchWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';

      let innerWrap = document.createElement('div');
      innerWrap.style.cssText = 'position:relative;display:flex;align-items:center;gap:4px;';

      let input = document.createElement('input');
      input.type = 'text';
      input.placeholder = '搜索...';
      input.style.cssText = 'width:150px;height:28px;background:#07161f;border:1px solid #2c6e7e;color:#c8e6ff;font-size:12px;padding:2px 28px 2px 8px;border-radius:4px;outline:none;';

      let clearBtn = document.createElement('button');
      clearBtn.innerHTML = '\u2715';
      clearBtn.style.cssText = 'display:none;position:absolute;right:4px;top:50%;transform:translateY(-50%);width:18px;height:18px;background:none;border:none;color:#88aacc;cursor:pointer;font-size:12px;line-height:18px;padding:0;z-index:1;';

      let infoSpan = document.createElement('span');
      infoSpan.style.cssText = 'font-size:11px;color:#5a7a8a;white-space:nowrap;';

      let dropdown = document.createElement('div');
      dropdown.className = 'editor-search-dropdown-menu';
      dropdown.style.cssText = 'display:none;position:absolute;top:32px;right:0;width:340px;max-height:260px;overflow-y:auto;background:#0a1a24;border:1px solid #2c6e7e;border-radius:8px;z-index:99999;box-shadow:0 4px 16px rgba(0,0,0,0.6);';

      innerWrap.appendChild(input);
      innerWrap.appendChild(clearBtn);
      innerWrap.appendChild(dropdown);
      searchWrap.appendChild(innerWrap);
      searchWrap.appendChild(infoSpan);

      container.insertBefore(searchWrap, container.firstChild);

      // 平板端（Capacitor webview）：搜索栏左侧加 编辑/阅读模式切换。
      // 注意不能用 !window.api 判断 —— 平板 shim 层会模拟 window.api；
      // Capacitor 运行时会注入 window.Capacitor 全局对象，桌面 Electron 没有。
      // 阅读模式 editor.mode.set('readonly') → 编辑区 contenteditable=false，
      // 点击正文不再聚焦、不弹系统键盘；切回编辑模式恢复。
      if (window.Capacitor) {
        let readMode = false;
        const modeBtn = document.createElement('button');
        modeBtn.type = 'button';
        modeBtn.textContent = '阅读模式';
        modeBtn.style.cssText = 'height:28px;background:#07161f;border:1px solid #2c6e7e;color:#c8e6ff;font-size:12px;padding:0 10px;border-radius:4px;cursor:pointer;white-space:nowrap;margin-right:6px;';
        modeBtn.addEventListener('click', function (e) {
          e.preventDefault();
          const ed = state.tinyEditor;
          if (!ed) return;
          readMode = !readMode;
          try {
            // TinyMCE 7 的 mode.set('readonly') activate 为空实现，不改 DOM —— 必须直接切换 body contenteditable；
            // options.set 同步内部只读标志，让命令/UI 状态一致
            ed.options.set('readonly', readMode);
            ed.getBody().setAttribute('contenteditable', readMode ? 'false' : 'true');
          } catch (err) { return; }
          modeBtn.textContent = readMode ? '编辑模式' : '阅读模式';
          modeBtn.style.background = readMode ? '#2c6e7e' : '#07161f';
          if (readMode && document.activeElement && document.activeElement !== modeBtn) {
            document.activeElement.blur();  // 收起已弹出的系统键盘
          }
        });
        container.insertBefore(modeBtn, searchWrap);
      }

      let debounceTimer = null;
      let matches = [];
      let keyword = '';

      function doSearch() {
        keyword = input.value.trim();
        matches = [];
        dropdown.innerHTML = '';

        if (!keyword || keyword.length < 1) {
          clearBtn.style.display = 'none';
          infoSpan.textContent = '';
          dropdown.style.display = 'none';
          return;
        }

        clearBtn.style.display = 'inline-block';

        let kw = keyword.toLowerCase();
        let walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
          acceptNode: function (node) {
            let parent = node.parentNode;
            if (parent && (parent.closest('script') || parent.closest('style') || parent.closest('.tox-dialog'))) {
              return NodeFilter.FILTER_REJECT;
            }
            return node.textContent.toLowerCase().indexOf(kw) !== -1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          }
        }, false);

        let node;
        let matchIndex = 0;
        while ((node = walker.nextNode())) {
          let text = node.textContent;
          let lowerText = text.toLowerCase();
          let idx = -1;
          while ((idx = lowerText.indexOf(kw, idx + 1)) !== -1) {
            let ctxStart = Math.max(0, idx - 25);
            let ctxEnd = Math.min(text.length, idx + kw.length + 25);
            let prefix = ctxStart > 0 ? '...' : '';
            let suffix = ctxEnd < text.length ? '...' : '';
            let context = prefix + text.substring(ctxStart, ctxEnd).replace(/\s+/g, ' ') + suffix;
            matches.push({ index: matchIndex, node: node, offset: idx, context: context });
            matchIndex++;
          }
        }

        infoSpan.textContent = matches.length + ' 个';

        if (matches.length === 0) {
          dropdown.style.display = 'none';
          return;
        }

        let maxShow = Math.min(matches.length, 25);
        for (let i = 0; i < maxShow; i++) {
          (function (m) {
            let item = document.createElement('div');
            item.style.cssText = 'padding:5px 10px;color:#aef0ff;font-size:12px;cursor:pointer;border-bottom:1px solid #1a3a44;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
            item.title = m.context;
            let hlCtx = m.context.replace(new RegExp('(' + keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<b style="color:#ffeb3b;background:#3a2a00;padding:0 1px;border-radius:2px;">$1</b>');
            item.innerHTML = (m.index + 1) + '. ' + hlCtx;
            item.addEventListener('mousedown', function (e) {
              e.preventDefault();
              goToMatch(m);
            });
            dropdown.appendChild(item);
          })(matches[i]);
        }

        if (matches.length > maxShow) {
          let more = document.createElement('div');
          more.style.cssText = 'padding:5px 10px;color:#5a7a8a;font-size:11px;text-align:center;';
          more.textContent = '\u2026\u8fd8\u6709 ' + (matches.length - maxShow) + ' \u4e2a\u7ed3\u679c';
          dropdown.appendChild(more);
        }

        dropdown.style.display = 'block';
      }

      function goToMatch(match) {
        dropdown.style.display = 'none';
        try {
          let range = document.createRange();
          range.setStart(match.node, match.offset);
          range.setEnd(match.node, match.offset + keyword.length);
          let span = document.createElement('span');
          span.className = 'editor-search-flash';
          span.style.cssText = 'background:#ffeb3b;color:#000;border-radius:2px;padding:1px 0;';
          range.surroundContents(span);

          let flashCount = 0;
          let flashTimer = setInterval(function () {
            span.style.backgroundColor = flashCount % 2 === 0 ? '#ff9800' : '#ffeb3b';
            flashCount++;
            if (flashCount >= 6) {
              clearInterval(flashTimer);
              span.style.backgroundColor = '';
              setTimeout(function () {
                let p = span.parentNode;
                if (p) {
                  while (span.firstChild) { p.insertBefore(span.firstChild, span); }
                  p.removeChild(span);
                  p.normalize();
                }
              }, 300);
            }
          }, 150);

          let rect = span.getBoundingClientRect();
          let bodyRect = body.getBoundingClientRect();
          if (rect.top < bodyRect.top || rect.bottom > bodyRect.bottom) {
            body.scrollTop = body.scrollTop + rect.top - bodyRect.top - bodyRect.height / 3;
          }
        } catch (err) {
          let range2 = document.createRange();
          range2.setStart(match.node, match.offset);
          let rect2 = range2.getBoundingClientRect();
          let bodyRect2 = body.getBoundingClientRect();
          if (rect2.top < bodyRect2.top || rect2.bottom > bodyRect2.bottom) {
            body.scrollTop = body.scrollTop + rect2.top - bodyRect2.top - bodyRect2.height / 3;
          }
        }
      }

      input.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(doSearch, 200);
      });

      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          input.value = '';
          doSearch();
          input.blur();
        }
      });

      clearBtn.addEventListener('click', function () {
        input.value = '';
        doSearch();
        input.focus();
      });

      document.addEventListener('click', function (e) {
        if (!searchWrap.contains(e.target)) {
          dropdown.style.display = 'none';
        }
      });
    })();

    state.tinyEditor.on('dblclick', function (e) {
      let formulaImg = e.target.closest('.tmce-formula-img');
      if (!formulaImg) return;
      e.preventDefault();
      let latex = formulaImg.getAttribute('data-latex');
      if (!latex) {
        latex = formulaImg.alt || '';
      }
      if (!latex) return;
      let formulaModal = document.getElementById('formulaEditorModal');
      let formulaInput = document.getElementById('formulaMathfield');
      let formulaColorPicker = document.getElementById('formulaColorPicker');
      if (!formulaModal || !formulaInput) return;
      setEditingFormulaImg(formulaImg);
      if (formulaInput.setValue) {
        formulaInput.setValue(latex);
      } else {
        formulaInput.value = latex;
      }
      if (formulaColorPicker) {
        let savedColor = formulaImg.getAttribute('data-color');
        if (savedColor) {
          formulaColorPicker.value = savedColor;
        }
      }
      formulaInput.dispatchEvent(new Event('input', { bubbles: true }));
      formulaModal.style.display = 'block';
      formulaInput.focus();
    });

    if (body) {
      body.addEventListener('dblclick', function (e) {
        let wrapper = e.target.closest('.tmce-code-wrapper');
        if (!wrapper) return;
        e.preventDefault();
        let pre = wrapper.querySelector('pre');
        let codeEl = pre ? pre.querySelector('code') : null;
        let code = codeEl ? codeEl.textContent : (pre ? pre.textContent : '');
        let lang = 'javascript';
        if (pre) {
          let match = pre.className.match(/language-(\w+)/);
          if (match) lang = match[1];
        }
        openTinyMceCodeEditor(state.tinyEditor, lang, code, wrapper);
      });
    }

    if (!window.__tmceFileLinkBound) {
      window.__tmceFileLinkBound = true;
      state.tinyEditor.on('click', function (e) {
        let noteLink = e.target.closest('.note-link');
        if (noteLink) {
          e.preventDefault();
          let nodeId = noteLink.getAttribute('data-node-id');
          if (nodeId) {
            // 项目星系节点链接 → 切换到对应项目（不打开该节点笔记）
            const node = appState.nodeMap?.get(nodeId);
            if (node && node.linkedProjectId) {
              const target = resolveLinkedProject(node);
              switchProjectWithTransition(nodeId, target ? target.id : node.linkedProjectId, target?.name || node.name || '');
              return;
            }
            // 动态导入避免循环依赖
            import('../index.js').then(function (m) {
              if (m.openRichEditor) m.openRichEditor(nodeId);
            }).catch(function (err) {
              console.error('[笔记链接] 打开失败:', err);
            });
          }
          return;
        }
        let fileLink = e.target.closest('.file-link');
        if (fileLink) {
          e.preventDefault();
          let href = fileLink.getAttribute('href');
          if (href) {
            if (href.startsWith('http://') || href.startsWith('https://')) {
              if (window.api && window.api.openExternalUrl) {
                window.api.openExternalUrl(href);
              } else {
                window.open(href, '_blank');
              }
            } else {
              if (window.api && window.api.openLocalFile) {
                window.api.openLocalFile(href);
              }
            }
          }
        }
      });
    }

    console.log('[TinyMCE] 初始化成功');
    injectMenuBar();
    injectToggleButton();
}

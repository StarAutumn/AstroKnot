// ============================================================
//  toolbar/toolbar-insert.js — 插入 tab
// ============================================================

import { toolbarDock } from '../../dom-refs.js';
import { getCurrentTinyFontColor, clearEditingFormulaImg, refreshNoteLinkColors } from '../../utils.js';
import { openTinyMceCodeEditor } from '../code-blocks.js';
import { insertTinyFile } from '../../images-files.js';
import { openImagePicker, SHAPE_CATEGORIES, SHAPE_LABELS, buildShapeThumbnail, addShape, addTextBox, openVideoPicker, openAudioPicker, addExcel, addChart, insertSlideBreak, startPresentation, insertOverlayBlock, openDocumentPicker } from '../overlay/index.js';
import { showToast } from '../../../SelectAndEdit/index.js';
import { insertMindmapBlock, installMindmapEmbedSupport } from '../mindmap-embed/index.js';
import { appState } from '../../../module0_AppState.js';
import { GALAXY_ICON_SVG } from './galaxy-icon-svg.js';

export function registerInsertTab(editor) {
  // 内嵌脑图块：init/SetContent/undo/redo 后自动扫描激活
  installMindmapEmbedSupport(editor);
  // 节点颜色变化时同步已插入笔记链接的星球颜色（内容加载后也刷新一次）
  window.refreshNoteLinkColors = refreshNoteLinkColors;
  editor.on('SetContent', function () { refreshNoteLinkColors(); });

  try {
    editor.ui.registry.addButton('toolbartoggle', {
      text: '▲',
      tooltip: '展开/折叠工具栏',
      onAction: function () {
        toolbarDock.classList.toggle('tmce-toolbar-collapsed');
        let btn = toolbarDock.querySelector('[data-toolbar-toggle]');
        if (btn) {
          btn.innerHTML = toolbarDock.classList.contains('tmce-toolbar-collapsed') ? '▼' : '▲';
        }
      }
    });
  } catch (e) {
    console.error('[TinyMCE] toolbartoggle 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('insertTinyImage', {
      icon: 'image',
      text: '插入图片',
      tooltip: '从文件选择插入图片',
      onAction: function () {
        editor.execCommand('mceImage');
      }
    });
  } catch (e) {
    console.error('[TinyMCE] insertTinyImage 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('customimage', {
      icon: 'gallery',
      text: '浮动图片',
      tooltip: '插入浮动叠加图片',
      onAction: function () {
        openImagePicker();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customimage 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('insertOverlayBlock', {
      icon: 'new-document',
      text: '画布块',
      tooltip: '插入画布块（可放置图片、视频、图形等）',
      onAction: function () {
        insertOverlayBlock(editor);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] insertOverlayBlock 注册失败:', e);
  }

  try {
    let allShapeKeys = [];
    Object.keys(SHAPE_CATEGORIES).forEach(function (catKey) {
      Array.prototype.push.apply(allShapeKeys, SHAPE_CATEGORIES[catKey]);
    });
    allShapeKeys.forEach(function (key) {
      editor.ui.registry.addIcon('shape-' + key, buildShapeThumbnail(key));
    });
  } catch (e) {
    console.error('[TinyMCE] shape icons 注册失败:', e);
  }

  try {
    editor.ui.registry.addMenuButton('customshape', {
      icon: 'highlight-bg-color',
      text: '形状',
      tooltip: '形状',
      fetch: function (callback) {
        let catDefs = [
          { key: 'line', title: '线条' },
          { key: 'basic', title: '基本形状' },
          { key: 'arrowBlock', title: '箭头总汇' },
          { key: 'flowchart', title: '流程图' },
          { key: 'starBanner', title: '星与旗帜' },
          { key: 'callout', title: '标注' }
        ];
        let items = catDefs.map(function (cat) {
          return {
            type: 'nestedmenuitem',
            text: cat.title,
            getSubmenuItems: function () {
              return (SHAPE_CATEGORIES[cat.key] || []).map(function (key) {
                return { type: 'menuitem', icon: 'shape-' + key, text: SHAPE_LABELS[key] || key, onAction: function () {
                  addShape(key);
                } };
              });
            }
          };
        });
        callback(items);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customshape 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('customtextbox', {
      icon: 'new-document',
      text: '文本框',
      tooltip: '文本框',
      onAction: function () {
        addTextBox();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customtextbox 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-video-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="8" width="40" height="32" rx="4" ry="4"/>' +
      '<polygon points="20 16 32 24 20 32" fill="#aef0ff" fill-opacity="0"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customvideo', {
      icon: 'custom-video-icon',
      text: '视频',
      tooltip: '视频',
      onAction: function () {
        openVideoPicker();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customvideo 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-audio-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M18 36V10l24-4v26"/>' +
      '<circle cx="12" cy="36" r="6" fill="#aef0ff" fill-opacity="1"/>' +
      '<circle cx="36" cy="32" r="6" fill="#aef0ff" fill-opacity="1"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customaudio', {
      icon: 'custom-audio-icon',
      text: '音频',
      tooltip: '音频',
      onAction: function () {
        openAudioPicker();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customaudio 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-document-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="8" y="4" width="32" height="40" rx="3"/>' +
      '<line x1="14" y1="14" x2="34" y2="14"/>' +
      '<line x1="14" y1="20" x2="34" y2="20"/>' +
      '<line x1="14" y1="26" x2="28" y2="26"/>' +
      '<line x1="14" y1="32" x2="22" y2="32"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customdocument', {
      icon: 'custom-document-icon',
      text: '文档',
      tooltip: '插入文档预览（PDF/Word/PPT）',
      onAction: function () {
        openDocumentPicker();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customdocument 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('customlink', {
      icon: 'link',
      text: '文件',
      tooltip: '文件',
      onAction: function () {
        insertTinyFile();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customlink 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-excel-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="6" y="4" width="36" height="40" rx="3" ry="3"/>' +
      '<line x1="6" y1="16" x2="42" y2="16"/>' +
      '<line x1="6" y1="28" x2="42" y2="28"/>' +
      '<line x1="20" y1="4" x2="20" y2="44"/>' +
      '<line x1="34" y1="4" x2="34" y2="44"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customexcel', {
      icon: 'custom-excel-icon',
      text: '表格',
      tooltip: '表格',
      onAction: function () {
        addExcel();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customexcel 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-chart-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="4" width="40" height="40" rx="3" ry="3"/>' +
      '<line x1="12" y1="36" x2="12" y2="20"/>' +
      '<line x1="20" y1="36" x2="20" y2="14"/>' +
      '<line x1="28" y1="36" x2="28" y2="24"/>' +
      '<line x1="36" y1="36" x2="36" y2="10"/>' +
      '<line x1="8" y1="36" x2="40" y2="36"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customchart', {
      icon: 'custom-chart-icon',
      text: '图表',
      tooltip: '图表',
      onAction: function () {
        addChart();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customchart 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-mindmap-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round">' +
      '<rect x="18" y="20" width="12" height="8" rx="2" fill="#2c6e7e" fill-opacity="0.5"/>' +
      '<rect x="2" y="6" width="10" height="7" rx="2" fill="#2c6e7e" fill-opacity="0.35"/>' +
      '<rect x="36" y="6" width="10" height="7" rx="2" fill="#2c6e7e" fill-opacity="0.35"/>' +
      '<rect x="2" y="35" width="10" height="7" rx="2" fill="#2c6e7e" fill-opacity="0.35"/>' +
      '<rect x="36" y="35" width="10" height="7" rx="2" fill="#2c6e7e" fill-opacity="0.35"/>' +
      '<path d="M18 24 L12 9.5 M30 24 L36 9.5 M18 28 L12 38.5 M30 28 L36 38.5"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('custommindmap', {
      icon: 'custom-mindmap-icon',
      text: '脑图',
      tooltip: '插入脑图（与 2D 视图同款操作：拖拽平移/滚轮缩放/双击加子节点/右键删除）',
      onAction: function () {
        insertMindmapBlock(editor);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] custommindmap 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('customformula', {
      icon: 'highlight-bg-color',
      text: '公式',
      tooltip: '公式',
      onAction: function () {
        clearEditingFormulaImg();
        let formulaModal = document.getElementById('formulaEditorModal');
        let formulaInput = document.getElementById('formulaMathfield');
        let formulaColorPicker = document.getElementById('formulaColorPicker');
        if (!formulaModal || !formulaInput) return;
        if (formulaInput.setValue) {
          formulaInput.setValue('');
        }
        const defaultColor = getCurrentTinyFontColor();
        if (formulaColorPicker) formulaColorPicker.value = defaultColor;
        formulaModal.style.display = 'block';
        formulaInput.focus();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customformula 注册失败:', e);
  }

  try {
    editor.ui.registry.addMenuButton('customtable', {
      icon: 'table',
      text: '表格',
      tooltip: '插入表格',
      fetch: function (callback) {
        callback([
          { type: 'menuitem', text: '插入表格', onAction: function () { editor.execCommand('mceInsertTableDialog'); } },
          { type: 'menuitem', text: '表格属性', onAction: function () { editor.execCommand('mceTableProps'); } },
          { type: 'menuitem', text: '删除表格', onAction: function () { editor.execCommand('mceTableDelete'); } },
          { type: 'separator' },
          { type: 'menuitem', text: '上方插入行', onAction: function () { editor.execCommand('mceTableInsertRowBefore'); } },
          { type: 'menuitem', text: '下方插入行', onAction: function () { editor.execCommand('mceTableInsertRowAfter'); } },
          { type: 'menuitem', text: '删除行', onAction: function () { editor.execCommand('mceTableDeleteRow'); } },
          { type: 'separator' },
          { type: 'menuitem', text: '左侧插入列', onAction: function () { editor.execCommand('mceTableInsertColBefore'); } },
          { type: 'menuitem', text: '右侧插入列', onAction: function () { editor.execCommand('mceTableInsertColAfter'); } },
          { type: 'menuitem', text: '删除列', onAction: function () { editor.execCommand('mceTableDeleteCol'); } }
        ]);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customtable 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('customcharmap', {
      icon: 'insert-character',
      text: '特殊符号',
      tooltip: '特殊符号',
      onAction: function () {
        editor.execCommand('mceShowCharmap');
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customcharmap 注册失败:', e);
  }

  try {
    editor.ui.registry.addIcon('custom-emoticon',
      '<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><path d="M8 14c.8 1.5 2.2 2 4 2s3.2-.5 4-2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
    );
    editor.ui.registry.addButton('customemoticons', {
      icon: 'custom-emoticon',
      text: '表情',
      tooltip: '表情符号',
      onAction: function () {
        editor.execCommand('mceEmoticons');
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customemoticons 注册失败:', e);
  }

  try {
    editor.ui.registry.addButton('codeeditor', {
      icon: 'code-sample',
      text: '代码块',
      tooltip: '代码块',
      onAction: function () {
        openTinyMceCodeEditor(editor, 'javascript', '', null);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] codeeditor 注册失败:', e);
  }

  try {
    editor.ui.registry.addMenuButton('customdatetime', {
      icon: 'insert-time',
      text: '日期时间',
      tooltip: '日期时间',
      fetch: function (callback) {
        var now = new Date();
        var y = now.getFullYear();
        var m = String(now.getMonth() + 1).padStart(2, '0');
        var d = String(now.getDate()).padStart(2, '0');
        var h = String(now.getHours()).padStart(2, '0');
        var min = String(now.getMinutes()).padStart(2, '0');
        var s = String(now.getSeconds()).padStart(2, '0');
        var formats = [
          { text: y + '-' + m + '-' + d, value: y + '-' + m + '-' + d },
          { text: y + '/' + m + '/' + d, value: y + '/' + m + '/' + d },
          { text: y + '年' + m + '月' + d + '日', value: y + '年' + m + '月' + d + '日' },
          { text: h + ':' + min + ':' + s, value: h + ':' + min + ':' + s },
          { text: h + ':' + min, value: h + ':' + min },
          { text: y + '-' + m + '-' + d + ' ' + h + ':' + min + ':' + s, value: y + '-' + m + '-' + d + ' ' + h + ':' + min + ':' + s },
          { text: y + '年' + m + '月' + d + '日 ' + h + ':' + min, value: y + '年' + m + '月' + d + '日 ' + h + ':' + min }
        ];
        callback(formats.map(function (f) {
          return {
            type: 'menuitem',
            text: f.text,
            onAction: function () {
              editor.insertContent(f.value);
            }
          };
        }));
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customdatetime 注册失败:', e);
  }

  // ── 插入笔记链接 ──
  try {
    editor.ui.registry.addIcon('note-link-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#aef0ff" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 4h18l8 8v28a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>' +
      '<path d="M30 4v8h8" fill="none"/>' +
      '<line x1="16" y1="22" x2="32" y2="22"/>' +
      '<line x1="16" y1="30" x2="28" y2="30"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('insertnote', {
      icon: 'note-link-icon',
      text: '笔记',
      tooltip: '插入笔记链接（单击选择树状面板中的节点）',
      onAction: function () {
        // 进入笔记选择模式：下次在树状面板单击节点时触发回调
        window._notePickerCallback = function (nodeId, nodeName) {
          window._notePickerCallback = null;
          if (!nodeId) return;
          // 转义节点名称中的特殊字符
          var safeName = String(nodeName || '未命名').replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
          });
          // 球体颜色：节点有自定义颜色时用节点颜色；默认情况下用极简模式默认节点色（0xaaddff）
          var nodeColor = '#aaddff';
          var n = appState.nodeMap && appState.nodeMap.get(nodeId);
          if (n && n.fixedColor) nodeColor = n.fixedColor;
          // 带圆环的星球图标：圆环黄色、倾斜约 32°，整体压在按钮左端并向外突出
          var ringColor = '#FFD700';
          // 绝对定位：图标尺寸变化不影响胶囊按钮的宽高；垂直居中交给父级 flex 的 align-items:center（静态位置居中）
          var planetSvg = '<svg width="5em" height="5em" viewBox="0 0 32 32" style="position:absolute;left:-1.95em;align-self:center;display:block;overflow:visible;pointer-events:none;" aria-hidden="true">' +
            '<g transform="rotate(-40 16 16)">' +
            '<path d="M2 16 A14 4.2 0 0 1 30 16" fill="none" stroke="' + ringColor + '" stroke-width="2.8" stroke-linecap="round"/>' +
            '<circle class="nl-core" cx="16" cy="16" r="9" fill="' + nodeColor + '"/>' +
            '<ellipse cx="12.5" cy="12" rx="3.6" ry="2.4" fill="#ffffff" opacity="0.28"/>' +
            '<path d="M9 21 Q14 23.5 20 21.5" fill="none" stroke="#000000" stroke-width="1.6" stroke-linecap="round" opacity="0.12"/>' +
            '<path d="M2 16 A14 4.2 0 0 0 30 16" fill="none" stroke="' + ringColor + '" stroke-width="2.8" stroke-linecap="round"/>' +
            '</g></svg>';
          // 项目星系节点：使用按 3D 星系盘生成参数投影出的矢量星系图标（核心颜色跟随节点颜色）
          var galaxySvg = GALAXY_ICON_SVG.split('#aaddff').join(nodeColor);
          var iconSvg = (n && n.linkedProjectId) ? galaxySvg : planetSvg;
          var html = '<span class="note-link" contenteditable="false" data-node-id="' + nodeId + '" ' +
            'style="position:relative;display:inline-flex;align-items:center;gap:0.4em;padding:0.4em 0.8em 0.4em 2.4em;' +
            'background:linear-gradient(135deg,#5b3fb8,#2e1a6b);color:#fff!important;border-radius:1em;' +
            'font-size:0.875em;border:1px solid rgba(180,150,255,0.4);margin:0.25em;cursor:pointer;user-select:none;">' +
            iconSvg + safeName + '</span>\u200B';
          editor.insertContent(html);
          showToast('已插入笔记链接：' + (nodeName || '未命名'));
        };
        showToast('请在树状面板中单击选择要插入的笔记节点');
      }
    });
  } catch (e) {
    console.error('[TinyMCE] insertnote 注册失败:', e);
  }

  // ── 勾选框（可反复点击切换勾选状态） ──
  try {
    editor.ui.registry.addIcon('todo-check-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="#2c6e7e" fill-opacity="0.35" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="8" y="8" width="32" height="32" rx="4" ry="4"/>' +
      '<polyline points="15,24 21,30 33,18" fill="none"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('insertcheckbox', {
      icon: 'todo-check-icon',
      text: '勾选框',
      tooltip: '在光标处插入勾选框（可点击切换勾选状态）',
      onAction: function () {
        editor.focus();
        var html = '<span class="tmce-todo-check" contenteditable="false" data-checked="false" title="点击切换勾选状态">' +
          '<span class="tmce-todo-check-box"></span>' +
          '</span>\u200B';
        editor.insertContent(html);
      }
    });
  } catch (e) {
    console.error('[TinyMCE] insertcheckbox 注册失败:', e);
  }

  // ── 幻灯片分页符 ──
  try {
    editor.ui.registry.addIcon('slide-break-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round">' +
      '<line x1="4" y1="24" x2="44" y2="24" stroke-dasharray="4 3"/>' +
      '<polygon points="20,18 28,24 20,30" fill="#aef0ff" fill-opacity="0.3"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('customslidebreak', {
      icon: 'slide-break-icon',
      text: '分页',
      tooltip: '插入幻灯片分页符',
      onAction: function () {
        insertSlideBreak();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] customslidebreak 注册失败:', e);
  }

  // ── 演示模式 ──
  try {
    editor.ui.registry.addIcon('presentation-icon',
      '<svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#aef0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="6" width="40" height="28" rx="3" fill="#2c6e7e" fill-opacity="0.2"/>' +
      '<line x1="24" y1="34" x2="24" y2="42"/>' +
      '<line x1="16" y1="42" x2="32" y2="42"/>' +
      '<polygon points="20,14 32,20 20,26" fill="#aef0ff" fill-opacity="0.5"/>' +
      '</svg>'
    );
    editor.ui.registry.addButton('custompresentation', {
      icon: 'presentation-icon',
      text: '演示',
      tooltip: '进入幻灯片演示模式',
      onAction: function () {
        startPresentation();
      }
    });
  } catch (e) {
    console.error('[TinyMCE] custompresentation 注册失败:', e);
  }
}
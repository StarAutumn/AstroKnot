// ============================================================
//  TreeData/project-ui：项目列表渲染、重命名交互与项目项右键菜单（模块2拆分）
// ============================================================
import { appState } from '../module0_AppState.js';
import { showToast } from '../SelectAndEdit/index.js';
import { saveCurrentProjectData } from './persistence.js';
import { loadProject } from './loadProject.js';
import {
  createNewProject, deleteProject,
  copyProjectToClipboard, cutProjectToClipboard, pasteProjectFromClipboard, canPasteProject,
  ensureCurrentProjectOnDisk,
} from './project-crud.js';
import { showPrompt } from '../module4_Confirm.js';
import { registerEmbeddedProjects, generateEmbeddedId } from './embedded.js';

const FOLDER_ICON_SVG = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" style="flex-shrink:0;"><path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3l1.3 1.5h6.7c.7 0 1.2.5 1.2 1.2v6.1c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2V4.2z"/></svg>';
const FILE_ICON_SVG = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" style="flex-shrink:0;"><path d="M3.5 1.8h5.2l3.8 3.8v8.6c0 .6-.4 1-1 1H3.5c-.6 0-1-.4-1-1V2.8c0-.6.4-1 1-1z"/><path d="M8.7 1.8v3.8h3.8"/></svg>';

/** 展开/折叠按钮的箭头图标（chevron） */
function _expandArrowSvg(expanded) {
  return expanded
    ? '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6L8 10.5L12.5 6"/></svg>'
    : '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8L6 12.5"/></svg>';
}

/** 是否可展开/折叠（普通文件夹、项目文件夹可展开；.astroknot 文件/压缩包不可展开） */
function _isExpandableFolderEntry(entry) {
  if (!entry) return false;
  if (entry.kind === 'archive' || entry.archivePath) return false;
  if (entry.kind === 'folder' || entry.kind === 'project') return true;
  if (entry.kind === 'file' || entry.kind === 'pointer') return false;
  return !!entry.folderPath && !String(entry.folderPath).toLowerCase().endsWith('.astroknot');
}

/** 展开/折叠文件夹条目（懒加载子项） */
async function toggleFolderEntry(entry) {
  if (!entry || !_isExpandableFolderEntry(entry)) return;
  if (entry._expanded) {
    entry._expanded = false;
    renderProjectList();
    return;
  }
  const targetPath = entry.path || entry.folderPath;
  if (!targetPath) return;
  if (!window.api?.listFolderChildren) {
    showToast('当前环境不支持展开文件夹');
    return;
  }
  try {
    const res = await window.api.listFolderChildren(targetPath);
    if (!res || !res.success) {
      showToast(res?.error || '读取文件夹失败');
      return;
    }
    entry._children = res.entries || [];
    entry._expanded = true;
    renderProjectList();
  } catch (err) {
    showToast('读取文件夹失败: ' + (err?.message || err));
  }
}

/** 单击打开文件夹树中的项目文件夹 / .astroknot 文件 */
function _openProjectTreeEntry(entry) {
  if (!entry) return;
  const targetPath = entry.openPath || entry.path || entry.folderPath;
  if (!targetPath) return;
  const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const isArchive = targetPath.toLowerCase().endsWith('.astroknot');
  let proj = appState.projects.find(p => {
    if (p.kind === 'folder') return false;
    if (isArchive) return p.archivePath && norm(p.archivePath) === norm(targetPath);
    return p.folderPath && norm(p.folderPath) === norm(targetPath);
  });
  if (!proj) {
    const baseName = targetPath.split(/[\\/]/).pop() || '未命名项目';
    proj = {
      id: 'disk_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      name: isArchive ? baseName.replace(/\.astroknot$/i, '') : (entry.name || baseName),
      folderPath: targetPath,
      archivePath: isArchive ? targetPath : null,
      nodeCount: null,
      kind: isArchive ? 'archive' : 'project',
      data: null,
      treeNested: true,
      hiddenFromList: true,
      _savedUndoLength: 0
    };
    appState.projects.push(proj);
  }
  loadProject(proj.id);
}

/** 判断文件夹树条目是否对应当前打开的项目（用于高亮） */
function _isTreeEntryCurrentProject(child) {
  const cur = (appState.projects || []).find(p => p.id === appState.currentProjectId);
  if (!cur || !child) return false;
  const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const entryPath = norm(child.openPath || child.path || child.folderPath || '');
  if (!entryPath) return false;
  return (!!cur.archivePath && norm(cur.archivePath) === entryPath)
    || (!!cur.folderPath && norm(cur.folderPath) === entryPath);
}

/** 递归渲染展开后的文件夹子项（仅普通文件夹、项目文件夹、.astroknot 文件） */
function _appendFolderTreeChildren(container, children, depth) {
  for (const child of children) {
    const kind = child.kind || '';
    if (kind !== 'folder' && kind !== 'project' && kind !== 'archive') continue;
    const expandable = kind === 'folder' || kind === 'project';
    const isProjectBox = kind === 'project' || kind === 'archive';
    const row = document.createElement('div');
    row.className = 'folder-tree-node kind-' + kind
      + (isProjectBox ? ' project-box' : '')
      + (kind === 'archive' ? ' archive-project' : '')
      + (child._expanded ? ' expanded' : '')
      + (_isTreeEntryCurrentProject(child) ? ' active' : '');
    row.style.marginLeft = (depth * 14) + 'px';
    const arrow = document.createElement('span');
    arrow.className = 'project-folder-arrow';
    arrow.textContent = expandable ? (child._expanded ? '▾' : '▸') : '';
    row.appendChild(arrow);
    if (!isProjectBox) {
      const icon = document.createElement('span');
      icon.className = 'project-folder-icon';
      icon.innerHTML = FOLDER_ICON_SVG;
      row.appendChild(icon);
    }
    const name = document.createElement('span');
    name.className = 'folder-node-name';
    name.textContent = child.name || '';
    row.appendChild(name);
    if (kind === 'project') {
      // 项目文件夹：右侧展开/折叠按钮（只切换展开状态，不打开项目）
      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'project-expand-btn';
      expandBtn.title = child._expanded ? '折叠' : '展开';
      expandBtn.setAttribute('aria-label', child._expanded ? '折叠' : '展开');
      expandBtn.innerHTML = _expandArrowSvg(child._expanded);
      expandBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFolderEntry(child);
      });
      row.appendChild(expandBtn);
    }
    if (kind === 'folder') {
      // 普通文件夹：单击展开/折叠
      row.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFolderEntry(child);
      });
    } else if (kind === 'project' || kind === 'archive') {
      // 项目文件夹 / .astroknot 文件：单击打开
      row.addEventListener('click', (ev) => {
        ev.stopPropagation();
        _openProjectTreeEntry(child);
      });
      row.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        hideItemContextMenu();
        const targetPath = child.path || child.folderPath || '';
        const items = [];
        if (kind === 'project') {
          items.push(
            { label: child._expanded ? '折叠' : '展开', action: function () { toggleFolderEntry(child); } },
            { sep: true }
          );
        }
        items.push(
          { label: '打开项目', action: function () { _openProjectTreeEntry(child); } },
          { label: '打开文件所在位置', action: function () {
              if (targetPath && window.api && window.api.showFileInFolder) window.api.showFileInFolder(targetPath);
              else if (targetPath && window.api && window.api.openLocalFile) window.api.openLocalFile(targetPath);
              else showToast('路径不存在');
          } }
        );
        showItemContextMenu(ev.clientX, ev.clientY, items);
      });
    }
    container.appendChild(row);
    if (child._expanded && Array.isArray(child._children)) {
      _appendFolderTreeChildren(container, child._children, depth + 1);
    }
  }
}

/**
 * 渲染项目列表到 DOM
 * 为每个项目生成带重命名/删除按钮的 UI 项
 */
export function renderProjectList() {
  const c = document.getElementById('projectList');
  if (!c) return;
  c.innerHTML = '';
  // 获取搜索关键词（小写）
  const searchInput = document.getElementById('projectSearchInput');
  const keyword = searchInput ? searchInput.value.trim().toLowerCase() : '';

  // 隐藏不在当前项目目录中的已打开项目（切换目录后从列表隐藏，仍保留在内存中供保存）
  const visible = appState.projects.filter(p => !p.hiddenFromList);
  const filtered = keyword
    ? visible.filter(p => p.name.toLowerCase().includes(keyword))
    : visible;

  if (filtered.length === 0) {
    c.innerHTML = '<div style="padding:12px;color:#88aacc;text-align:center;">没有匹配的项目</div>';
    return;
  }

  filtered.forEach(proj => {
    const isPlainFolder = proj.kind === 'folder';
    const isArchive = !!proj.archivePath || proj.kind === 'archive';
    const d = document.createElement('div');
    // 压缩包项目（.astroknot 单文件）与首页一致：右侧叠加半透明应用图标背景
    d.className = 'project-item'
      + (proj.id === appState.currentProjectId ? ' active' : '')
      + (isArchive ? ' archive-project' : '')
      + (isPlainFolder ? ' folder-entry' : '');
    d.dataset.projectId = proj.id;
    if (isPlainFolder) {
      d.innerHTML = `<span class="project-folder-arrow">${proj._expanded ? '▾' : '▸'}</span>`
        + `<span class="project-folder-icon">${FOLDER_ICON_SVG}</span>`
        + `<span class="project-name">${escapeHtml(proj.name)}</span>`;
    } else {
      d.innerHTML = `<span class="project-name">${escapeHtml(proj.name)}</span>`;
      if (!isArchive) {
        // 项目文件夹：右侧展开/折叠按钮（只切换展开状态，不打开项目）
        const expandBtn = document.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'project-expand-btn';
        expandBtn.title = proj._expanded ? '折叠' : '展开';
        expandBtn.setAttribute('aria-label', proj._expanded ? '折叠' : '展开');
        expandBtn.innerHTML = _expandArrowSvg(proj._expanded);
        expandBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          toggleFolderEntry(proj);
        });
        d.appendChild(expandBtn);
      }
    }
    d.addEventListener('contextmenu', onProjectItemContextMenu);
    c.appendChild(d);
    if (proj._expanded && Array.isArray(proj._children)) {
      _appendFolderTreeChildren(c, proj._children, 0);
    }
  });
}

/**
 * 绑定项目列表的事件处理（使用事件委托）
 */
export function bindProjectListEvents() {
  const c = document.getElementById('projectList');
  if (!c) return;
  
  // 先移除可能存在的监听器，避免重复绑定
  c.removeEventListener('click', projectListClickHandler);
  c.removeEventListener('keydown', projectListKeydownHandler);
  
  c.addEventListener('click', projectListClickHandler);
  c.addEventListener('keydown', projectListKeydownHandler);

  // 网络项目面板空白处右键：弹出精简菜单（仅保留新建/加载/导入/打开目录可用）
  const panel = document.getElementById('projectPanel');
  if (panel) {
    panel.removeEventListener('contextmenu', projectPanelContextMenuHandler);
    panel.addEventListener('contextmenu', projectPanelContextMenuHandler);
  }

  // 监听项目目录变化，随时刷新已展开的文件夹树
  if (!_treeRefreshBound && window.api?.onProjectsDirChanged) {
    _treeRefreshBound = true;
    window.api.onProjectsDirChanged(() => {
      if (_treeRefreshTimer) clearTimeout(_treeRefreshTimer);
      _treeRefreshTimer = setTimeout(() => {
        _treeRefreshTimer = null;
        refreshProjectFolderTree();
      }, 200);
    });
  }
}

let _treeRefreshBound = false;
let _treeRefreshTimer = null;

/** 子项结构签名：仅当条目增删/改名/类型变化时才重绘 DOM */
function _childrenStructureSignature(children) {
  return (children || []).map(c => `${c.kind}:${c.path || c.name}`).join('|');
}

/** 递归刷新已展开文件夹的子项（保留子级展开状态） */
async function _refreshExpandedFolderChildren(entry) {
  const targetPath = entry.path || entry.folderPath;
  if (!targetPath || !window.api?.listFolderChildren) return false;
  let res;
  try {
    res = await window.api.listFolderChildren(targetPath);
  } catch (_) {
    return false;
  }
  const oldChildren = Array.isArray(entry._children) ? entry._children : [];
  if (!res || !res.success) {
    // 目录已不存在：折叠并清空
    if (entry._expanded || oldChildren.length) {
      entry._expanded = false;
      entry._children = [];
      return true;
    }
    return false;
  }
  const entries = res.entries || [];
  const oldByPath = new Map(oldChildren.map(c => [c.path, c]));
  let changed = _childrenStructureSignature(oldChildren) !== _childrenStructureSignature(entries);
  for (const child of entries) {
    const old = oldByPath.get(child.path);
    if (old && old._expanded) {
      child._expanded = true;
      child._children = old._children || [];
    }
  }
  for (const child of entries) {
    if (child._expanded && (child.kind === 'folder' || child.kind === 'project')) {
      const subChanged = await _refreshExpandedFolderChildren(child);
      if (subChanged) changed = true;
    }
  }
  entry._children = entries;
  return changed;
}

/** 刷新网络项目面板中所有已展开文件夹/项目文件夹的文件树 */
export async function refreshProjectFolderTree() {
  if (!window.api?.listFolderChildren) return;
  const expanded = (appState.projects || []).filter(p => p._expanded && _isExpandableFolderEntry(p));
  if (!expanded.length) return;
  let changed = false;
  for (const proj of expanded) {
    if (await _refreshExpandedFolderChildren(proj)) changed = true;
  }
  if (changed) renderProjectList();
}

/**
 * 慢双击重命名状态
 */
let _lastProjectClickId = null;
let _lastProjectClickTime = 0;
let _projectRenameActive = false;

/**
 * 项目列表点击处理函数 + 慢双击重命名
 */
function projectListClickHandler(e) {
  const target = e.target;
  const projectItem = target.closest('.project-item');
  if (!projectItem || target.closest('.project-name-input')) return;

  const id = projectItem.dataset.projectId;
  if (!id) return;
  if (_projectRenameActive) return;

  // 普通文件夹：点击切换展开/折叠
  const clickedProj = appState.projects.find(p => p.id === id);
  if (clickedProj && clickedProj.kind === 'folder') {
    toggleFolderEntry(clickedProj);
    return;
  }

  // 慢双击检测：同一选中项目在 300-1500ms 内再次单击 → 进入重命名
  const now = Date.now();
  if (appState.currentProjectId === id && _lastProjectClickId === id
      && now - _lastProjectClickTime > 300 && now - _lastProjectClickTime < 1500) {
    startRename(projectItem);
    _lastProjectClickId = null;
    _lastProjectClickTime = 0;
    return;
  }

  // 普通单击 → 加载项目
  loadProject(id);
  _lastProjectClickId = id;
  _lastProjectClickTime = now;
}

/**
 * 项目列表键盘事件处理函数
 */
function projectListKeydownHandler(e) {
  const input = document.querySelector('.project-name-input');
  if (!input) return;
  
  if (e.key === 'Enter') {
    e.stopPropagation();
    finishRename(input, true);
  } else if (e.key === 'Escape') {
    e.stopPropagation();
    finishRename(input, false);
  }
}

/**
 * 开始重命名编辑
 */
function startRename(projectItem) {
  const nameSpan = projectItem.querySelector('.project-name');
  if (!nameSpan) return;

  _projectRenameActive = true;
  const currentName = nameSpan.textContent;

  const input = document.createElement('input');
  input.type = 'text';
  input.value = currentName;
  input.className = 'project-name-input';
  input.style.cssText = `
    flex: 1;
    background: #0a1a24;
    border: 1px solid #0ff;
    color: #eef;
    padding: 6px 10px;
    border-radius: 16px;
    font-size: 12px;
    outline: none;
  `;

  nameSpan.parentNode.replaceChild(input, nameSpan);

  setTimeout(() => {
    input.focus();
    input.select();
  }, 0);

  const finishRenameFromBlur = () => finishRename(input, true);
  input.addEventListener('blur', finishRenameFromBlur);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); }
    if (ev.key === 'Escape') { ev.preventDefault(); input.value = currentName; finishRename(input, false); }
  });
}

/**
 * 完成重命名编辑
 */
function finishRename(input, save) {
  _projectRenameActive = false;
  const projectItem = input.closest('.project-item');

  if (save) {
    const newName = input.value.trim();
    const id = projectItem?.dataset.projectId;

    if (newName && id) {
      const p = appState.projects.find(proj => proj.id === id);
      if (p && p.name !== newName) {
        p.name = newName;
        renderProjectList();
        return;
      }
    }
  }
  
  const currentName = input.value;
  const nameSpan = document.createElement('span');
  nameSpan.className = 'project-name';
  nameSpan.textContent = currentName;
  input.parentNode.replaceChild(nameSpan, input);
}

/**
 * HTML 转义，防止 XSS
 * @param {string} s 输入字符串
 * @returns {string} 转义后的字符串
 */
export function escapeHtml(s) {
  return s.replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[m]);
}

// ==================== 项目项右键菜单 ====================
function getOrCreateItemContextMenu() {
  let menu = document.getElementById('itemContextMenu');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'itemContextMenu';
    document.body.appendChild(menu);
  }
  return menu;
}

export function hideItemContextMenu() {
  let menu = document.getElementById('itemContextMenu');
  if (menu) menu.style.display = 'none';
}

export function showItemContextMenu(x, y, items) {
  let menu = getOrCreateItemContextMenu();
  menu.innerHTML = '';
  
  items.forEach(function (item) {
    if (item.sep) {
      let sep = document.createElement('div');
      sep.className = 'ctx-sep';
      menu.appendChild(sep);
      return;
    }
    let el = document.createElement('div');
    el.className = item.disabled ? 'ctx-item disabled' : 'ctx-item';
    el.textContent = item.label;
    if (item.title) el.title = item.title;
    if (item.disabled) {
      el.setAttribute('aria-disabled', 'true');
    } else {
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        menu.style.display = 'none';
        if (item.action) item.action(e);
      });
    }
    menu.appendChild(el);
  });
  
  menu.style.display = 'block';
  menu.style.visibility = 'hidden';
  menu.style.left = '0px';
  menu.style.top = '0px';
  
  let menuW = menu.offsetWidth;
  let menuH = menu.offsetHeight;
  let winW = window.innerWidth;
  let winH = window.innerHeight;
  const TASKBAR = 44;
  
  let left = x + 4;
  let top = y + 4;
  if (left + menuW > winW) left = Math.max(0, winW - menuW - 4);
  if (top + menuH > winH - TASKBAR) top = Math.max(0, winH - TASKBAR - menuH - 4);
  
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  menu.style.visibility = 'visible';
}

// 项目面板通用菜单动作（项目项右键与面板空白处右键共用）
function actionNewProject() {
  showPrompt('请输入新项目名称', '新知识网络', (name) => {
    if (name) createNewProject(name);
  });
}

function actionLoadProject() {
  import('../module9_FileIO.js').then(({ loadNetworkFromFile }) => loadNetworkFromFile());
}

function actionImportMarkdown() {
  import('../module9_FileIO.js').then(({ importMarkdownFile }) => importMarkdownFile());
}

function actionSaveAll() {
  import('../module9_FileIO.js').then(({ saveAllProjects }) => saveAllProjects());
}

// 保存单个项目（右键点击的项目）
function actionSaveProject(proj) {
  if (!proj) return;
  if (proj.id === appState.currentProjectId) saveCurrentProjectData();
  if (window.__TABLET__) {
    // [tablet-fix] 平板文件层已随 saveCurrentProjectData 落盘（ProjectFsShim.projectSaveAll）
    const cur = appState.projects.find(p => p.id === appState.currentProjectId);
    showToast(cur ? '已保存项目: ' + cur.name : '项目已保存');
    window.dispatchEvent(new CustomEvent('astroknot-project-saved'));
    return;
  }
  import('../module9_FileIO.js').then(async ({ saveProjectOne }) => {
    const r = await saveProjectOne(proj);
    if (r.status === 'saved') showToast('已保存项目: ' + proj.name);
    else if (r.status === 'unchanged') showToast('项目「' + proj.name + '」无变化，已确认落盘');
    else if (r.status === 'skipped') showToast('项目「' + proj.name + '」未打开，无数据可保存');
    else if (r.status === 'failed') showToast('保存失败: ' + proj.name);
    if (r.status !== 'canceled' && r.status !== 'skipped') window.dispatchEvent(new CustomEvent('astroknot-project-saved'));
  });
}

function actionPasteProject() {
  pasteProjectFromClipboard();
}

async function actionOpenProjectsDir() {
  if (!window.api) {
    showToast('当前环境不支持打开本地文件夹');
    return;
  }
  let dir = '';
  try {
    if (window.api.getProjectsDir) dir = await window.api.getProjectsDir();
  } catch (_) {}
  if (!dir) dir = appState.currentProjectSavePath || '';
  if (!dir) {
    showToast('尚未设置项目目录');
    return;
  }
  if (window.api.openLocalFile) await window.api.openLocalFile(dir);
  else if (window.api.showFileInFolder) window.api.showFileInFolder(dir);
}

function onProjectItemContextMenu(e) {
  e.preventDefault();
  e.stopPropagation();
  hideItemContextMenu();

  let projectItem = e.currentTarget;
  let projId = projectItem.dataset.projectId;
  const proj = appState.projects.find(p => p.id === projId);

  // 普通文件夹：仅提供展开/折叠与定位
  if (proj && proj.kind === 'folder') {
    showItemContextMenu(e.clientX, e.clientY, [
      { label: proj._expanded ? '折叠' : '展开', action: function () { toggleFolderEntry(proj); } },
      { label: '打开文件所在位置', action: function () {
          if (proj.folderPath && window.api && window.api.openLocalFile) window.api.openLocalFile(proj.folderPath);
          else showToast('文件夹路径不存在');
      } }
    ]);
    return;
  }

  // 项目文件夹可展开/折叠查看内容；.astroknot 压缩包项目不可展开
  const expandItems = _isExpandableFolderEntry(proj)
    ? [{ label: proj._expanded ? '折叠' : '展开', action: function () { toggleFolderEntry(proj); } }, { sep: true }]
    : [];

  showItemContextMenu(e.clientX, e.clientY, [
    ...expandItems,
    { label: '新建项目', action: actionNewProject },
    { label: '加载项目', action: actionLoadProject },
    { label: '导入 Markdown', action: actionImportMarkdown },
    { sep: true },
    { label: '全部保存', action: actionSaveAll },
    { label: '保存此项目', action: function () { actionSaveProject(proj); } },
    { label: '复制项目', action: function () { copyProjectToClipboard(projId); } },
    { label: '剪切项目', action: function () { cutProjectToClipboard(projId); } },
    { label: '粘贴项目', disabled: !canPasteProject(), action: function () { pasteProjectFromClipboard(); } },
    { label: '重命名', action: function () { startRename(projectItem); } },
    { label: '把该项目添加为当前项目的节点', action: async function () {
        if (!proj) return;
        const curProj = appState.projects.find(p => p.id === appState.currentProjectId);
        if (!curProj || !appState.methodsTree) {
          showToast('请先打开一个项目');
          return;
        }
        if (proj.id === curProj.id) {
          showToast('不能将当前项目添加为自身的节点');
          return;
        }
        if (!window.api?.embedProjectIntoProject) {
          showToast('当前环境不支持物理嵌套项目');
          return;
        }
        if (typeof window.createNodeInProject !== 'function') {
          showToast('无法创建节点：项目未加载');
          return;
        }
        const sourcePath = proj.folderPath || proj.archivePath;
        if (!sourcePath) {
          showToast('该项目尚未保存到磁盘');
          return;
        }
        saveCurrentProjectData();
        // 当前项目尚未保存到磁盘时自动创建文件夹并落盘（嵌套项目需要父项目文件夹）
        if (!(await ensureCurrentProjectOnDisk())) return;
        const embeddedId = generateEmbeddedId();
        let embedRes;
        try {
          embedRes = await window.api.embedProjectIntoProject({
            ownerFolderPath: curProj.folderPath,
            sourcePath,
            embeddedId
          });
        } catch (err) {
          showToast('嵌入项目失败: ' + (err?.message || err));
          return;
        }
        if (!embedRes || !embedRes.success) {
          showToast(embedRes?.error || '嵌入项目失败');
          return;
        }
        const finalId = embedRes.embeddedId || embeddedId;
        const finalName = embedRes.name || proj.name || '未命名项目';
        registerEmbeddedProjects(curProj.folderPath, [{
          id: finalId,
          name: finalName,
          folderPath: embedRes.folderPath
        }]);
        // 新节点放在当前视口中心（2D/3D 通用的 2D 位置登记），
        // 避免 placeNodeIn2D 回退到画布右键旧坐标导致节点落在视口外
        const tf = appState.view2DTransform;
        appState._isSidebarContextMenu = true;
        appState._sidebarWorldPos = tf && tf.scale
          ? { x: -tf.offsetX / tf.scale, y: -tf.offsetY / tf.scale }
          : { x: 0, y: 0 };
        const newNode = window.createNodeInProject({
          name: finalName,
          desc: '知识网络项目',
          sizeScale: 1.0,
          parentId: null,
          offsetX: 100, offsetY: 0,
          // 关联项目标记随创建写入（createNodeMesh 之前），首次创建即渲染星系盘并支持双击切换
          linkedProjectId: finalId,
          linkedProjectPath: embedRes.folderPath
        });
        if (newNode) showToast('已添加为节点: ' + newNode.name);
    }},
    { sep: true },
    { label: '打开文件所在位置', action: function () {
        if (!proj) return;
        // 单文件容器项目：定位到原 .astroknot 文件；普通项目：定位到项目文件夹
        const targetPath = proj.archivePath || proj.folderPath;
        if (targetPath && window.api && window.api.showFileInFolder) {
          window.api.showFileInFolder(targetPath);
        } else {
          showToast('项目尚未保存到磁盘');
        }
    }},
    { label: '导出为 .astroknot 文件', action: async function () {
        if (!proj) return;
        const { exportProjectToArchive } = await import('../module9_FileIO.js');
        await exportProjectToArchive(proj);
    }},
    { label: '另存为...', action: async function () {
        if (!proj) return;
        const folderPath = proj.folderPath;
        const projectName = proj.name || 'knowledge_graph';
        if (!folderPath) {
          showToast('项目尚未保存，请先保存');
          return;
        }
        if (window.api && window.api.saveProjectAs) {
          const result = await window.api.saveProjectAs(folderPath, projectName);
          if (!result.canceled) {
            showToast('项目已另存为: ' + result.path);
          }
        }
    }},
    { sep: true },
    { label: '删除', title: '普通点击移入回收站；按住 Shift 永久删除', action: function (e) { deleteProject(projId, e && e.shiftKey); } }
  ]);
}

// 网络项目面板空白处右键：除新建项目/加载项目/导入 Markdown/打开文件所在位置外，其余选项变暗
function projectPanelContextMenuHandler(e) {
  if (e.target.closest('.project-item, .folder-tree-node')) return; // 项目项/文件夹树节点单独处理
  if (e.target.closest('input, button, textarea, select')) return; // 输入框/按钮保留系统默认菜单
  e.preventDefault();
  e.stopPropagation();
  hideItemContextMenu();
  showItemContextMenu(e.clientX, e.clientY, [
    { label: '新建项目', action: actionNewProject },
    { label: '加载项目', action: actionLoadProject },
    { label: '导入 Markdown', action: actionImportMarkdown },
    { label: '打开文件所在位置', action: actionOpenProjectsDir },
    { label: '全部保存', action: actionSaveAll },
    { sep: true },
    { label: '保存此项目', disabled: true },
    { label: '复制项目', disabled: true },
    { label: '剪切项目', disabled: true },
    { label: '粘贴项目', disabled: !canPasteProject(), action: actionPasteProject },
    { label: '重命名', disabled: true },
    { label: '把该项目添加为当前项目的节点', disabled: true },
    { sep: true },
    { label: '导出为 .astroknot 文件', disabled: true },
    { label: '另存为...', disabled: true },
    { sep: true },
    { label: '删除', disabled: true }
  ]);
}

// 用捕获阶段的 pointerdown 监听：即使点击落在 3D/2D 画布等会阻止冒泡的区域，右键菜单也能立即关闭
document.addEventListener('pointerdown', function (e) {
  let menu = document.getElementById('itemContextMenu');
  if (menu && menu.style.display !== 'none' && !menu.contains(e.target)) {
    menu.style.display = 'none';
  }
}, true);

window.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    hideItemContextMenu();
  }
});
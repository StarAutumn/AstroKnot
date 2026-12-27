// ============================================================
//  TreeData：模块2（数据结构、常量与核心数据管理）统一出口
//  由 module2_TreeData.js 拆分，对外 API 通过本文件统一导出
// ============================================================
import { appState } from '../module0_AppState.js';
import * as THREE from 'three';
import { saveCurrentProjectData } from './persistence.js';
import { loadProject } from './loadProject.js';
import { renderProjectList, bindProjectListEvents } from './project-ui.js';
import { _restoreFromLocalStorage, _WEB_PROJECTS_KEY } from './web-mode.js';
import { registerEmbeddedProjects } from './embedded.js';

export { createEmptyTree, getEmptyProjectData, ensureNodeDefaults, clonePositions, cloneProjectData, countDescendants } from './data-factory.js';
export { saveCurrentProjectData, getEmergencySnapshot } from './persistence.js';
export { loadProject } from './loadProject.js';
export { createNewProject, copyCurrentProject, deleteProject, addRestoredProject, ensureCurrentProjectOnDisk } from './project-crud.js';
export { renderProjectList, bindProjectListEvents, escapeHtml, hideItemContextMenu, showItemContextMenu } from './project-ui.js';
export { registerEmbeddedProjects, pruneOrphanEmbeddedProjects, generateEmbeddedId, normProjectPath } from './embedded.js';
export { _getWebTrash, _restoreWebTrash, _permanentDeleteWebTrash, _emptyWebTrash } from './web-mode.js';

// ============================================================
//  从资源管理器打开项目（.astroknot 入口 / 文件夹右键「用 AstroKnot 打开」）
// ============================================================
function _normProjectPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * 解析项目节点（linkedProjectId）对应的目标项目：
 * 1) 按 linkedProjectId 精确匹配（同一次运行内有效）
 * 2) 按 linkedProjectPath 回退（重启后项目 id 会重新生成，磁盘路径持久有效）
 * 3) 按节点名称回退（旧数据没有 linkedProjectPath 时）
 * 命中后回写最新的 linkedProjectId / linkedProjectPath，便于后续命中
 */
export function resolveLinkedProject(node) {
  if (!node) return null;
  const projects = (appState.projects || []).filter(p => p.kind !== 'folder');
  const bind = (target) => {
    if (!target) return null;
    if (node.linkedProjectId !== target.id) node.linkedProjectId = target.id;
    if (!node.linkedProjectPath) node.linkedProjectPath = target.archivePath || target.folderPath || '';
    return target;
  };
  if (node.linkedProjectId) {
    const byId = projects.find(p => p.id === node.linkedProjectId);
    if (byId) return bind(byId);
  }
  const lp = _normProjectPath(node.linkedProjectPath);
  if (lp) {
    const byPath = projects.find(p =>
      _normProjectPath(p.archivePath) === lp || _normProjectPath(p.folderPath) === lp);
    if (byPath) return bind(byPath);
  }
  if (node.name) {
    const byName = projects.find(p => p.name === node.name);
    if (byName) return bind(byName);
  }
  return null;
}

// 项目是否位于指定目录内（比较 folderPath 或 archivePath）
function _isPathInDir(proj, dir) {
  const d = _normProjectPath(dir);
  if (!proj || !d) return false;
  const inDir = (x) => {
    const n = _normProjectPath(x);
    return !!n && (n === d || n.startsWith(d + '/'));
  };
  return inDir(proj.folderPath) || inDir(proj.archivePath);
}

export async function openProjectFromFolder(folderPath) {
  if (!folderPath || !window.api?.loadProjectFromFolder) return;
  const { showToast } = await import('../SelectAndEdit/index.js');
  // 打开项目后需要关闭开始首页（否则启动时从资源管理器打开项目会停在开始首页后面）
  const closeStartPage = async () => {
    try {
      const { hideStartPage } = await import('../StartPage/index.js');
      hideStartPage();
    } catch (_) {}
  };
  const findExisting = (p) => appState.projects.find(x =>
    (x.folderPath && _normProjectPath(x.folderPath) === _normProjectPath(p)) ||
    (x.archivePath && _normProjectPath(x.archivePath) === _normProjectPath(p)));
  // 已在项目列表中且数据已加载：直接切换（轻量条目走下面的加载流程）
  const existing = findExisting(folderPath);
  if (existing && existing.data) {
    await closeStartPage();
    if (appState.currentProjectId === existing.id) return;
    loadProject(existing.id);
    return;
  }
  try {
    const result = await window.api.loadProjectFromFolder(folderPath);
    if (!result || !result.success) {
      showToast('打开项目失败: ' + (result?.error || '未知错误'));
      return;
    }
    const realFolder = result.folderPath || folderPath;
    const archivePath = result.archivePath || (existing && existing.archivePath) || null;
    // 按解析后的实际路径 / 原压缩包路径匹配已有条目，避免同一项目出现重复列表项
    const target = findExisting(realFolder) || (archivePath ? findExisting(archivePath) : null) || existing || null;
    if (target) {
      target.folderPath = realFolder;
      if (archivePath) target.archivePath = archivePath;
    }
    const { applyLoadedData } = await import('../module9_FileIO.js');
    registerEmbeddedProjects(realFolder, result.embeddedProjects);
    applyLoadedData(result.data, result.folderName || result.data?.projectName || '未命名', realFolder, archivePath, result.embeddedProjects);
    await closeStartPage();
  } catch (err) {
    showToast('打开项目失败: ' + (err?.message || err));
  }
}

export function initProjectOpenFromExplorer() {
  if (!window.api) return;
  if (window.api.onOpenProjectFromExplorer) {
    window.api.onOpenProjectFromExplorer(function (folderPath) {
      openProjectFromFolder(folderPath);
    });
  }
  if (window.api.getPendingOpenProject) {
    window.api.getPendingOpenProject().then(function (folderPath) {
      if (folderPath) openProjectFromFolder(folderPath);
    }).catch(function () {});
  }
}

/**
 * 初始化项目（应用启动时调用）
 * 尝试恢复已保存的项目，如果没有项目则不创建默认项目
 * @returns {boolean} 是否成功加载了项目
 */
export function initProjects() {
  // ── Web 环境：优先从 localStorage 恢复 ──
  const restored = _restoreFromLocalStorage();
  if (restored) {
    for (const p of restored) {
      appState.projects.push(p);
    }
    const currentId = localStorage.getItem(_WEB_PROJECTS_KEY + '_current') || appState.projects[0]?.id;
    loadProject(currentId);
    console.log('[Web持久化] 已从 localStorage 恢复', restored.length, '个项目');
  }
  
  // ★ 绑定项目搜索
  const si = document.getElementById('projectSearchInput');
  if (si) si.addEventListener('input', renderProjectList);

  // ★ 绑定「项目目录」切换按钮（选择文件夹作为新的项目库目录）
  const dirBtn = document.getElementById('changeProjectDirBtn');
  if (dirBtn) {
    dirBtn.addEventListener('click', async () => {
      if (!window.api?.selectFolder || !window.api?.setProjectsDir) return;
      const { showToast } = await import('../SelectAndEdit/index.js');
      try {
        const picked = await window.api.selectFolder();
        if (!picked || picked.canceled || !picked.path) return;
        const res = await window.api.setProjectsDir(picked.path);
        if (!res || !res.success) {
          showToast('设置项目目录失败: ' + (res?.error || '未知错误'));
          return;
        }
        appState.currentProjectSavePath = res.path;
        try {
          const { saveSettingsToStorage } = await import('../UI/Theme.js');
          saveSettingsToStorage();
        } catch (_) {}
        await refreshProjectDirDisplay();
        // 重新扫描新目录的项目列表：未加载的旧目录条目直接移除；
        // 已打开的项目（含当前项目）若不在新目录中则从列表隐藏（仍保留在内存中供保存/撤销）
        for (let i = appState.projects.length - 1; i >= 0; i--) {
          const p = appState.projects[i];
          if (!p.data) {
            appState.projects.splice(i, 1);
          } else {
            p.hiddenFromList = !_isPathInDir(p, res.path);
          }
        }
        await loadProjectListFromDisk();
        renderProjectList();
        showToast('项目目录已切换: ' + res.path);
      } catch (err) {
        showToast('设置项目目录失败: ' + (err?.message || err));
      }
    });
  }
  refreshProjectDirDisplay();

  // ★ 绑定项目列表事件（使用事件委托）
  bindProjectListEvents();
  
  // 返回是否有项目加载
  return appState.projects.length > 0;
}

/**
 * 刷新 AstroKnot 菜单里的「项目目录」显示（主进程 projectsDir）
 */
export async function refreshProjectDirDisplay() {
  const el = document.getElementById('projectDirPath');
  if (!el) return;
  if (!window.__ELECTRON__ || !window.api?.getProjectsDir) {
    const bar = document.getElementById('projectDirBar');
    if (bar) bar.style.display = 'none';
    return;
  }
  try {
    const dir = await window.api.getProjectsDir();
    const s = String(dir || '');
    // 路径较长时只显示尾部（如 …\AstroKnot-Data\projects），完整路径放在 tooltip
    el.textContent = s.length > 26 ? '…' + s.slice(-25) : s;
    el.title = s;
  } catch (_) {}
}
window.refreshProjectDirDisplay = refreshProjectDirDisplay;

/**
 * Electron 环境下从磁盘加载项目列表（仅元数据，不加载完整数据）
 * 供启动时填充最近项目列表使用
 */
export async function loadProjectListFromDisk() {
  if (!window.__ELECTRON__ || !window.api?.listProjects) return;
  try {
    const res = await window.api.listProjects();
    if (!res || !res.list || res.list.length === 0) return;
    // 只添加不在 appState.projects 中的项目（按 folderPath 去重）
    const existingPaths = new Set(appState.projects.filter(p => p.folderPath).map(p => p.folderPath));
    for (const item of res.list) {
      if (existingPaths.has(item.folderPath)) continue;
      appState.projects.push({
        id: 'disk_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        name: item.name,
        folderPath: item.folderPath,
        archivePath: item.archivePath || null,
        nodeCount: typeof item.nodeCount === 'number' ? item.nodeCount : null,
        kind: item.kind || (item.archivePath ? 'archive' : 'project'),
        data: null,  // 延迟加载：点击打开时才从磁盘读取完整数据
        _savedUndoLength: 0  // 磁盘上的项目视为"干净"状态
      });
    }
    renderProjectList();
  } catch (e) {
    console.warn('[项目列表] 从磁盘加载失败:', e);
  }
}
// 暴露给同步模块在下载后刷新项目列表
window.loadProjectListFromDisk = loadProjectListFromDisk;

/**
 * 从应急备份快照恢复为当前项目
 * @param {Object} snapshotData - emergency-restore 返回的 snapshot 对象
 * @param {string} [projectName] - 备份时的项目名
 */
export function restoreEmergencySnapshot(snapshotData, projectName) {
  if (!snapshotData || !snapshotData.methodsTree) return;
  // 构造与 loadProject 兼容的 data（positions 需转回 Map<Vector3>）
  const posMap = new Map();
  if (snapshotData.positions) {
    for (const id in snapshotData.positions) {
      const p = snapshotData.positions[id];
      posMap.set(id, new THREE.Vector3(p.x, p.y, p.z));
    }
  }
  const data = {
    methodsTree: snapshotData.methodsTree,
    crossEdges: snapshotData.crossEdges || [],
    positions: posMap,
    positions2D: snapshotData.positions2D || {},
    collapsed2D: snapshotData.collapsed2D || [],
    nodeRichContents: snapshotData.nodeRichContents || {},
    nodeOverlayImages: snapshotData.nodeOverlayImages || {},
    nodeFileSystems: snapshotData.nodeFileSystems || {},
    nodeHtmlSources: snapshotData.nodeHtmlSources || {},
    nodeActiveModes: snapshotData.nodeActiveModes || {},
    layers: (snapshotData.layers || []).map(l => ({
      id: l.id, name: l.name, order: l.order,
      nodeIds: new Set(l.nodeIds || []),
      positions2D: new Map(Object.entries(l.positions2D || {}))
    })),
    currentLayerId: snapshotData.currentLayerId || null,
    treeEdgeLabels: snapshotData.treeEdgeLabels || {},
    treeEdgePegOffsets: snapshotData.treeEdgePegOffsets || {},
    cameraView: snapshotData.cameraView || { position: { x: 0, y: 4.5, z: 8 }, target: { x: 0, y: 0.2, z: 0 } }
  };
  // 先保存当前项目（避免丢失未落盘数据）
  if (appState.currentProjectId) saveCurrentProjectData();
  // 创建一个新项目承载恢复的数据
  const newId = 'restored_' + Date.now();
  appState.projects.push({ id: newId, name: (projectName || '恢复的项目') + ' (恢复)', data: data });
  loadProject(newId);
  renderProjectList();
}
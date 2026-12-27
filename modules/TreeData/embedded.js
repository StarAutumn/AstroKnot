// ============================================================
//  TreeData/embedded.js — 物理嵌套项目（embedded/{id}）登记与清理
//  嵌套项目以独立文件夹保存在父项目 embedded/ 下，这里负责：
//   1) 加载父项目时把嵌套项目登记为隐藏项目（id = 文件夹名，与节点 linkedProjectId 对应）
//   2) 保存父项目时清理已删除节点对应的嵌套项目登记
// ============================================================
import { appState } from '../module0_AppState.js';

export function normProjectPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function generateEmbeddedId() {
  return 'emb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
}

/**
 * 登记物理嵌套项目（隐藏，不在项目列表显示；id = 文件夹名，与节点 linkedProjectId 对应）
 * @param {string} ownerFolderPath 父项目文件夹路径
 * @param {Array<{id:string,name:string,folderPath:string}>} list
 */
export function registerEmbeddedProjects(ownerFolderPath, list) {
  if (!Array.isArray(list) || !list.length) return;
  for (const item of list) {
    if (!item || !item.folderPath) continue;
    const fp = normProjectPath(item.folderPath);
    let proj = appState.projects.find(p => p.folderPath && normProjectPath(p.folderPath) === fp);
    if (!proj) {
      const id = item.id || generateEmbeddedId();
      proj = {
        id,
        name: item.name || '未命名项目',
        folderPath: item.folderPath,
        archivePath: item.archivePath || null,
        data: null,
        embedded: true,
        embeddedParentPath: ownerFolderPath,
        hiddenFromList: true,
        _savedUndoLength: 0
      };
      appState.projects.push(proj);
    } else {
      proj.embedded = true;
      proj.embeddedParentPath = ownerFolderPath;
      proj.hiddenFromList = true;
      if (item.archivePath) proj.archivePath = item.archivePath;
    }
  }
}

/** 收集节点树中仍被引用的 linkedProjectId 集合 */
export function collectReferencedLinkedIds(tree) {
  const ids = new Set();
  const walk = (n) => {
    if (!n) return;
    if (n.linkedProjectId) ids.add(String(n.linkedProjectId));
    if (Array.isArray(n.children)) n.children.forEach(walk);
  };
  walk(tree);
  return ids;
}

function _removeEmbeddedEntry(proj) {
  // 先递归移除其下嵌套登记
  const childPath = normProjectPath(proj.folderPath);
  if (childPath) {
    for (let i = appState.projects.length - 1; i >= 0; i--) {
      const p = appState.projects[i];
      if (p !== proj && p.embedded && normProjectPath(p.embeddedParentPath) === childPath) {
        _removeEmbeddedEntry(p);
      }
    }
  }
  const idx = appState.projects.indexOf(proj);
  if (idx >= 0) appState.projects.splice(idx, 1);
}

/**
 * 删除父项目时，同步移除其物理嵌套子项目的内存登记（递归）
 */
export function removeEmbeddedProjectsOf(ownerFolderPath) {
  const ownerNorm = normProjectPath(ownerFolderPath);
  if (!ownerNorm) return;
  for (let i = appState.projects.length - 1; i >= 0; i--) {
    const p = appState.projects[i];
    if (p.embedded && normProjectPath(p.embeddedParentPath) === ownerNorm) {
      _removeEmbeddedEntry(p);
    }
  }
}

/**
 * 移除单个已登记的嵌套项目及其子嵌套项目（删除项目节点时调用）
 */
export function removeEmbeddedProjectEntry(ownerFolderPath, embeddedId) {
  const ownerNorm = normProjectPath(ownerFolderPath);
  if (!ownerNorm || !embeddedId) return false;
  const target = (appState.projects || []).find(p =>
    p.embedded &&
    p.id === embeddedId &&
    normProjectPath(p.embeddedParentPath) === ownerNorm
  );
  if (!target) return false;
  _removeEmbeddedEntry(target);
  return true;
}

/**
 * 清理已删除节点对应的嵌套项目登记（保存项目时调用）
 * @param {object} ownerProj 父项目对象（需含 data.methodsTree 与 folderPath）
 */
export function pruneOrphanEmbeddedProjects(ownerProj) {
  if (!ownerProj || !ownerProj.data || !ownerProj.folderPath) return;
  const ownerNorm = normProjectPath(ownerProj.folderPath);
  const referenced = collectReferencedLinkedIds(ownerProj.data.methodsTree);
  for (let i = appState.projects.length - 1; i >= 0; i--) {
    const p = appState.projects[i];
    if (!p.embedded) continue;
    if (normProjectPath(p.embeddedParentPath) !== ownerNorm) continue;
    if (referenced.has(String(p.id))) continue;
    if (p.id === appState.currentProjectId) continue; // 正在编辑中的嵌套项目不清理
    _removeEmbeddedEntry(p);
  }
}

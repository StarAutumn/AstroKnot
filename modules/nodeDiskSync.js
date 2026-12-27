// ============================================================
//  节点级实时磁盘同步：监听节点增删事件，增量同步到磁盘
//  策略：
//    1. 节点创建/删除 → 由各入口派发 astroknot-node-created / astroknot-node-deleted
//    2. 本模块监听上述事件，调用 IPC 增删 nodes/{id} 文件夹
//    3. 仅当 folderPath 存在时执行（阶段1：已保存项目）
//    4. content.html 的实时写入由 richEditor/init.js 防抖处理（本模块不涉及）
//  错误处理：best-effort，console.warn 记录，不弹 toast；全量保存作为对账点
// ============================================================

import { appState } from './module0_AppState.js';
import { removeEmbeddedProjectEntry } from './TreeData/embedded.js';

let _initialized = false;

/**
 * 获取当前项目文件夹路径（未保存项目返回 null）
 */
function _getProjectFolderPath() {
  const proj = appState.projects?.find(p => p.id === appState.currentProjectId);
  return proj?.folderPath || null;
}

// 与主进程 getNodeFolderName 规则保持一致：{安全节点名}_{id前8位}
function _sanitizeNodeFolderName(name) {
  return String(name || '未命名').replace(/[<>:"\\/|?*]/g, '_').slice(0, 50) || '未命名';
}
function _nodeFolderName(node) {
  return _sanitizeNodeFolderName(node.name) + '_' + String(node.id).slice(0, 8);
}

/**
 * 处理节点创建事件：在磁盘上创建 nodes/{节点名称_[nodeId前8位]} 文件夹
 * 若节点携带 richContent（粘贴场景），顺带写入 content.html
 */
async function handleNodeCreated(e) {
  const { nodeId, node } = e.detail || {};
  if (!nodeId) return;
  const folderPath = _getProjectFolderPath();
  if (!folderPath) return;  // 阶段1：未保存项目跳过

  // 防御：节点已不在 nodeMap（撤销竞态）则跳过
  const targetNode = node || appState.nodeMap.get(nodeId);
  if (!targetNode) return;

  if (!window.api?.createNodeFolder) return;
  try {
    const result = await window.api.createNodeFolder(folderPath, targetNode);
    if (!result.success && !result.skipped) {
      console.warn('[节点磁盘同步] 创建文件夹失败:', nodeId, result.error);
      return;
    }
    // 粘贴场景：节点携带 richContent 时顺带写入 content.html
    if (targetNode.richContent && window.api?.writeNodeContent) {
      try {
        await window.api.writeNodeContent(folderPath, targetNode, targetNode.richContent);
      } catch (err) {
        console.warn('[节点磁盘同步] 写入 content.html 失败:', nodeId, err);
      }
    }
  } catch (err) {
    console.warn('[节点磁盘同步] 创建文件夹异常:', nodeId, err);
  }
}

/**
 * 处理节点删除事件：批量删除 nodes/{id} 文件夹
 * detail.nodes: [{id, name}]（须在节点从 nodeMap 移除前捕获，主进程按 name+id 生成文件夹名）
 */
async function handleNodeDeleted(e) {
  const { nodes } = e.detail || {};
  if (!Array.isArray(nodes) || nodes.length === 0) return;
  const folderPath = _getProjectFolderPath();
  if (!folderPath) return;

  if (!window.api?.deleteNodeFolder) return;
  // 仍存活节点的文件夹名：供主进程清理历史残留目录时避免误删
  const aliveFolderNames = [];
  if (appState.nodeMap) {
    for (const n of appState.nodeMap.values()) {
      if (n && n.id) aliveFolderNames.push(_nodeFolderName(n));
    }
  }
  const ownerNorm = String(folderPath || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  for (const node of nodes) {
    if (!node || !node.id) continue;
    // 项目节点：若指向当前项目 embedded/ 下的嵌套项目，同步删除磁盘上的嵌套项目目录/文件
    if (node.linkedProjectId && window.api?.removeEmbeddedProject) {
      const embeddedProj = (appState.projects || []).find(p =>
        p.embedded && p.id === node.linkedProjectId &&
        String(p.embeddedParentPath || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() === ownerNorm
      );
      if (embeddedProj) {
        try {
          await window.api.removeEmbeddedProject(folderPath, node.linkedProjectId);
          removeEmbeddedProjectEntry(folderPath, node.linkedProjectId);
          try {
            const { refreshProjectFolderTree } = await import('./TreeData/project-ui.js');
            await refreshProjectFolderTree();
          } catch (_) {}
        } catch (err) {
          console.warn('[节点磁盘同步] 删除嵌套项目异常:', node.id, err);
        }
      }
    }
    try {
      const result = await window.api.deleteNodeFolder(folderPath, node, aliveFolderNames);
      if (!result.success && !result.skipped) {
        console.warn('[节点磁盘同步] 删除文件夹失败:', node.id, result.error);
      }
    } catch (err) {
      console.warn('[节点磁盘同步] 删除文件夹异常:', node.id, err);
    }
  }
}

/**
 * 处理节点改名事件：同步重命名磁盘上的节点文件夹
 * detail: { nodeId, oldName, newName }
 */
async function handleNodeRenamed(e) {
  const { nodeId, oldName, newName } = e.detail || {};
  if (!nodeId || !newName || oldName === newName) return;
  const folderPath = _getProjectFolderPath();
  if (!folderPath) return;

  if (!window.api?.renameNodeFolder) return;
  try {
    const result = await window.api.renameNodeFolder(folderPath, nodeId, oldName || '', newName);
    if (!result.success && !result.skipped) {
      console.warn('[节点磁盘同步] 重命名文件夹失败:', nodeId, result.error);
    }
  } catch (err) {
    console.warn('[节点磁盘同步] 重命名文件夹异常:', nodeId, err);
  }
}

/**
 * 初始化节点磁盘同步：注册事件监听
 */
export function initNodeDiskSync() {
  if (_initialized) return;
  _initialized = true;
  window.addEventListener('astroknot-node-created', handleNodeCreated);
  window.addEventListener('astroknot-node-deleted', handleNodeDeleted);
  window.addEventListener('astroknot-node-renamed', handleNodeRenamed);
}

// ============================================================
//  模块6 子模块：场景构建 (从树数据构建完整 3D 场景)
// ============================================================
import { appState } from '../module0_AppState.js';
import { createNodeMesh, destroyNodeMesh, generateRandomPosition } from './nodes/index.js';
import { rebuildAllLines } from './LineManager.js';

/**
 * 旧版项目节点兼容升级：早期「把项目添加为节点」创建的节点没有 linkedProjectId
 * 标记字段，导致星系盘样式与双击切换不生效。按 desc 特征 + 名称精确匹配项目
 * 补写标记（幂等）。挂载在 buildSceneFromTree 入口，覆盖加载/热更新恢复/撤销
 * 等所有树重建路径。
 */
function upgradeLegacyProjectNodes() {
  for (const node of appState.nodeMap.values()) {
    if (node.linkedProjectId) continue;
    if (node.desc !== '知识网络项目' && node.desc !== '📁 知识网络项目') continue;
    const target = appState.projects.find(p => p.name === node.name);
    if (target) node.linkedProjectId = target.id;
  }
}

export function buildSceneFromTree() {
  upgradeLegacyProjectNodes();
  for (let id of appState.nodeMeshes.keys()) destroyNodeMesh(id);
  function traverse(node) {
    if (node.id !== appState.VIRTUAL_ROOT_ID) {
      let pos = appState.positions.get(node.id);
      if (!pos) {
        let existing = Array.from(appState.positions.values());
        pos = generateRandomPosition(existing);
        appState.positions.set(node.id, pos);
      }
      createNodeMesh(node, pos);
    }
    if (node.children) node.children.forEach(traverse);
  }
  traverse(appState.methodsTree);
  rebuildAllLines();
}

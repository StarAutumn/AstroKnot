// ============================================================
//  MoveMode / event-bindings / blank-context-menu.js
//  空白处右键菜单：添加根节点/步骤根/块根/视频/块步骤、粘贴、设置、应用库
// ============================================================

import { hideBlankContextMenu } from '../../../module8_ContextMenu.js';
import { appState } from '../../../module0_AppState.js';
import { showToast } from '../../../SelectAndEdit/index.js';
import { showItemContextMenu, registerEmbeddedProjects, generateEmbeddedId, ensureCurrentProjectOnDisk } from '../../../TreeData/index.js';
import { showPrompt } from '../../../module4_Confirm.js';
import {
  createNodeInProject, getNextRootName
} from '../node-factory.js';
import { pasteNodes } from '../clipboard.js';

// 确保当前项目已落盘（物理嵌套需要父项目文件夹；未保存时自动创建，不弹保存对话框）
async function ensureCurrentProjectSaved() {
  if (!window.api?.embedProjectIntoProject) {
    showToast('当前环境不支持物理嵌套项目');
    return null;
  }
  if (typeof window.createNodeInProject !== 'function') {
    showToast('无法创建节点：项目未加载');
    return null;
  }
  return await ensureCurrentProjectOnDisk();
}

// 登记嵌套项目并创建关联项目节点
function createEmbeddedProjectNode(curProj, embedRes, embeddedId, fallbackName) {
  const finalId = embedRes.embeddedId || embeddedId;
  const finalName = embedRes.name || fallbackName || '未命名项目';
  registerEmbeddedProjects(curProj.folderPath, [{
    id: finalId,
    name: finalName,
    folderPath: embedRes.folderPath,
    archivePath: embedRes.archivePath || null
  }]);
  const tf = appState.view2DTransform;
  appState._isSidebarContextMenu = true;
  appState._sidebarWorldPos = tf && tf.scale
    ? { x: -tf.offsetX / tf.scale, y: -tf.offsetY / tf.scale }
    : { x: 0, y: 0 };
  const newNode = createNodeInProject({
    name: finalName,
    desc: '知识网络项目',
    sizeScale: 1.0,
    parentId: null,
    offsetX: 100, offsetY: 0,
    linkedProjectId: finalId,
    linkedProjectPath: embedRes.archivePath || embedRes.folderPath
  });
  if (newNode) showToast('已新增项目节点: ' + newNode.name);
}

// 选择项目来源（mode: 'archive' = .astroknot 文件 / 'folder' = 项目文件夹），
// 物理嵌入当前项目 embedded/ 并创建关联项目节点
async function chooseProjectNodeSource(mode) {
  if (!window.api?.selectProjectNodeSource) {
    showToast('当前环境不支持选择项目');
    return;
  }
  let res;
  try {
    res = await window.api.selectProjectNodeSource(mode);
  } catch (err) {
    showToast('选择项目失败: ' + (err?.message || err));
    return;
  }
  if (!res || res.canceled) return;
  if (!res.success) {
    showToast(res.error || '选择项目失败');
    return;
  }
  const curProj = await ensureCurrentProjectSaved();
  if (!curProj) return;
  const sourcePath = res.folderPath || res.sourcePath;
  if (!sourcePath) {
    showToast('所选项目路径无效');
    return;
  }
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
  createEmbeddedProjectNode(curProj, embedRes, embeddedId, res.name);
}

// 在当前项目内新建一个空项目并物理嵌入，创建关联项目节点
// format: 'folder' = 文件夹形式；'archive' = .astroknot 单文件容器
async function createNewEmbeddedProject(projectName, format) {
  if (!window.api?.createEmbeddedProject) {
    showToast('当前环境不支持物理嵌套项目');
    return;
  }
  const curProj = await ensureCurrentProjectSaved();
  if (!curProj) return;
  const embeddedId = generateEmbeddedId();
  let res;
  try {
    res = await window.api.createEmbeddedProject({
      ownerFolderPath: curProj.folderPath,
      embeddedId,
      projectName,
      format: format || 'folder'
    });
  } catch (err) {
    showToast('新增项目失败: ' + (err?.message || err));
    return;
  }
  if (!res || !res.success) {
    showToast(res?.error || '新增项目失败');
    return;
  }
  createEmbeddedProjectNode(curProj, res, embeddedId, projectName);
}

export function bindBlankContextMenu() {
  // ---- 添加根节点按钮 ----
  const addRootBtn = document.getElementById('addRootNodeBtn');
  if (addRootBtn) {
    addRootBtn.addEventListener('click', () => createNodeInProject({ name: getNextRootName(), desc: '顶层节点', sizeScale: 1.5 }));
  }

  // ---- 新增项目节点按钮：弹出二级菜单选择 .astroknot 文件 或 项目文件夹（一级菜单保持显示） ----
  const addProjectNodeBtn = document.getElementById('addProjectNodeBtn');
  if (addProjectNodeBtn) {
    addProjectNodeBtn.addEventListener('click', () => {
      const rect = addProjectNodeBtn.getBoundingClientRect();
      showItemContextMenu(rect.right + 4, rect.top, [
        { label: '新增项目（文件夹形式）', action: () => {
          hideBlankContextMenu();
          showPrompt('请输入新项目名称', '新项目', (name) => {
            if (name) createNewEmbeddedProject(name, 'folder');
          });
        }},
        { label: '新增项目（.astroknot格式）', action: () => {
          hideBlankContextMenu();
          showPrompt('请输入新项目名称', '新项目', (name) => {
            if (name) createNewEmbeddedProject(name, 'archive');
          });
        }},
        { label: '选择 .astroknot 文件', action: () => { hideBlankContextMenu(); chooseProjectNodeSource('archive'); } },
        { label: '选择项目文件夹', action: () => { hideBlankContextMenu(); chooseProjectNodeSource('folder'); } }
      ]);
    });
  }

  const addStepRootBtn = document.getElementById('addStepRootNodeBtn');
  if (addStepRootBtn) {
    addStepRootBtn.addEventListener('click', () => createNodeInProject({ name: '下一步1', desc: '步骤节点', sizeScale: 1.5, isStepFlow: true }));
  }

  const addBlockRootBtn = document.getElementById('addBlockRootNodeBtn');
  if (addBlockRootBtn) {
    addBlockRootBtn.addEventListener('click', () => createNodeInProject({ name: '新块节点', desc: '块编辑器节点', sizeScale: 1.5, nodeType: 'block' }));
  }

  const addVideoRootBtn = document.getElementById('addVideoRootNodeBtn');
  if (addVideoRootBtn) {
    addVideoRootBtn.addEventListener('click', () => createNodeInProject({ name: '新视频块节点', desc: '视频播放器节点', sizeScale: 1.5, nodeType: 'block', blockType: 'video' }));
  }

  const addBlockStepRootBtn = document.getElementById('addBlockStepRootNodeBtn');
  if (addBlockStepRootBtn) {
    addBlockStepRootBtn.addEventListener('click', () => createNodeInProject({ name: '块步骤 1', desc: '块编辑器步骤节点', sizeScale: 1.5, nodeType: 'block', isStepFlow: true }));
  }

  // ---- 粘贴节点 ----
  const pasteBtn = document.getElementById('pasteNodeBtn');
  if (pasteBtn) {
    pasteBtn.addEventListener('click', () => {
      pasteNodes();
      hideBlankContextMenu();
    });
  }

  // ---- 设置 ----
  const blankSettingsBtn = document.getElementById('blankSettingsBtn');
  if (blankSettingsBtn) {
    blankSettingsBtn.addEventListener('click', () => {
      hideBlankContextMenu();
      const glowBtn = document.getElementById('toggleNodeGlowBtn');
      if (glowBtn) glowBtn.click();
    });
  }

  // ---- 应用库操作 ----
  const blankAppImportBtn = document.getElementById('blankAppImportBtn');
  if (blankAppImportBtn) {
    blankAppImportBtn.addEventListener('click', () => {
      hideBlankContextMenu();
      if (window.AppPanel) window.AppPanel._showImportDialog();
    });
  }

  const blankAppExternalBtn = document.getElementById('blankAppExternalBtn');
  if (blankAppExternalBtn) {
    blankAppExternalBtn.addEventListener('click', () => {
      hideBlankContextMenu();
      if (window.AppPanel) window.AppPanel._addExternalApp();
    });
  }
}

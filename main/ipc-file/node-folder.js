// ============================================================
//  main/ipc-file/node-folder.js — 节点文件夹操作 IPC
// ============================================================
const { ipcMain, dialog, app, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const dataSettings = require('../../data-settings');
const { getNodeFolderName, sanitizeNodeFolderName } = require('./helpers');
const { applyProjectFolderIcon, cleanupProjectPointers, removeProjectPointer } = require('../project-association');
const { readArchiveMarker } = require('../project-archive');

// 节点文件夹内的标记文件：记录完整 nodeId，供改名/删除/读取时精确定位文件夹
const NODE_ID_MARKER = '.nodeid';

function writeNodeIdMarker(nodeDir, nodeId) {
  if (!nodeId) return;
  try {
    fs.writeFileSync(path.join(nodeDir, NODE_ID_MARKER), String(nodeId), 'utf-8');
  } catch (_) {}
}

function readNodeIdMarker(nodeDir) {
  try {
    return fs.readFileSync(path.join(nodeDir, NODE_ID_MARKER), 'utf-8').trim();
  } catch (_) {
    return '';
  }
}

function bindNodeFolderIPC(mainWindow) {

  // 创建项目文件夹
  ipcMain.handle('create-project-folder', async (event, savePath, projectName, allowDialog) => {
    try {
      const safeName = projectName || '未命名项目';
      let rootPath = savePath;

      if (!rootPath) {
        if (!allowDialog) return { success: false, skipped: true };
        const result = await dialog.showOpenDialog(mainWindow, {
          properties: ['openDirectory'],
          title: '选择项目保存位置',
          buttonLabel: '选择此文件夹'
        });
        if (result.canceled) return { success: false, canceled: true };
        rootPath = result.filePaths[0];
      }

      let projectDir = path.join(rootPath, safeName);
      let counter = 2;
      while (fs.existsSync(projectDir)) {
        const projectJsonPath = path.join(projectDir, 'project.json');
        let isOrphaned = false;

        if (!fs.existsSync(projectJsonPath)) {
          isOrphaned = true;
        } else {
          try {
            const projData = JSON.parse(fs.readFileSync(projectJsonPath, 'utf-8'));
            const hasChildren = projData.methodsTree?.children?.length > 0;
            const nodesDir = path.join(projectDir, 'nodes');
            let hasNodeFiles = false;
            if (fs.existsSync(nodesDir)) {
              hasNodeFiles = fs.readdirSync(nodesDir).length > 0;
            }
            if (!hasChildren && !hasNodeFiles) {
              isOrphaned = true;
            }
          } catch (e) {
            isOrphaned = true;
          }
        }

        if (isOrphaned) {
          try {
            fs.rmSync(projectDir, { recursive: true, force: true });
            console.log('[create-project-folder] 清理孤立文件夹:', projectDir);
            break;
          } catch (e) {
            console.warn('[create-project-folder] 清理孤立文件夹失败:', e);
          }
        }
        projectDir = path.join(rootPath, `${safeName} (${counter})`);
        counter++;
      }
      const finalName = path.basename(projectDir);

      fs.mkdirSync(projectDir, { recursive: true });
      fs.mkdirSync(path.join(projectDir, 'nodes'), { recursive: true });

      const initialData = {
        projectName: finalName,
        // 初始树根必须与渲染端虚拟根约定一致（__VIRTUAL_ROOT__），
        // 旧值 { id:'root', name:'根' } 会被渲染端误当真实节点，3D 出现"根"节点
        methodsTree: { id: '__VIRTUAL_ROOT__', name: '(虚拟根)', desc: '', children: [] },
        crossEdges: [],
        positions: {},
        positions2D: {},
        layers: [{ id: 'layer_default', name: '默认图层', visible: true, locked: false, nodeIds: [] }],
        currentLayerId: 'layer_default',
        treeEdgeLabels: {},
        treeEdgePegOffsets: {},
        cameraView: null
      };
      fs.writeFileSync(
        path.join(projectDir, 'project.json'),
        JSON.stringify(initialData, null, 2),
        'utf-8'
      );
      // 不再生成 .astroknot 入口指针文件，仅设置文件夹图标
      cleanupProjectPointers(projectDir);
      applyProjectFolderIcon(projectDir);

      return { success: true, path: projectDir, rootPath, finalName };
    } catch (err) {
      console.error('[create-project-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 移动项目文件夹 / .astroknot 文件到指定目录（剪切 + 粘贴）
  ipcMain.handle('move-project-folder', async (event, sourcePath, destDir, markerFolderPath) => {
    try {
      if (!sourcePath || !destDir) return { success: false, error: '参数无效' };
      const src = path.resolve(sourcePath);
      const destRoot = path.resolve(destDir);
      if (!fs.existsSync(src)) return { success: false, error: '源路径不存在' };
      fs.mkdirSync(destRoot, { recursive: true });
      const baseName = path.basename(src);
      let destPath = path.join(destRoot, baseName);
      if (destPath.toLowerCase() === src.toLowerCase()) {
        return { success: true, path: src, unchanged: true };
      }
      const isDir = fs.statSync(src).isDirectory();
      const ext = isDir ? '' : path.extname(baseName);
      const stem = ext ? baseName.slice(0, -ext.length) : baseName;
      let counter = 2;
      while (fs.existsSync(destPath)) {
        destPath = path.join(destRoot, `${stem} (${counter})${ext}`);
        counter++;
      }
      try {
        fs.renameSync(src, destPath);
      } catch (e) {
        // 跨盘移动回退：复制后删除
        fs.cpSync(src, destPath, { recursive: true });
        fs.rmSync(src, { recursive: true, force: true });
      }
      // 项目文件夹：清理遗留入口指针，仅刷新文件夹图标
      if (isDir && fs.existsSync(path.join(destPath, 'project.json'))) {
        try { cleanupProjectPointers(destPath); applyProjectFolderIcon(destPath); } catch (_) {}
      }
      // 移动的是 .astroknot 单文件容器且项目已解包：同步更新工作区标记里的 archivePath
      if (!isDir && markerFolderPath) {
        try {
          const markerFile = path.join(markerFolderPath, '.astroknot-archive.json');
          if (fs.existsSync(markerFile)) {
            const marker = JSON.parse(fs.readFileSync(markerFile, 'utf-8'));
            marker.archivePath = destPath;
            fs.writeFileSync(markerFile, JSON.stringify(marker, null, 2), 'utf-8');
          }
        } catch (_) {}
      }
      return { success: true, path: destPath };
    } catch (err) {
      console.error('[move-project-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 创建节点文件夹
  ipcMain.handle('create-node-folder', async (event, projectFolderPath, node) => {
    if (!projectFolderPath || !node) return { success: false, skipped: true };
    try {
      const folderName = getNodeFolderName(node);
      const nodeDir = path.join(projectFolderPath, 'nodes', folderName);
      fs.mkdirSync(nodeDir, { recursive: true });
      fs.mkdirSync(path.join(nodeDir, 'sandbox'), { recursive: true });
      fs.mkdirSync(path.join(nodeDir, 'overlays'), { recursive: true });
      writeNodeIdMarker(nodeDir, node.id);
      return { success: true, diskPath: nodeDir };
    } catch (err) {
      console.error('[create-node-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 删除节点文件夹
  // 同时清理：当前名文件夹、旧版 nodes/{完整nodeId} 目录、.nodeid 匹配的改名残留目录，
  // 以及无标记但以 _{id前8位} 结尾且不属于其他存活节点的历史残留目录
  ipcMain.handle('delete-node-folder', async (event, projectFolderPath, node, aliveFolderNames) => {
    if (!projectFolderPath || !node) return { success: false, skipped: true };
    try {
      const nodesDir = path.join(projectFolderPath, 'nodes');
      if (!fs.existsSync(nodesDir)) return { success: true };
      const nodeId = String(node.id || '');
      const id8 = nodeId.slice(0, 8);
      const alive = new Set(Array.isArray(aliveFolderNames) ? aliveFolderNames : []);
      const targets = new Set();
      targets.add(getNodeFolderName(node));
      if (nodeId) targets.add(nodeId);
      for (const entry of fs.readdirSync(nodesDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(nodesDir, entry.name);
        const marker = readNodeIdMarker(dir);
        if (marker && marker === nodeId) { targets.add(entry.name); continue; }
        if (!marker && id8 && entry.name.endsWith('_' + id8) && !alive.has(entry.name)) {
          targets.add(entry.name);
        }
      }
      for (const name of targets) {
        const dir = path.join(nodesDir, name);
        if (fs.existsSync(dir)) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }
      return { success: true };
    } catch (err) {
      console.error('[delete-node-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 重命名节点文件夹：跟随节点改名同步磁盘目录名，并刷新 .nodeid 标记
  ipcMain.handle('rename-node-folder', async (event, projectFolderPath, nodeId, oldName, newName) => {
    if (!projectFolderPath || !nodeId) return { success: false, skipped: true };
    try {
      const nodesDir = path.join(projectFolderPath, 'nodes');
      if (!fs.existsSync(nodesDir)) return { success: true, skipped: true };
      const idStr = String(nodeId);
      const id8 = idStr.slice(0, 8);
      const newDir = path.join(nodesDir, `${sanitizeNodeFolderName(newName)}_${id8}`);
      // 定位旧文件夹：优先按旧名，其次按 .nodeid 标记（兼容此前已改名但未同步的历史目录）
      let oldDir = path.join(nodesDir, `${sanitizeNodeFolderName(oldName)}_${id8}`);
      if (!fs.existsSync(oldDir)) {
        oldDir = null;
        for (const entry of fs.readdirSync(nodesDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const dir = path.join(nodesDir, entry.name);
          if (readNodeIdMarker(dir) === idStr) { oldDir = dir; break; }
        }
      }
      if (!oldDir || !fs.existsSync(oldDir)) return { success: true, skipped: true };
      if (path.resolve(oldDir) === path.resolve(newDir)) {
        writeNodeIdMarker(newDir, idStr);
        return { success: true, skipped: true };
      }
      // 目标目录已被占用（同名同前缀的异常情况）：放弃重命名，避免覆盖其他节点数据
      if (fs.existsSync(newDir)) return { success: true, skipped: true };
      fs.renameSync(oldDir, newDir);
      writeNodeIdMarker(newDir, idStr);
      return { success: true, path: newDir };
    } catch (err) {
      console.error('[rename-node-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 写入节点 content.html
  ipcMain.handle('write-node-content', async (event, projectFolderPath, node, content) => {
    if (!projectFolderPath || !node) return { success: false, skipped: true };
    try {
      const folderName = getNodeFolderName(node);
      const nodeDir = path.join(projectFolderPath, 'nodes', folderName);
      fs.mkdirSync(nodeDir, { recursive: true });
      writeNodeIdMarker(nodeDir, node.id);
      fs.writeFileSync(path.join(nodeDir, 'content.html'), content || '', 'utf-8');
      return { success: true };
    } catch (err) {
      console.error('[write-node-content] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 打开节点文件夹（在文件管理器中定位）
  ipcMain.handle('show-node-folder', async (event, projectFolderPath, node) => {
    if (!projectFolderPath || !node) return { success: false, error: '缺少参数' };
    try {
      const folderName = getNodeFolderName(node);
      const nodeDir = path.join(projectFolderPath, 'nodes', folderName);
      if (!fs.existsSync(nodeDir)) {
        // 文件夹不存在时定位到 nodes 目录
        const nodesDir = path.join(projectFolderPath, 'nodes');
        if (fs.existsSync(nodesDir)) {
          shell.showItemInFolder(nodesDir);
          return { success: true, path: nodesDir, fallback: true };
        }
        return { success: false, error: 'not_found' };
      }
      shell.showItemInFolder(nodeDir);
      return { success: true, path: nodeDir };
    } catch (err) {
      console.error('[show-node-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 删除项目文件夹
  ipcMain.handle('delete-project-folder', async (event, projectFolderPath) => {
    if (!projectFolderPath) return { success: false, skipped: true };
    try {
      // 单文件容器项目（.astroknot 解包工作区）：同时永久删除原始 .astroknot 文件
      const archiveMarker = readArchiveMarker(projectFolderPath);
      if (archiveMarker && archiveMarker.archivePath && fs.existsSync(archiveMarker.archivePath)) {
        try {
          fs.rmSync(archiveMarker.archivePath, { force: true });
          console.log('[delete-project-folder] 已删除单文件项目:', archiveMarker.archivePath);
        } catch (e) {
          console.warn('[delete-project-folder] 删除 .astroknot 文件失败:', e.message);
        }
      }
      removeProjectPointer(projectFolderPath);
      if (fs.existsSync(projectFolderPath)) {
        fs.rmSync(projectFolderPath, { recursive: true, force: true });
        console.log('[delete-project-folder] 已删除:', projectFolderPath);
      }
      return { success: true };
    } catch (err) {
      console.error('[delete-project-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // 删除未保存项目的临时文件夹
  ipcMain.handle('delete-sandbox-tmp-folder', async (event, projectId) => {
    if (!projectId) return { success: false, skipped: true };
    try {
      const tmpDirNew = dataSettings.getSandboxTmpDir(projectId);
      const tmpDirOld = path.join(app.getPath('userData'), 'sandbox-tmp', projectId);

      if (tmpDirNew && fs.existsSync(tmpDirNew)) {
        fs.rmSync(tmpDirNew, { recursive: true, force: true });
        console.log('[delete-sandbox-tmp-folder] 已删除新目录:', tmpDirNew);
      }
      if (fs.existsSync(tmpDirOld)) {
        fs.rmSync(tmpDirOld, { recursive: true, force: true });
        console.log('[delete-sandbox-tmp-folder] 已删除旧目录:', tmpDirOld);
      }
      return { success: true };
    } catch (err) {
      console.error('[delete-sandbox-tmp-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });
}

module.exports = { bindNodeFolderIPC };
// ============================================================
//  main/ipc-file/project-io.js — 项目 I/O IPC 处理函数
// ============================================================
const { ipcMain, dialog, shell, app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const dataSettings = require('../../data-settings');
const {
  BINARY_EXTENSIONS, extractDataUriExt, dataUriToBuffer, bufferToDataUri,
  saveOverlays, loadOverlays,
  _writeFileSystemToDisk, _readFileSystemFromDisk, _readFileSystemFromDiskBinary,
  _copyDirSync, generateProjectMd, collectTreeNodeIds,
  sanitizeNodeFolderName, getNodeFolderName, sanitizeFileName, atomicWrite,
} = require('./helpers');
const { writeProjectPointer, resolvePointerFile, resolveOpenTarget } = require('../project-association');
const {
  isArchiveFile, readArchiveMarker, packProjectFolderToArchive,
  extractArchiveToWorkspace, repackArchiveFromWorkspace,
} = require('../project-archive');

// ── IPC：项目 I/O ──
function bindProjectIOIPC(mainWindow) {
  // ════════════════════════════════════════════════════════════
  //  项目磁盘读写辅助函数（供 save-project / load-project / 回收站共用）
  // ════════════════════════════════════════════════════════════

  /**
   * 将项目数据写入指定目录（project.json + nodes/ + project.md）
   * @param {string} savePath - 项目文件夹路径
   * @param {Object} projectData - 项目数据（含 nodeRichContents/overlayImages/nodeFileSystems 等）
   * @returns {{ success: boolean, path?: string, error?: string }}
   */
  function _writeProjectToDisk(savePath, projectData) {
    fs.mkdirSync(savePath, { recursive: true });

    const nodesDir = path.join(savePath, 'nodes');
    fs.mkdirSync(nodesDir, { recursive: true });

    // 分离节点级数据和项目核心数据
    const { nodeRichContents, overlayImages, nodeFileSystems, savePath: _sp, ...projectCore } = projectData;

    // 写入 project.json
    fs.writeFileSync(
      path.join(savePath, 'project.json'),
      JSON.stringify(projectCore, null, 2),
      'utf-8'
    );

    // 收集当前存在的节点，建立 nodeId -> node 映射
    const currentNodes = collectTreeNodeIds(projectCore.methodsTree);
    const nodeMap = new Map(currentNodes.map(n => [n.id, n]));

    // 补充来自 nodeRichContents/overlayImages/nodeFileSystems 的 nodeId
    if (nodeRichContents) for (const id of Object.keys(nodeRichContents)) {
      if (!nodeMap.has(id)) nodeMap.set(id, { id, name: '未知节点' });
    }
    if (overlayImages) for (const id of Object.keys(overlayImages)) {
      if (!nodeMap.has(id)) nodeMap.set(id, { id, name: '未知节点' });
    }
    if (nodeFileSystems) for (const id of Object.keys(nodeFileSystems)) {
      if (!nodeMap.has(id)) nodeMap.set(id, { id, name: '未知节点' });
    }

    // 建立文件夹名集合（用于清理检测）
    const currentFolderNames = new Set([...nodeMap.values()].map(n => getNodeFolderName(n)));

    if (fs.existsSync(nodesDir)) {
      for (const folder of fs.readdirSync(nodesDir, { withFileTypes: true })) {
        if (folder.isDirectory() && !currentFolderNames.has(folder.name)) {
          fs.rmSync(path.join(nodesDir, folder.name), { recursive: true, force: true });
        }
      }
    }

    // 写入每个节点的 content.html（统一写入 {节点名}_{id前8位} 目录，并写入 .nodeid 标记供读取时还原完整 nodeId）
    for (const [nodeId, content] of Object.entries(nodeRichContents || {})) {
      const node = nodeMap.get(nodeId);
      const folderName = node ? getNodeFolderName(node) : sanitizeNodeFolderName('未知节点') + '_' + nodeId.slice(0, 8);
      const nodeDir = path.join(nodesDir, folderName);
      fs.mkdirSync(nodeDir, { recursive: true });
      fs.writeFileSync(path.join(nodeDir, '.nodeid'), nodeId, 'utf-8');
      fs.writeFileSync(path.join(nodeDir, 'content.html'), content, 'utf-8');
    }

    // 写入每个节点的 overlay 数据
    for (const [nodeId, overlays] of Object.entries(overlayImages || {})) {
      if (!overlays || overlays.length === 0) continue;
      const node = nodeMap.get(nodeId);
      const folderName = node ? getNodeFolderName(node) : sanitizeNodeFolderName('未知节点') + '_' + nodeId.slice(0, 8);
      const nodeDir = path.join(nodesDir, folderName);
      fs.mkdirSync(nodeDir, { recursive: true });
      fs.writeFileSync(path.join(nodeDir, '.nodeid'), nodeId, 'utf-8');
      const overlaysDir = path.join(nodeDir, 'overlays');
      saveOverlays(overlaysDir, overlays);
    }

    // 写入每个节点的沙盒代码文件（虚拟文件系统 → 真实磁盘文件）
    for (const [nodeId, fileSystem] of Object.entries(nodeFileSystems || {})) {
      if (!fileSystem) continue;
      const node = nodeMap.get(nodeId);
      const folderName = node ? getNodeFolderName(node) : sanitizeNodeFolderName('未知节点') + '_' + nodeId.slice(0, 8);
      const nodeDir = path.join(nodesDir, folderName);
      fs.mkdirSync(nodeDir, { recursive: true });
      fs.writeFileSync(path.join(nodeDir, '.nodeid'), nodeId, 'utf-8');
      const sandboxDir = path.join(nodeDir, 'sandbox');
      // 先清空旧的 sandbox 目录，避免残留已删除的文件
      if (fs.existsSync(sandboxDir)) {
        fs.rmSync(sandboxDir, { recursive: true, force: true });
      }
      // 递归写入文件树
      _writeFileSystemToDisk(fileSystem, sandboxDir);
    }

    // 生成 project.md
    generateProjectMd(savePath, projectCore, nodeRichContents, overlayImages);

    return { success: true, path: savePath };
  }

  /**
   * 从文件夹读取项目数据（project.json + nodes/）
   * @param {string} folderPath - 项目文件夹路径
   * @returns {{ success: boolean, data?: Object, folderName?: string, folderPath?: string, error?: string }}
   */
  function _readProjectData(folderPath) {
    const projectJsonPath = path.join(folderPath, 'project.json');

    if (!fs.existsSync(projectJsonPath)) {
      return { success: false, error: '所选文件夹中没有 project.json，不是有效的 AstroKnot 项目' };
    }

    // 读取 project.json
    const projectCore = JSON.parse(fs.readFileSync(projectJsonPath, 'utf-8'));

    // 读取节点内容
    const nodesDir = path.join(folderPath, 'nodes');
    const nodeRichContents = {};
    const overlayImages = {};
    const nodeFileSystems = {};

    if (fs.existsSync(nodesDir)) {
      for (const entry of fs.readdirSync(nodesDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const folderName = entry.name;
        const nodeDir = path.join(nodesDir, folderName);

        // 解析 nodeId：优先读取 .nodeid 标记（完整 nodeId），其次从文件夹名解析（格式：节点名称_[nodeId前8位]）
        let nodeId = '';
        try {
          nodeId = fs.readFileSync(path.join(nodeDir, '.nodeid'), 'utf-8').trim();
        } catch (_) {}
        if (!nodeId) {
          const nodeIdMatch = folderName.match(/_(.+)$/);
          nodeId = nodeIdMatch ? nodeIdMatch[1] : folderName;
        }

        // 读取 content.html
        const contentPath = path.join(nodeDir, 'content.html');
        if (fs.existsSync(contentPath)) {
          nodeRichContents[nodeId] = fs.readFileSync(contentPath, 'utf-8');
        }

        // 读取 overlays
        const overlaysDir = path.join(nodeDir, 'overlays');
        if (fs.existsSync(path.join(overlaysDir, 'manifest.json'))) {
          const overlays = loadOverlays(overlaysDir);
          if (overlays && overlays.length > 0) {
            overlayImages[nodeId] = overlays;
          }
        }

        // 读取沙盒代码文件（sandbox/ 目录 → 虚拟文件系统）
        const sandboxDir = path.join(nodeDir, 'sandbox');
        if (fs.existsSync(sandboxDir)) {
          const fsTree = _readFileSystemFromDiskBinary(sandboxDir, true);
          if (fsTree && fsTree.children && fsTree.children.length > 0) {
            fsTree.name = '/';
            nodeFileSystems[nodeId] = fsTree;
          }
        }
      }
    }

    // 单文件容器项目（.astroknot 解包到工作区）：名称取自 project.json 或原文件名
    const archiveMarker = readArchiveMarker(folderPath);
    let folderName = path.basename(folderPath);
    if (archiveMarker) {
      folderName = projectCore.projectName
        || path.basename(archiveMarker.archivePath, path.extname(archiveMarker.archivePath));
    }

    return {
      success: true,
      data: { ...projectCore, nodeRichContents, overlayImages, nodeFileSystems },
      folderName,
      folderPath,
      archivePath: archiveMarker ? archiveMarker.archivePath : null
    };
  }

  // ── 选择文件夹（可传默认起始目录，不传则默认项目目录）──
  ipcMain.handle('select-folder', async (event, defaultPathArg) => {
    const defaultPath = (typeof defaultPathArg === 'string' && defaultPathArg)
      ? defaultPathArg
      : dataSettings.getProjectsDir();
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: '选择文件夹',
      defaultPath: defaultPath || undefined
    });
    if (result.canceled) return { canceled: true };
    return { canceled: false, path: result.filePaths[0] };
  });

  // ── 选择加载文件夹 ──
  ipcMain.handle('select-folder-for-load', async () => {
    const defaultPath = dataSettings.getProjectsDir();
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: '选择项目文件夹',
      defaultPath: defaultPath || undefined
    });
    if (result.canceled) return { canceled: true };
    return { canceled: false, path: result.filePaths[0] };
  });

  // ── 选择背景图片文件（图片/动图）──
  ipcMain.handle('select-image-file', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: '选择背景图片或动图',
      filters: [
        { name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'avif'] }
      ]
    });
    if (result.canceled) return { canceled: true };
    return { canceled: false, path: result.filePaths[0] };
  });

  // ── 选择外部程序（桌面模式添加快捷方式）──
  ipcMain.handle('select-external-app', async () => {
    const filters = process.platform === 'win32'
      ? [
          { name: '程序与快捷方式', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url', 'com', 'msi'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      : process.platform === 'darwin'
      ? [
          { name: '应用程序', extensions: ['app', 'command', 'sh', 'workflow'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      : [
          { name: '程序', extensions: ['desktop', 'sh', 'bin'] },
          { name: '所有文件', extensions: ['*'] }
        ];
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: '选择外部程序',
      filters
    });
    if (result.canceled) return { canceled: true };
    const filePath = result.filePaths[0];
    const name = filePath.split(/[/\\]/).pop().replace(/\.[^.]+$/, '');
    return { canceled: false, path: filePath, name };
  });

  // ── 保存项目到文件夹 ──
  ipcMain.handle('save-project', async (event, projectData) => {
    try {
      let savePath = projectData.savePath;
      const projectName = projectData.projectName || 'knowledge_graph';
      const targetFolderPath = projectData.targetFolderPath;
      let rootPath;

      if (targetFolderPath && fs.existsSync(targetFolderPath) && fs.existsSync(path.join(targetFolderPath, 'project.json'))) {
        // 项目已存在自己的文件夹（库内项目 / 外部项目 / .astroknot 解包工作区）：原地保存，不弹窗
        savePath = path.resolve(targetFolderPath);
        rootPath = path.dirname(savePath);
      } else if (!savePath) {
        const defaultPath = dataSettings.getProjectsDir();
        const result = await dialog.showOpenDialog(mainWindow, {
          properties: ['openDirectory'],
          title: '选择保存位置',
          buttonLabel: '选择此文件夹',
          defaultPath: defaultPath || undefined
        });
        if (result.canceled) return { canceled: true };
        rootPath = result.filePaths[0];
        savePath = path.join(rootPath, projectName);
      } else {
        rootPath = savePath;
        savePath = path.join(savePath, projectName);
      }

      const result = _writeProjectToDisk(savePath, projectData);
      if (!result.success) {
        return { success: false, error: result.error };
      }

      // 单文件容器项目（.astroknot）：保存后回写压缩包；普通项目：生成入口指针
      const archiveMarker = readArchiveMarker(savePath);
      if (archiveMarker) {
        await repackArchiveFromWorkspace(savePath);
        return { success: true, path: savePath, rootPath: rootPath, archivePath: archiveMarker.archivePath };
      }
      writeProjectPointer(savePath);

      return { success: true, path: savePath, rootPath: rootPath };
    } catch (err) {
      console.error('[save-project] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 列出保存目录中的所有项目（启动时加载最近项目列表）──
  // 项目文件夹内含 project.json；文件夹内缺少 {项目名}.astroknot 入口文件时补生成，
  // 并把旧版并列指针（projectsDir/项目名.astroknot）迁移进项目文件夹
  ipcMain.handle('list-projects', async () => {
    try {
      const savePath = dataSettings.getProjectsDir();
      if (!savePath || !fs.existsSync(savePath)) return { list: [] };

      const list = [];
      const seenFolders = new Set();
      const entries = fs.readdirSync(savePath, { withFileTypes: true });

      // 1) 项目文件夹
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const folderPath = path.join(savePath, entry.name);
        const projectJsonPath = path.join(folderPath, 'project.json');
        if (!fs.existsSync(projectJsonPath)) continue;
        try {
          const data = JSON.parse(fs.readFileSync(projectJsonPath, 'utf-8'));
          const stat = fs.statSync(projectJsonPath);
          list.push({
            name: data.projectName || entry.name,
            folderPath,
            savedAt: stat.mtimeMs
          });
          seenFolders.add(path.resolve(folderPath));
          // 补生成/刷新 .astroknot 入口文件，并同步设置文件夹自定义图标（幂等）
          writeProjectPointer(folderPath);
        } catch (_) {}
      }

      // 2) 兼容旧版并列指针文件：对应项目已在列表中则迁移（删除旧并列指针，文件夹内指针已补生成）
      //    同时把项目库里的 .astroknot 单文件容器（ZIP）作为项目条目列出
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.astroknot')) continue;
        const pointerPath = path.join(savePath, entry.name);
        // 单文件容器（.astroknot ZIP）不是入口指针，绝不能被当作旧指针删除
        if (isArchiveFile(pointerPath)) {
          try {
            const stat = fs.statSync(pointerPath);
            list.push({
              name: path.basename(pointerPath, path.extname(pointerPath)),
              folderPath: pointerPath,
              archivePath: pointerPath,
              savedAt: stat.mtimeMs
            });
          } catch (_) {}
          continue;
        }
        const folderPath = resolvePointerFile(pointerPath);
        if (folderPath && seenFolders.has(path.resolve(folderPath))) {
          writeProjectPointer(folderPath);
          try { fs.unlinkSync(pointerPath); } catch (_) {}
        }
      }
      list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
      return { list };
    } catch (err) {
      console.error('[list-projects] 错误:', err);
      return { list: [] };
    }
  });

  // ── 从文件加载项目（.astroknot 单文件容器 / 入口指针；选中 project.json 时取其所在文件夹）──
  ipcMain.handle('load-project', async () => {
    try {
      const defaultPath = dataSettings.getProjectsDir() || undefined;
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile'],
        title: '选择 AstroKnot 项目文件',
        defaultPath,
        filters: [
          { name: 'AstroKnot 项目文件 (*.astroknot)', extensions: ['astroknot'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      });
      if (result.canceled) return { canceled: true };

      const filePath = result.filePaths[0];
      let folderPath = await resolveOpenTarget(filePath);
      // 兼容：在文件夹形态项目里直接选中 project.json，取其所在目录
      if (!folderPath && path.basename(filePath).toLowerCase() === 'project.json') {
        folderPath = path.dirname(filePath);
      }
      if (!folderPath) {
        return { success: false, error: '不是有效的 AstroKnot 项目文件' };
      }

      const readResult = _readProjectData(folderPath);
      if (!readResult.success) {
        return { success: false, error: readResult.error };
      }

      return {
        success: true,
        data: readResult.data,
        folderName: readResult.folderName,
        folderPath: readResult.folderPath,
        archivePath: readResult.archivePath
      };
    } catch (err) {
      console.error('[load-project] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 从指定文件夹路径加载项目（无需弹窗选择，供最近项目打开使用）──
  // folderPath 也可以是项目库里的 .astroknot 单文件容器（自动解包到工作区）
  ipcMain.handle('load-project-from-folder', async (event, folderPath) => {
    try {
      if (!folderPath || !fs.existsSync(folderPath)) {
        return { success: false, error: '文件夹不存在' };
      }
      let targetFolder = folderPath;
      if (isArchiveFile(folderPath)) {
        targetFolder = await extractArchiveToWorkspace(folderPath);
      }
      const readResult = _readProjectData(targetFolder);
      if (!readResult.success) {
        return { success: false, error: readResult.error };
      }
      return {
        success: true,
        data: readResult.data,
        folderName: readResult.folderName,
        folderPath: readResult.folderPath,
        archivePath: readResult.archivePath
      };
    } catch (err) {
      console.error('[load-project-from-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 无弹窗版：从指定文件夹读取项目数据（供回收站恢复使用）──
  ipcMain.handle('read-project-from-folder', async (event, folderPath) => {
    try {
      if (!folderPath || !fs.existsSync(folderPath)) {
        return { success: false, error: '项目文件夹不存在' };
      }
      const readResult = _readProjectData(folderPath);
      if (!readResult.success) {
        return { success: false, error: readResult.error };
      }
      return {
        success: true,
        data: readResult.data,
        folderName: readResult.folderName,
        folderPath: readResult.folderPath,
        archivePath: readResult.archivePath
      };
    } catch (err) {
      console.error('[read-project-from-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 导出项目为 .astroknot 单文件容器（ZIP）──
  ipcMain.handle('export-project-archive', async (event, folderPath, projectName) => {
    try {
      if (!folderPath || !fs.existsSync(path.join(folderPath, 'project.json'))) {
        return { success: false, error: '项目文件夹不存在或无效' };
      }
      const safeName = String(projectName || '未命名项目').replace(/[<>:"/\\|?*]/g, '_').slice(0, 80) || '未命名项目';
      const defaultDir = app.getPath('documents') || dataSettings.getProjectsDir() || undefined;
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '导出为 .astroknot 文件',
        defaultPath: path.join(defaultDir, safeName + '.astroknot'),
        filters: [
          { name: 'AstroKnot 项目文件', extensions: ['astroknot'] },
          { name: '所有文件', extensions: ['*'] }
        ]
      });
      if (result.canceled || !result.filePath) return { canceled: true };
      let targetPath = result.filePath;
      if (!targetPath.toLowerCase().endsWith('.astroknot')) targetPath += '.astroknot';
      await packProjectFolderToArchive(folderPath, targetPath);
      return { success: true, path: targetPath };
    } catch (err) {
      console.error('[export-project-archive] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 在系统默认应用中打开本地文件 ──
  ipcMain.handle('open-local-file', async (event, filePath) => {
    try {
      await shell.openPath(filePath);
      return { success: true };
    } catch (err) {
      console.error('[open-local-file] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 在系统默认浏览器中打开外部链接 ──
  ipcMain.handle('open-external-url', async (event, url) => {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      console.error('[open-external-url] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 在文件管理器中显示文件所在目录 ──
  ipcMain.handle('show-file-in-folder', async (event, filePath) => {
    try {
      shell.showItemInFolder(filePath);
      return { success: true };
    } catch (err) {
      console.error('[show-file-in-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 在文件管理器中显示沙盒文件所在目录 ──
  ipcMain.handle('show-sandbox-file-in-folder', async (event, projectFolderPath, nodeId, vfsPath) => {
    try {
      let baseDir;
      if (projectFolderPath) {
        baseDir = path.join(projectFolderPath, 'nodes', nodeId, 'sandbox');
      } else {
        const tmpDir = dataSettings.getSandboxTmpDir(nodeId);
        baseDir = tmpDir || path.join(app.getPath('userData'), 'sandbox-tmp', nodeId, 'sandbox');
      }

      if (!fs.existsSync(baseDir)) {
        return { success: false, error: 'Sandbox 目录不存在，请先保存文件' };
      }

      const relativePath = (vfsPath || '').replace(/^\//, '');
      const diskPath = relativePath ? path.join(baseDir, relativePath) : baseDir;

      if (fs.existsSync(diskPath)) {
        shell.showItemInFolder(diskPath);
        return { success: true };
      }

      shell.showItemInFolder(baseDir);
      return { success: true };
    } catch (err) {
      console.error('[show-sandbox-file-in-folder] 错误:', err);
      return { success: false, error: err.message };
    }
  });

  // ── 另存为项目 ──
  ipcMain.handle('save-project-as', async (event, sourcePath, projectName) => {
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory'],
        title: '选择另存为位置',
        buttonLabel: '选择此文件夹'
      });
      if (result.canceled) return { canceled: true };

      const targetParent = result.filePaths[0];
      const targetPath = path.join(targetParent, projectName);

      if (fs.existsSync(targetPath)) {
        const confirmResult = await dialog.showMessageBox(mainWindow, {
          type: 'question',
          buttons: ['覆盖', '取消'],
          title: '确认覆盖',
          message: `目标文件夹 "${projectName}" 已存在，是否覆盖？`
        });
        if (confirmResult.response !== 0) return { canceled: true };
        fs.rmSync(targetPath, { recursive: true, force: true });
      }

      fs.cpSync(sourcePath, targetPath, { recursive: true });
      // 另存为文件夹项目：不继承单文件容器的来源标记（否则保存副本会回写原 .astroknot）
      try { fs.rmSync(path.join(targetPath, '.astroknot-archive.json'), { force: true }); } catch (_) {}
      // 在另存位置旁生成 .astroknot 入口指针文件
      writeProjectPointer(targetPath);

      return { canceled: false, path: targetPath };
    } catch (err) {
      console.error('[save-project-as] 错误:', err);
      return { canceled: true, error: err.message };
    }
  });

  // ── 导出文件 ──
  ipcMain.handle('export-file', async (event, data) => {
    try {
      const { content, defaultName, filters } = data;
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '另存为',
        defaultPath: defaultName || 'export.html',
        filters: filters || [{ name: 'HTML 文件', extensions: ['html'] }]
      });
      if (result.canceled) return { canceled: true };

      fs.writeFileSync(result.filePath, content, 'utf-8');
      return { canceled: false, path: result.filePath };
    } catch (err) {
      console.error('[export-file] 错误:', err);
      return { canceled: true, error: err.message };
    }
  });

  // ── 导出笔记 PDF（离屏渲染 HTML → printToPDF → 系统保存对话框）──
  ipcMain.handle('export-note-pdf', async (event, data) => {
    let tmpPath = null;
    let pdfWin = null;
    try {
      const { html, defaultName } = data || {};
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '导出 PDF',
        defaultPath: defaultName || '笔记导出.pdf',
        filters: [{ name: 'PDF 文件', extensions: ['pdf'] }]
      });
      if (result.canceled) return { canceled: true };

      // 离屏窗口渲染笔记 HTML（data URI 导航有长度上限，大笔记走临时文件）
      tmpPath = path.join(app.getPath('temp'), 'astroknot-export-' + Date.now() + '.html');
      fs.writeFileSync(tmpPath, html || '', 'utf-8');
      pdfWin = new BrowserWindow({ show: false });
      await pdfWin.loadFile(tmpPath);
      await new Promise((resolve) => setTimeout(resolve, 300));  // 等待图片解码上屏
      const pdfBuffer = await pdfWin.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 }
      });
      fs.writeFileSync(result.filePath, pdfBuffer);
      return { canceled: false, path: result.filePath };
    } catch (err) {
      console.error('[export-note-pdf] 错误:', err);
      return { canceled: true, error: err.message };
    } finally {
      if (pdfWin) pdfWin.destroy();
      if (tmpPath) { try { fs.rmSync(tmpPath, { force: true }); } catch (e) { /* 临时文件清理失败可忽略 */ } }
    }
  });

  // ── 导入 Markdown 文件 ──
  ipcMain.handle('read-markdown-file', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Markdown 文件', extensions: ['md', 'markdown', 'txt'] }],
      title: '选择 Markdown 文件导入'
    });
    if (result.canceled) return { canceled: true };
    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    return {
      canceled: false,
      content,
      fileName: path.basename(filePath, path.extname(filePath))
    };
  });
}

module.exports = { bindProjectIOIPC };
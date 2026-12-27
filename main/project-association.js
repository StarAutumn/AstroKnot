// ============================================================
//  main/project-association.js — .astroknot 项目入口文件与系统关联
//  1) 在项目文件夹旁生成 {项目名}.astroknot 指针文件（JSON，记录项目文件夹）
//  2) 注册表（HKCU，无需管理员）：
//     - .astroknot 文件关联：专有图标 + 双击进入同名项目文件夹
//     - 文件夹右键菜单「用 AstroKnot 打开」
//     - .astroknot 文件右键菜单「用 AstroKnot 打开」
//  3) 解析启动/二次启动参数中的 --open-project 或 .astroknot 路径
// ============================================================
const { app, ipcMain, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawnSync } = require('child_process');
const dataSettings = require('../data-settings');
const { isArchiveFile, extractArchiveToWorkspace } = require('./project-archive');

const POINTER_EXT = '.astroknot';
const POINTER_FORMAT = 'astroknot-project';
const IS_WIN = process.platform === 'win32';

// 启动参数暂存：等渲染进程就绪后主动拉取
let _pendingOpenProject = null;
// 应用根目录（用于从启动参数中排除应用自身路径）
let _appRoot = '';

function setPendingOpenProject(folderPath) {
  _pendingOpenProject = folderPath || null;
}

function takePendingOpenProject() {
  const v = _pendingOpenProject;
  _pendingOpenProject = null;
  return v;
}

// 项目文件夹自定义图标路径（默认应用目录下的 icon.ico；注册关联时用 appRoot 刷新）
let _projectIconPath = path.join(__dirname, '..', 'icon.ico');

/**
 * 给项目文件夹设置自定义图标（desktop.ini + 文件夹只读属性），幂等
 * desktop.ini 需隐藏+系统属性，且文件夹需只读或系统属性才会被资源管理器采用
 */
function applyProjectFolderIcon(projectFolderPath, iconPath) {
  if (!IS_WIN) return false;
  try {
    if (!projectFolderPath || !fs.existsSync(projectFolderPath)) return false;
    const abs = path.resolve(projectFolderPath);
    const ico = iconPath && fs.existsSync(iconPath)
      ? path.resolve(iconPath)
      : (_projectIconPath && fs.existsSync(_projectIconPath) ? path.resolve(_projectIconPath) : '');
    if (!ico) return false;
    const iniPath = path.join(abs, 'desktop.ini');
    const content = '[.ShellClassInfo]\r\nIconResource=' + ico + ',0\r\nIconFile=' + ico + '\r\nIconIndex=0\r\n';
    let old = '';
    try { old = fs.readFileSync(iniPath, 'utf-8'); } catch (_) {}
    if (old !== content) {
      // 已存在且带隐藏/系统属性时需先解除，否则无法覆盖写入
      if (fs.existsSync(iniPath)) {
        spawnSync('attrib', ['-h', '-s', '-r', iniPath], { windowsHide: true });
      }
      fs.writeFileSync(iniPath, content, 'utf-8');
    }
    spawnSync('attrib', ['+h', '+s', iniPath], { windowsHide: true });
    spawnSync('attrib', ['+r', abs], { windowsHide: true });
    return true;
  } catch (err) {
    console.warn('[project-association] 设置文件夹图标失败:', err.message);
    return false;
  }
}

/**
 * 指针文件路径：位于项目文件夹内部、与文件夹同名 + .astroknot
 */
function getPointerPath(projectFolderPath) {
  if (!projectFolderPath) return null;
  const abs = path.resolve(projectFolderPath);
  return path.join(abs, path.basename(abs) + POINTER_EXT);
}

/**
 * 在项目文件夹内写入/刷新指针文件（best-effort），并同步设置文件夹图标
 */
function writeProjectPointer(projectFolderPath) {
  try {
    if (!projectFolderPath || !fs.existsSync(projectFolderPath)) return false;
    const abs = path.resolve(projectFolderPath);
    const folderName = path.basename(abs);
    const pointerPath = getPointerPath(abs);
    const content = {
      format: POINTER_FORMAT,
      version: 1,
      name: folderName,
      folder: folderName
    };
    const json = JSON.stringify(content, null, 2);
    let old = '';
    try { old = fs.readFileSync(pointerPath, 'utf-8'); } catch (_) {}
    if (old !== json) fs.writeFileSync(pointerPath, json, 'utf-8');
    // 清理文件夹内其它 .astroknot（如另存为复制过来的旧名指针）
    // 注意：不删除单文件容器（ZIP），避免误删用户放在项目文件夹里的导出文件
    for (const f of fs.readdirSync(abs)) {
      if (f.toLowerCase().endsWith(POINTER_EXT) && f !== path.basename(pointerPath)) {
        const fp = path.join(abs, f);
        if (isArchiveFile(fp)) continue;
        try { fs.unlinkSync(fp); } catch (_) {}
      }
    }
    // 文件夹图标改为 icon.ico
    applyProjectFolderIcon(abs, _projectIconPath);
    return true;
  } catch (err) {
    console.warn('[project-association] 写入指针文件失败:', err.message);
    return false;
  }
}

/**
 * 删除项目文件夹旁的指针文件
 */
function removeProjectPointer(projectFolderPath) {
  try {
    const pointerPath = getPointerPath(projectFolderPath);
    if (pointerPath && fs.existsSync(pointerPath)) fs.unlinkSync(pointerPath);
  } catch (_) {}
}

/**
 * 清理项目文件夹内遗留的 .astroknot 入口指针（JSON 指针，非压缩包）
 * 保留真正的 .astroknot 单文件容器（ZIP），避免误删导出文件
 */
function cleanupProjectPointers(projectFolderPath) {
  try {
    if (!projectFolderPath || !fs.existsSync(projectFolderPath)) return;
    const abs = path.resolve(projectFolderPath);
    if (!fs.statSync(abs).isDirectory()) return;
    for (const f of fs.readdirSync(abs)) {
      if (!f.toLowerCase().endsWith(POINTER_EXT)) continue;
      const fp = path.join(abs, f);
      try {
        if (fs.statSync(fp).isDirectory()) continue;
        if (isArchiveFile(fp)) continue;
        fs.unlinkSync(fp);
      } catch (_) {}
    }
  } catch (_) {}
}

/**
 * 解析指针文件 → 项目文件夹绝对路径（无效或项目不存在返回 null）
 * 1) 新形态：指针位于项目文件夹内 → 所在目录即项目文件夹
 * 2) 旧形态兼容：指针与项目文件夹并列 → 按内容 folder 字段或同名文件夹解析（仅接受同目录文件夹名）
 */
function resolvePointerFile(pointerPath) {
  try {
    // 单文件容器（ZIP）不是指针文件，交由 resolveOpenTarget 处理
    if (isArchiveFile(pointerPath)) return null;
    const dir = path.dirname(pointerPath);
    // 指针位于项目文件夹内
    if (fs.existsSync(path.join(dir, 'project.json'))) return dir;
    // 旧版并列指针
    const raw = fs.readFileSync(pointerPath, 'utf-8');
    let folderName = '';
    try {
      const obj = JSON.parse(raw);
      folderName = obj && typeof obj.folder === 'string' ? obj.folder : '';
    } catch (_) {}
    if (!folderName) folderName = path.basename(pointerPath, POINTER_EXT);
    folderName = path.basename(folderName);
    const folderPath = path.resolve(dir, folderName);
    return fs.existsSync(path.join(folderPath, 'project.json')) ? folderPath : null;
  } catch (_) {
    return null;
  }
}

function _normForCompare(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * 收集启动参数中可能的「打开目标」路径
 * 注意：Windows 上 Electron 的 second-instance commandLine 会重排参数——
 * 所有 -- 开关被挪到前面（还会混入 --allow-file-access-from-files 等内部开关），
 * 位置参数（应用路径、目标路径）被放到最后，因此不能假设 --open-project 的下一个参数就是路径
 */
function _collectOpenCandidates(argv) {
  const args = Array.isArray(argv) ? argv : [];
  const appRootNorm = _appRoot ? _normForCompare(_appRoot) : '';
  const out = [];
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (!a || typeof a !== 'string') continue;
    if (a === '--open-project') continue;
    if (a.startsWith('--open-project=')) {
      const v = a.slice('--open-project='.length);
      if (v) out.push(v);
      continue;
    }
    if (a.startsWith('-')) continue; // 跳过 Electron/Chromium 内部开关
    if (!path.isAbsolute(a)) continue; // 跳过 '.' 等相对路径（正常启动时的应用路径）
    if (appRootNorm && _normForCompare(path.resolve(a)) === appRootNorm) continue; // 跳过应用自身路径
    out.push(a);
  }
  return out;
}

/**
 * 把启动参数里的路径规范化为项目文件夹路径（或 .astroknot 单文件路径）
 * 支持：--open-project "<folder>"、--open-project="<folder>"、直接传入 .astroknot 文件路径
 */
function parseOpenProjectArg(argv) {
  for (const candidate of _collectOpenCandidates(argv)) {
    const r = normalizeProjectArg(candidate);
    if (r) return r;
  }
  return null;
}

function normalizeProjectArg(arg) {
  try {
    const p = path.resolve(arg);
    if (p.toLowerCase().endsWith(POINTER_EXT)) {
      // 单文件容器（ZIP）：先返回文件路径，实际解包交由 resolveOpenTarget（异步）
      if (isArchiveFile(p)) return p;
      return resolvePointerFile(p);
    }
    if (fs.existsSync(path.join(p, 'project.json'))) return p;
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * 把打开目标（项目文件夹 / .astroknot 指针 / .astroknot 单文件容器）解析为可直接读取的项目文件夹路径
 * - 文件夹 / 指针：同步返回对应文件夹
 * - 单文件容器（ZIP）：解包到工作区缓存目录后返回解包出的项目文件夹
 * @param {string} targetPath
 * @returns {Promise<string|null>}
 */
async function resolveOpenTarget(targetPath) {
  if (!targetPath) return null;
  try {
    const p = path.resolve(targetPath);
    if (p.toLowerCase().endsWith(POINTER_EXT) && fs.existsSync(p) && fs.statSync(p).isFile()) {
      if (isArchiveFile(p)) {
        return await extractArchiveToWorkspace(p);
      }
      return resolvePointerFile(p);
    }
    if (fs.existsSync(path.join(p, 'project.json'))) return p;
    return null;
  } catch (err) {
    console.warn('[project-association] 解析打开目标失败:', err.message);
    return null;
  }
}

/**
 * 取启动参数里的原始项目路径（不做有效性校验，用于无效时给出提示）
 * 目标路径总是最后一个位置参数（Electron 重排后仍如此）
 */
function getOpenProjectRawArg(argv) {
  const candidates = _collectOpenCandidates(argv);
  return candidates.length ? candidates[candidates.length - 1] : null;
}

/**
 * 写入 HKCU 注册表（无需管理员权限）
 */
function regAdd(key, valueName, data) {
  const args = ['add', key, '/f', '/t', 'REG_SZ'];
  if (valueName) args.push('/v', valueName);
  else args.push('/ve');
  args.push('/d', String(data));
  try {
    const r = spawnSync('reg', args, { windowsHide: true });
    return r.status === 0;
  } catch (_) {
    return false;
  }
}

/**
 * 向 Directory\OpenWithList 添加应用名（值为空字符串；reg add 不支持空 /d，改用 .reg 导入）
 */
function addToDirectoryOpenWithList(exeName) {
  try {
    const tmp = path.join(os.tmpdir(), 'astroknot-openwithlist.reg');
    const content = 'Windows Registry Editor Version 5.00\r\n\r\n'
      + '[HKEY_CURRENT_USER\\Software\\Classes\\Directory\\OpenWithList]\r\n'
      + '"' + exeName + '"=""\r\n';
    fs.writeFileSync(tmp, '\ufeff' + content, 'utf16le');
    spawnSync('reg', ['import', tmp], { windowsHide: true });
    try { fs.unlinkSync(tmp); } catch (_) {}
  } catch (_) {}
}

// 双击 .astroknot（无窗口脚本，避免 cmd 黑窗）：
//   - 项目文件夹内的指针文件 → 用资源管理器进入所在项目文件夹
//   - 单文件容器（.astroknot ZIP）→ 交给 AstroKnot 打开
function buildOpenProjectVbs(isPackaged, exe, appPath) {
  // VBS 字符串中双引号需写成两个双引号
  const exePart = (isPackaged ? `"${exe}"` : `"${exe}" "${appPath}"`) + ' --open-project ';
  const launchExpr = '"' + exePart.replace(/"/g, '""') + '""" & p & """"';
  return [
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set sh = CreateObject("WScript.Shell")',
    'If WScript.Arguments.Count > 0 Then',
    '  p = WScript.Arguments(0)',
    '  d = fso.GetParentFolderName(p)',
    '  If d <> "" And fso.FileExists(d & "\\project.json") Then',
    '    sh.Run "explorer.exe """ & d & """", 1, False',
    '  Else',
    '    sh.Run ' + launchExpr + ', 1, False',
    '  End If',
    'End If'
  ].join('\r\n') + '\r\n';
}

/**
 * 注册系统关联（仅 Windows，幂等，失败不阻塞应用启动）
 */
function registerProjectAssociation(appRoot, isPackaged) {
  if (!IS_WIN) return;
  try {
    const exe = process.execPath;
    const appPath = path.resolve(appRoot);
    _appRoot = appPath;
    // 项目文件夹自定义图标统一使用应用目录下的 icon.ico
    const icoPath = path.join(appPath, 'icon.ico');
    _projectIconPath = icoPath;
    // 「用 AstroKnot 打开」命令：打包后直接调 exe；开发模式是 electron.exe <appRoot>
    const openCmd = isPackaged
      ? `"${exe}" --open-project "%1"`
      : `"${exe}" "${appPath}" --open-project "%1"`;
    const iconRef = fs.existsSync(icoPath)
      ? `"${icoPath}",0`
      : (isPackaged ? `"${exe}",0` : `"${path.join(appPath, 'assets', 'icon.png')}"`);
    // .astroknot 单文件（压缩包）专用图标：AstroKnot 图标 + 右下角文件徽标
    const fileIcoPath = path.join(appPath, 'assets', 'astroknot-file.ico');
    const fileIconRef = fs.existsSync(fileIcoPath) ? `"${fileIcoPath}",0` : iconRef;

    // 写入无窗口 VBS（指针 → 进入项目文件夹；单文件容器 → 交给 AstroKnot 打开）
    const vbsDir = dataSettings.getSystemDir() || app.getPath('userData');
    fs.mkdirSync(vbsDir, { recursive: true });
    const vbsPath = path.join(vbsDir, 'open-project-folder.vbs');
    // UTF-16LE + BOM：脚本内嵌应用路径，兼容中文路径
    fs.writeFileSync(vbsPath, '\ufeff' + buildOpenProjectVbs(isPackaged, exe, appPath), 'utf16le');
    const openFolderCmd = `wscript.exe //B "${vbsPath}" "%1"`;

    // .astroknot 文件关联
    regAdd('HKCU\\Software\\Classes\\.astroknot', null, 'AstroKnot.Project');
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project', null, 'AstroKnot 网络项目');
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\DefaultIcon', null, fileIconRef);
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\shell', null, 'open');
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\shell\\open\\command', null, openFolderCmd);
    // .astroknot 文件右键「用 AstroKnot 打开」
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\shell\\AstroKnotOpen', null, '用 AstroKnot 打开');
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\shell\\AstroKnotOpen\\Icon', null, fileIconRef);
    regAdd('HKCU\\Software\\Classes\\AstroKnot.Project\\shell\\AstroKnotOpen\\command', null, openCmd);
    // 文件夹右键「用 AstroKnot 打开」
    regAdd('HKCU\\Software\\Classes\\Directory\\shell\\AstroKnotOpen', null, '用 AstroKnot 打开');
    regAdd('HKCU\\Software\\Classes\\Directory\\shell\\AstroKnotOpen\\Icon', null, iconRef);
    regAdd('HKCU\\Software\\Classes\\Directory\\shell\\AstroKnotOpen\\command', null, openCmd);
    // 文件夹右键「打开方式」子菜单：注册应用 + 加入 Directory 的 OpenWithList
    const appKey = 'HKCU\\Software\\Classes\\Applications\\AstroKnot.exe';
    regAdd(appKey, null, 'AstroKnot');
    regAdd(appKey, 'FriendlyAppName', 'AstroKnot');
    regAdd(appKey + '\\DefaultIcon', null, iconRef);
    regAdd(appKey + '\\shell\\open\\command', null, openCmd);
    addToDirectoryOpenWithList('AstroKnot.exe');
  } catch (err) {
    console.warn('[project-association] 注册文件关联失败:', err.message);
  }
}

function bindProjectAssociationIPC() {
  ipcMain.handle('get-pending-open-project', async () => {
    const target = takePendingOpenProject();
    if (!target) return null;
    const folderPath = await resolveOpenTarget(target);
    if (folderPath) return folderPath;
    // 目标无效（如损坏的 .astroknot 文件）：窗口就绪后提示
    const win = BrowserWindow.getAllWindows()[0] || null;
    try {
      await dialog.showMessageBox(win, {
        type: 'info',
        title: 'AstroKnot',
        message: '无法打开该项目',
        detail: target
      });
    } catch (_) {}
    return null;
  });
}

module.exports = {
  POINTER_EXT,
  getPointerPath,
  writeProjectPointer,
  applyProjectFolderIcon,
  removeProjectPointer,
  cleanupProjectPointers,
  resolvePointerFile,
  normalizeProjectArg,
  resolveOpenTarget,
  parseOpenProjectArg,
  getOpenProjectRawArg,
  registerProjectAssociation,
  bindProjectAssociationIPC,
  setPendingOpenProject,
  takePendingOpenProject,
};

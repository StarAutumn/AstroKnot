// ============================================================
//  main/project-archive.js — .astroknot 单文件项目容器（ZIP）
//  方案2（双形态）：
//    - 库内项目 = 文件夹（工作真身）
//    - .astroknot 单文件 = ZIP 容器（交换/分享格式，类 .docx）
//  打开单文件时解包到工作区缓存目录，保存时重新打包回原 .astroknot
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const dataSettings = require('../data-settings');

const ARCHIVE_EXT = '.astroknot';
// 解包工作区内记录来源 .astroknot 的标记文件（不会被打包进 .astroknot）
const ARCHIVE_MARKER = '.astroknot-archive.json';
// 打包时始终排除的文件/目录（入口指针、文件夹图标配置、回收站元数据）
const PACK_EXCLUDE_NAMES = new Set([
  'desktop.ini',
  ARCHIVE_MARKER,
  '.trash-meta.json',
  '.DS_Store',
  'Thumbs.db',
]);

/**
 * 判断路径是否为 .astroknot 单文件容器（ZIP，文件头 PK）
 * 注意：项目文件夹内的 .astroknot 入口指针是 JSON，不算容器
 */
function isArchiveFile(filePath) {
  try {
    if (!filePath) return false;
    const abs = path.resolve(filePath);
    if (!abs.toLowerCase().endsWith(ARCHIVE_EXT)) return false;
    if (!fs.existsSync(abs)) return false;
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size < 4) return false;
    const fd = fs.openSync(abs, 'r');
    const head = Buffer.alloc(4);
    try { fs.readSync(fd, head, 0, 4, 0); } finally { fs.closeSync(fd); }
    // ZIP 魔数 PK\x03\x04（本地文件头）
    return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  } catch (_) {
    return false;
  }
}

/** 简短稳定哈希（用于工作区目录名，避免路径冲突） */
function shortHash(str) {
  return crypto.createHash('md5').update(String(str).toLowerCase()).digest('hex').slice(0, 8);
}

/** 解包工作区根目录：{systemDir}/workspace/{文件名}_{hash8} */
function getArchiveWorkspaceDir(archivePath) {
  const abs = path.resolve(archivePath);
  const base = path.basename(abs, path.extname(abs)).replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) || 'project';
  const systemDir = dataSettings.getSystemDir() || path.join(dataSettings.getDataRoot() || '', 'system');
  return path.join(systemDir, 'workspace', base + '_' + shortHash(abs));
}

/** 读取工作区项目内的来源标记（非单文件项目返回 null） */
function readArchiveMarker(projectFolderPath) {
  try {
    if (!projectFolderPath) return null;
    const markerPath = path.join(projectFolderPath, ARCHIVE_MARKER);
    if (!fs.existsSync(markerPath)) return null;
    const marker = JSON.parse(fs.readFileSync(markerPath, 'utf-8'));
    if (!marker || typeof marker.archivePath !== 'string' || !marker.archivePath) return null;
    return marker;
  } catch (_) {
    return null;
  }
}

/** 项目文件夹是否来自 .astroknot 单文件容器 */
function isArchiveBackedFolder(projectFolderPath) {
  return !!readArchiveMarker(projectFolderPath);
}

/**
 * 把项目文件夹打包为 .astroknot（ZIP 容器），原子写入（临时文件 + 重命名）
 * 排除：desktop.ini、.astroknot 指针、来源标记、回收站元数据
 */
async function packProjectFolderToArchive(folderPath, archivePath) {
  const srcRoot = path.resolve(folderPath);
  const target = path.resolve(archivePath);
  if (!fs.existsSync(path.join(srcRoot, 'project.json'))) {
    throw new Error('项目文件夹无效（缺少 project.json）');
  }

  const zip = new JSZip();
  const addDir = (dir, relBase) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      if (!relBase && PACK_EXCLUDE_NAMES.has(name)) continue;
      if (!relBase && name.toLowerCase().endsWith(ARCHIVE_EXT)) continue; // 入口指针不打包
      if (relBase && name === 'desktop.ini') continue;
      const abs = path.join(dir, name);
      const rel = relBase ? relBase + '/' + name : name;
      if (entry.isDirectory()) {
        zip.folder(rel);
        addDir(abs, rel);
      } else if (entry.isFile()) {
        zip.file(rel, fs.readFileSync(abs));
      }
    }
  };
  addDir(srcRoot, '');

  const buf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmpPath = target + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmpPath, buf);
  try {
    fs.renameSync(tmpPath, target);
  } catch (_) {
    // Windows 目标被占用等场景：先删除旧文件再重命名
    try {
      fs.rmSync(target, { force: true });
      fs.renameSync(tmpPath, target);
    } catch (err) {
      try { fs.rmSync(tmpPath, { force: true }); } catch (_) {}
      throw err;
    }
  }
  return target;
}

/**
 * 从 .astroknot 单文件容器读取 project.json（不落盘解包）
 * 返回解析后的项目核心数据；无效或读取失败返回 null
 */
async function readArchiveProjectJson(archivePath) {
  try {
    const abs = path.resolve(archivePath);
    if (!fs.existsSync(abs)) return null;
    const buf = fs.readFileSync(abs);
    const zip = await JSZip.loadAsync(buf);
    // 优先取层级最浅的 project.json（兼容 zip 内带一层顶层目录的情况）
    let best = null;
    for (const [rawName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const rel = String(rawName || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (rel === 'project.json' || rel.endsWith('/project.json')) {
        const depth = rel.split('/').length;
        if (!best || depth < best.depth) best = { depth, entry };
      }
    }
    if (!best) return null;
    const text = await best.entry.async('string');
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

/**
 * 解包 .astroknot 到工作区缓存目录，写入来源标记，返回项目文件夹路径
 * （zip 内容可能带一层顶层目录，自动定位 project.json 所在目录）
 */
async function extractArchiveToWorkspace(archivePath) {
  const abs = path.resolve(archivePath);
  if (!fs.existsSync(abs)) throw new Error('文件不存在');
  const archiveStat = fs.statSync(abs);
  const workspaceRoot = getArchiveWorkspaceDir(abs);

  // 复用已有工作区：来源路径、大小、修改时间都一致时无需重新解包（避免覆盖未保存的工作区改动）
  const findExistingProjectRoot = (dir) => {
    if (fs.existsSync(path.join(dir, 'project.json'))) return dir;
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory() && fs.existsSync(path.join(dir, e.name, 'project.json'))) {
          return path.join(dir, e.name);
        }
      }
    } catch (_) {}
    return null;
  };
  if (fs.existsSync(workspaceRoot)) {
    const existingRoot = findExistingProjectRoot(workspaceRoot);
    if (existingRoot) {
      const existingMarker = readArchiveMarker(existingRoot);
      if (existingMarker && existingMarker.archivePath === abs
          && existingMarker.archiveMtimeMs === archiveStat.mtimeMs
          && existingMarker.archiveSize === archiveStat.size) {
        return existingRoot;
      }
    }
  }

  const buf = fs.readFileSync(abs);
  const zip = await JSZip.loadAsync(buf);

  fs.rmSync(workspaceRoot, { recursive: true, force: true });
  fs.mkdirSync(workspaceRoot, { recursive: true });

  const rootResolved = path.resolve(workspaceRoot);
  for (const [rawName, entry] of Object.entries(zip.files)) {
    // 规范化 zip 内路径，防止路径穿越（zip-slip）
    const rel = String(rawName || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel) continue;
    if (rel.startsWith('__MACOSX/') || rel.endsWith('.DS_Store')) continue;
    const dest = path.resolve(workspaceRoot, rel);
    if (dest !== rootResolved && !dest.startsWith(rootResolved + path.sep)) continue;
    if (entry.dir) {
      fs.mkdirSync(dest, { recursive: true });
      continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const data = await entry.async('nodebuffer');
    fs.writeFileSync(dest, data);
  }

  // 定位项目根目录
  let projectRoot = workspaceRoot;
  if (!fs.existsSync(path.join(projectRoot, 'project.json'))) {
    const subDirs = fs.readdirSync(workspaceRoot, { withFileTypes: true }).filter(e => e.isDirectory());
    const found = subDirs.find(e => fs.existsSync(path.join(workspaceRoot, e.name, 'project.json')));
    if (!found) {
      fs.rmSync(workspaceRoot, { recursive: true, force: true });
      throw new Error('不是有效的 AstroKnot 项目文件（缺少 project.json）');
    }
    projectRoot = path.join(workspaceRoot, found.name);
  }

  // 写入来源标记（保存时据此回写原 .astroknot）
  const stat = archiveStat;
  const marker = {
    archivePath: abs,
    archiveMtimeMs: stat.mtimeMs,
    archiveSize: stat.size,
    extractedAt: Date.now(),
  };
  fs.writeFileSync(path.join(projectRoot, ARCHIVE_MARKER), JSON.stringify(marker, null, 2), 'utf-8');
  return projectRoot;
}

/**
 * 保存后回写：把工作区文件夹重新打包回原 .astroknot，并刷新来源标记
 * 非单文件项目返回 null
 */
async function repackArchiveFromWorkspace(projectFolderPath) {
  const marker = readArchiveMarker(projectFolderPath);
  if (!marker) return null;
  const archivePath = marker.archivePath;
  await packProjectFolderToArchive(projectFolderPath, archivePath);
  try {
    const stat = fs.statSync(archivePath);
    marker.archiveMtimeMs = stat.mtimeMs;
    marker.archiveSize = stat.size;
    marker.savedAt = Date.now();
    fs.writeFileSync(
      path.join(projectFolderPath, ARCHIVE_MARKER),
      JSON.stringify(marker, null, 2),
      'utf-8'
    );
  } catch (_) {}
  return archivePath;
}

module.exports = {
  ARCHIVE_EXT,
  ARCHIVE_MARKER,
  isArchiveFile,
  getArchiveWorkspaceDir,
  readArchiveMarker,
  readArchiveProjectJson,
  isArchiveBackedFolder,
  packProjectFolderToArchive,
  extractArchiveToWorkspace,
  repackArchiveFromWorkspace,
};

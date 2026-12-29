import { execFileSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BaseCloudDriveBridge } from './drive-base.mjs';
import {
  ARCHIVE_EXTENSIONS,
  SUBTITLE_EXTENSIONS,
  getExtension,
} from './matcher.mjs';

export const LOCAL_RECYCLE_DIR_NAME = '_RecycleBin_已清理广告';

const IGNORED_SYSTEM_ENTRIES = new Set([
  LOCAL_RECYCLE_DIR_NAME.toLowerCase(),
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  '@eadir',
  '#recycle',
  '$recycle.bin',
  'system volume information',
]);

export function normalizeLocalPath(rawPath = '') {
  const trimmed = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return '';
  return path.resolve(trimmed);
}

export function isUnsafeFilesystemRoot(absPath = '') {
  const resolved = normalizeLocalPath(absPath);
  if (!resolved) return true;
  const parsed = path.parse(resolved);
  // 防止操作盘符根目录 (C:\)、Unix 根目录 (/) 或 UNC 共享根 (\\host\share\)
  const cleanResolved = resolved.replace(/[\\/]+$/, '');
  const cleanRoot = parsed.root.replace(/[\\/]+$/, '');
  return cleanResolved.toLowerCase() === cleanRoot.toLowerCase();
}

function findLocalArchiveExtractor() {
  const candidates =
    process.platform === 'win32'
      ? [
          { type: 'bz', bin: 'C:\\Program Files\\Bandizip\\bz.exe' },
          { type: '7z', bin: 'C:\\Program Files\\7-Zip\\7z.exe' },
          { type: '7z', bin: 'C:\\Program Files (x86)\\7-Zip\\7z.exe' },
          { type: 'unrar', bin: 'C:\\Program Files\\WinRAR\\UnRAR.exe' },
          { type: 'winrar', bin: 'C:\\Program Files\\WinRAR\\WinRAR.exe' },
        ]
      : [
          { type: '7z', bin: '/usr/bin/7z' },
          { type: '7z', bin: '/usr/local/bin/7z' },
          { type: '7z', bin: '/opt/homebrew/bin/7z' },
          { type: 'unrar', bin: '/usr/bin/unrar' },
          { type: 'unrar', bin: '/opt/homebrew/bin/unrar' },
        ];

  for (const c of candidates) {
    if (fsSync.existsSync(c.bin)) return c;
  }
  return { type: 'tar', bin: 'tar' };
}

function getPythonCommand() {
  return process.platform === 'win32' ? 'python' : 'python3';
}

function decodeZipEntriesViaPython(archivePath) {
  const pyScript = `
import json, sys, zipfile
p = sys.argv[1]
entries = []
with zipfile.ZipFile(p, 'r') as zf:
    for info in zf.infolist():
        if info.is_dir():
            continue
        name = info.filename
        if not (info.flag_bits & 0x800):
            try:
                raw = name.encode('cp437')
                for enc in ('utf-8', 'gbk', 'gb18030', 'shift_jis'):
                    try:
                        name = raw.decode(enc)
                        break
                    except Exception:
                        pass
            except Exception:
                pass
        entries.append({'path': name.replace('\\\\', '/'), 'size': info.file_size})
print(json.dumps(entries, ensure_ascii=False))
`.trim();

  const pyBin = getPythonCommand();
  try {
    const out = execFileSync(pyBin, ['-c', pyScript, archivePath], {
      encoding: 'utf8',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return JSON.parse(out);
  } catch (err) {
    if (pyBin === 'python3') {
      const out = execFileSync('python', ['-c', pyScript, archivePath], {
        encoding: 'utf8',
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return JSON.parse(out);
    }
    throw err;
  }
}

function extractZipViaPython(archivePath, destDir, secret = '') {
  const pyScript = `
import os, sys, zipfile
src, dst, pwd = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(dst, exist_ok=True)
pwd_bytes = pwd.encode('utf-8') if pwd else None
with zipfile.ZipFile(src, 'r') as zf:
    for info in zf.infolist():
        name = info.filename
        if not (info.flag_bits & 0x800):
            try:
                raw = name.encode('cp437')
                for enc in ('utf-8', 'gbk', 'gb18030', 'shift_jis'):
                    try:
                        name = raw.decode(enc)
                        break
                    except Exception:
                        pass
            except Exception:
                pass
        parts = [p for p in name.replace('\\\\', '/').split('/') if p and p not in ('.', '..')]
        if not parts:
            continue
        out_path = os.path.abspath(os.path.join(dst, *parts))
        if not out_path.startswith(os.path.abspath(dst)):
            continue
        if info.is_dir():
            os.makedirs(out_path, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with zf.open(info, pwd=pwd_bytes) as fin, open(out_path, 'wb') as fout:
            fout.write(fin.read())
`.trim();

  const pyBin = getPythonCommand();
  try {
    execFileSync(pyBin, ['-c', pyScript, archivePath, destDir, secret || ''], {
      stdio: 'pipe',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
  } catch (err) {
    if (pyBin === 'python3') {
      execFileSync('python', ['-c', pyScript, archivePath, destDir, secret || ''], {
        stdio: 'pipe',
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      return;
    }
    throw err;
  }
}

function listArchiveEntriesWithTool(archivePath, secret = '') {
  const ext = getExtension(archivePath);
  if (ext === 'zip') {
    try {
      return decodeZipEntriesViaPython(archivePath);
    } catch {
      // fall through to external extractor
    }
  }

  const tool = findLocalArchiveExtractor();
  if (tool.type === '7z') {
    const args = ['l', '-slt', '-ba', archivePath];
    if (secret) args.splice(1, 0, `-p${secret}`);
    const out = execFileSync(tool.bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const entries = [];
    let cur = {};
    for (const rawLine of out.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) {
        if (cur.path && cur.folder !== '+') {
          entries.push({ path: cur.path.replace(/\\/g, '/'), size: Number(cur.size || 0) });
        }
        cur = {};
        continue;
      }
      const m = line.match(/^([^=]+?)\s*=\s*(.*)$/);
      if (!m) continue;
      const k = m[1].trim().toLowerCase();
      if (k === 'path') cur.path = m[2].trim();
      else if (k === 'size') cur.size = m[2].trim();
      else if (k === 'folder') cur.folder = m[2].trim();
    }
    if (cur.path && cur.folder !== '+') {
      entries.push({ path: cur.path.replace(/\\/g, '/'), size: Number(cur.size || 0) });
    }
    return entries;
  }

  if (tool.type === 'tar') {
    const out = execFileSync(tool.bin, ['-tf', archivePath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return out
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/\\/g, '/'))
      .filter((l) => l && !l.endsWith('/'))
      .map((p) => ({ path: p, size: 0 }));
  }

  throw new Error(`未检测到支持列出 "${path.basename(archivePath)}" 的本地解压工具（建议安装 7-Zip）`);
}

export function extractLocalArchiveFile(archivePath, destDir, secret = '') {
  fsSync.mkdirSync(destDir, { recursive: true });
  const ext = getExtension(archivePath);
  if (ext === 'zip') {
    try {
      extractZipViaPython(archivePath, destDir, secret);
      return;
    } catch {
      // fall through to external extractor
    }
  }

  const tool = findLocalArchiveExtractor();
  if (tool.type === 'bz') {
    const args = ['x', '-y', `-o:${destDir}`];
    if (secret) args.push(`-p:${secret}`);
    args.push(archivePath);
    execFileSync(tool.bin, args, { stdio: 'pipe' });
  } else if (tool.type === '7z') {
    const args = ['x', archivePath, `-o${destDir}`, '-y'];
    if (secret) args.splice(1, 0, `-p${secret}`);
    execFileSync(tool.bin, args, { stdio: 'pipe' });
  } else if (tool.type === 'unrar') {
    const args = ['x', '-y'];
    if (secret) args.push(`-p${secret}`);
    args.push(archivePath, destDir + path.sep);
    execFileSync(tool.bin, args, { stdio: 'pipe' });
  } else if (tool.type === 'winrar') {
    const args = ['x', '-ibck', '-y'];
    if (secret) args.push(`-p${secret}`);
    args.push(archivePath, destDir + path.sep);
    execFileSync(tool.bin, args, { stdio: 'pipe' });
  } else {
    execFileSync(tool.bin, ['-xf', archivePath, '-C', destDir], { stdio: 'pipe' });
  }
}

async function movePathSafely(srcPath, destPath) {
  if (srcPath === destPath) return;
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  try {
    await fs.rename(srcPath, destPath);
  } catch (err) {
    if (err?.code === 'EXDEV') {
      await fs.copyFile(srcPath, destPath);
      await fs.unlink(srcPath);
      return;
    }
    throw err;
  }
}

async function renameCaseAware(srcPath, destPath) {
  if (srcPath === destPath) return;
  // Windows / macOS 大小写不敏感文件系统仅修改大小写时，走两段临时名中转
  if (srcPath.toLowerCase() === destPath.toLowerCase()) {
    const tempPath = `${srcPath}.__cmo_case_${Date.now().toString(36)}__`;
    await fs.rename(srcPath, tempPath);
    await fs.rename(tempPath, destPath);
    return;
  }
  await movePathSafely(srcPath, destPath);
}

/**
 * 本地磁盘 / macOS / NAS (SMB / NFS / Docker 映射卷) 原生文件系统桥接层
 * 零 Chrome 依赖，支持原生重命名/移动、本地多层压缩包解压、安全隔离回收站以及防 PT 断种硬链接保种模式。
 */
export class LocalDriveBridge extends BaseCloudDriveBridge {
  constructor({ rootDir = '' } = {}) {
    super(null, { driveType: 'local', driveLabel: '本地/NAS磁盘' });
    this._recycleRootDir = rootDir ? normalizeLocalPath(rootDir) : '';
  }

  getRootDirId() {
    return path.parse(process.cwd()).root || '/';
  }

  setRecycleRootDir(dirPath) {
    if (dirPath) {
      this._recycleRootDir = normalizeLocalPath(dirPath);
    }
  }

  async detectActiveCid() {
    return { cid: null, source: 'local_requires_path' };
  }

  _buildFolderPathSegments(absDir) {
    const norm = normalizeLocalPath(absDir);
    const parsed = path.parse(norm);
    const segments = [{ name: parsed.root || '/', cid: parsed.root || '/' }];
    const rel = norm.slice(parsed.root.length);
    const parts = rel.split(/[\\/]+/).filter(Boolean);
    let accum = parsed.root;
    for (const seg of parts) {
      accum = path.join(accum, seg);
      segments.push({ name: seg, cid: accum });
    }
    return segments;
  }

  async listDirectChildren(dirPath) {
    const targetDir = normalizeLocalPath(dirPath);
    if (!targetDir) {
      throw new Error('本地目录路径不能为空');
    }
    let stat;
    try {
      stat = await fs.stat(targetDir);
    } catch (err) {
      throw new Error(`本地目录不存在或无权访问: "${targetDir}" (${err.message})`);
    }
    if (!stat.isDirectory()) {
      throw new Error(`指定路径不是文件夹: "${targetDir}"`);
    }

    const entries = await fs.readdir(targetDir, { withFileTypes: true });
    const folders = [];
    const files = [];

    for (const ent of entries) {
      const name = ent.name;
      if (!name || IGNORED_SYSTEM_ENTRIES.has(name.toLowerCase())) continue;
      if (name.startsWith('._')) continue;

      const fullPath = path.join(targetDir, name);
      let isDir = ent.isDirectory();
      let isFile = ent.isFile();
      let size = 0;

      if (ent.isSymbolicLink()) {
        try {
          const targetStat = await fs.stat(fullPath);
          isDir = targetStat.isDirectory();
          isFile = targetStat.isFile();
          size = targetStat.size || 0;
        } catch {
          continue;
        }
      } else if (isFile) {
        try {
          const st = await fs.stat(fullPath);
          size = st.size || 0;
        } catch {
          size = 0;
        }
      }

      if (isDir) {
        folders.push({
          isFile: false,
          id: fullPath,
          parentId: targetDir,
          path: fullPath,
          pickCode: '',
          name,
          ico: 'folder',
          size: 0,
        });
      } else if (isFile) {
        files.push({
          isFile: true,
          id: fullPath,
          parentId: targetDir,
          path: fullPath,
          pickCode: '',
          name,
          ico: '',
          size,
        });
      }
    }

    const folderPath = this._buildFolderPathSegments(targetDir);
    return {
      cid: targetDir,
      folderPath,
      fullPathText: targetDir,
      folders,
      files,
    };
  }

  async resolvePathToCid(pathInput) {
    const abs = normalizeLocalPath(pathInput);
    if (!abs) {
      throw new Error('请传入有效的本地或 NAS 挂载目录路径 (--path)');
    }
    const stat = await fs.stat(abs).catch(() => null);
    if (!stat || !stat.isDirectory()) {
      throw new Error(`未找到指定的本地/NAS目录: "${abs}"`);
    }
    this.setRecycleRootDir(abs);
    return {
      cid: abs,
      name: path.basename(abs) || abs,
      fullPathText: abs,
    };
  }

  async searchFolders(keyword, baseDir = process.cwd()) {
    const kw = String(keyword || '').trim().toLowerCase();
    const startDir = normalizeLocalPath(baseDir);
    const hits = [];
    const maxDepth = 4;

    const walk = async (curDir, depth) => {
      if (depth > maxDepth || hits.length >= 20) return;
      let entries;
      try {
        entries = await fs.readdir(curDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (!ent.isDirectory() || IGNORED_SYSTEM_ENTRIES.has(ent.name.toLowerCase())) continue;
        const full = path.join(curDir, ent.name);
        if (ent.name.toLowerCase().includes(kw)) {
          try {
            const listing = await this.listDirectChildren(full);
            hits.push({
              cid: full,
              fullPath: full,
              totalItems: listing.files.length + listing.folders.length,
              sampleItem: listing.files[0]?.name || listing.folders[0]?.name || '',
            });
          } catch {
            // ignore unreadable dir
          }
        }
        if (depth < maxDepth) {
          await walk(full, depth + 1);
        }
      }
    };

    await walk(startDir, 1);
    return hits;
  }

  async ensureFolder(parentDir, folderName) {
    const absParent = normalizeLocalPath(parentDir);
    const targetDir = path.join(absParent, folderName);
    const existed = fsSync.existsSync(targetDir);
    await fs.mkdir(targetDir, { recursive: true });
    return {
      cid: targetDir,
      created: !existed,
    };
  }

  async batchRename(renameItems, { onProgress = null } = {}) {
    const actionable = renameItems.filter((item) => item.oldName !== item.newName);
    let completed = 0;

    for (const item of actionable) {
      const srcPath = normalizeLocalPath(item.id);
      const parentDir = path.dirname(srcPath);
      const destPath = path.join(parentDir, item.newName);

      if (srcPath.toLowerCase() !== destPath.toLowerCase() && fsSync.existsSync(destPath)) {
        throw new Error(`本地重命名冲突，目标已存在: "${destPath}"`);
      }

      await renameCaseAware(srcPath, destPath);
      item.id = destPath;
      item.path = destPath;
      item.name = item.newName;
      completed += 1;
      if (completed % 20 === 0 || completed === actionable.length) {
        onProgress?.(`本地文件重命名进度: ${completed}/${actionable.length}`);
      }
    }

    return {
      renamedCount: actionable.length,
      skippedSameNameCount: renameItems.length - actionable.length,
    };
  }

  async batchMoveToFolder(targetDir, items, { onProgress = null } = {}) {
    const absDest = normalizeLocalPath(targetDir);
    await fs.mkdir(absDest, { recursive: true });

    const actionable = items.filter((item) => {
      const curParent = normalizeLocalPath(item.parentId || path.dirname(item.id));
      return curParent.toLowerCase() !== absDest.toLowerCase();
    });

    let moved = 0;
    for (const item of actionable) {
      const srcPath = normalizeLocalPath(item.id);
      const fileName = path.basename(srcPath) || item.name || item.oldName;
      const destPath = path.join(absDest, fileName);

      if (fsSync.existsSync(destPath) && srcPath.toLowerCase() !== destPath.toLowerCase()) {
        throw new Error(`本地移动冲突，目标文件已存在: "${destPath}"`);
      }

      await movePathSafely(srcPath, destPath);
      item.id = destPath;
      item.path = destPath;
      item.parentId = absDest;
      moved += 1;
      if (moved % 20 === 0 || moved === actionable.length) {
        onProgress?.(`本地目录 (${path.basename(absDest)}) 移动进度: ${moved}/${actionable.length}`);
      }
    }

    return { movedCount: actionable.length };
  }

  /**
   * 安全清理策略：
   * - 已校验 100% 为空的旧子文件夹直接 rmdir 移除；
   * - 广告文件或待清理压缩包绝不物理删除，一律移入资源根目录的 `_RecycleBin_已清理广告/` 隔离文件夹以便随时恢复。
   */
  async deleteItemsToRecycleBin(parentDir, itemIds = []) {
    if (!itemIds || itemIds.length === 0) return { state: true };
    const recycleBase = path.join(
      this._recycleRootDir || normalizeLocalPath(parentDir),
      LOCAL_RECYCLE_DIR_NAME
    );

    try {
      for (const rawId of itemIds) {
        const target = normalizeLocalPath(rawId);
        if (!fsSync.existsSync(target)) continue;
        const st = await fs.lstat(target);

        if (st.isDirectory()) {
          const children = await fs.readdir(target);
          if (children.length === 0) {
            await fs.rmdir(target);
            continue;
          }
        }

        await fs.mkdir(recycleBase, { recursive: true });
        const baseName = path.basename(target);
        let dest = path.join(recycleBase, baseName);
        if (fsSync.existsSync(dest)) {
          const parsed = path.parse(baseName);
          dest = path.join(recycleBase, `${parsed.name}_${Date.now().toString(36)}${parsed.ext}`);
        }
        await movePathSafely(target, dest);
      }
      return { state: true, error: '' };
    } catch (err) {
      return { state: false, error: err.message };
    }
  }

  /**
   * 本地非破坏性字幕压缩包预检（Dry-Run 只读列表，不写入任何临时文件）
   */
  async inspectArchiveSubtitles(archiveFile, { secret = '' } = {}) {
    const absArchive = normalizeLocalPath(archiveFile.id || archiveFile.path);
    try {
      const rawEntries = listArchiveEntriesWithTool(absArchive, secret);
      const subtitleEntries = [];
      const nestedArchiveEntries = [];

      for (const ent of rawEntries) {
        const norm = String(ent.path || '').replace(/^\/+/, '');
        if (!norm || norm.includes('__MACOSX/')) continue;
        const parts = norm.split('/').filter(Boolean);
        const fileName = parts[parts.length - 1];
        const innerDir = parts.slice(0, -1).join('/');
        const ext = getExtension(fileName);

        if (SUBTITLE_EXTENSIONS.has(ext)) {
          subtitleEntries.push({
            fileName,
            innerDir,
            parentFolderName: parts.length >= 2 ? parts[parts.length - 2] : '',
            size: Number(ent.size || 0),
          });
        } else if (ARCHIVE_EXTENSIONS.has(ext)) {
          nestedArchiveEntries.push({ fileName, innerDir, size: Number(ent.size || 0) });
        }
      }

      return {
        ok: true,
        error: '',
        subtitleEntries,
        nestedArchiveEntries,
        relevantTopFiles: [],
        relevantTopDirs: [],
      };
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        subtitleEntries: [],
        nestedArchiveEntries: [],
        relevantTopFiles: [],
        relevantTopDirs: [],
      };
    }
  }

  /**
   * 本地自动解压字幕压缩包（支持 2-pass 嵌套子压缩包展开）
   */
  async extractSubtitleArchives(
    archiveFiles = [],
    { secret = '', maxPasses = 2, deleteArchives = false, onProgress = null } = {}
  ) {
    let unpackedCount = 0;
    let skippedNonSubCount = 0;
    const failedArchives = [];
    const stagingCids = [];

    const unpackSingle = async (arch, pass) => {
      const absArchive = normalizeLocalPath(arch.id || arch.path);
      const inspectRes = await this.inspectArchiveSubtitles(arch, { secret });
      if (!inspectRes.ok) {
        failedArchives.push({
          name: arch.name,
          relativeDir: arch.relativeDir || '',
          error: inspectRes.error,
        });
        onProgress?.(`[!] 本地解压预检失败 "${arch.name}": ${inspectRes.error}`);
        return [];
      }

      if (inspectRes.subtitleEntries.length === 0 && inspectRes.nestedArchiveEntries.length === 0) {
        skippedNonSubCount += 1;
        onProgress?.(`[-] 跳过非字幕压缩包: "${arch.name}"`);
        return [];
      }

      const stem = arch.name
        .replace(/\.(?:tar\.(?:gz|bz2|xz)|part0*1\.rar|[^.]+)$/i, '')
        .replace(/[\\/:*?"<>|]+/g, '_')
        .trim();
      const stagingDir = path.join(
        path.dirname(absArchive),
        `_字幕解压_${stem || 'subs'}_${pass}_${Date.now().toString(36)}`
      );

      onProgress?.(`正在本地解压字幕压缩包: "${arch.name}" -> ${path.basename(stagingDir)}`);
      try {
        extractLocalArchiveFile(absArchive, stagingDir, secret);
        unpackedCount += 1;
        stagingCids.push(stagingDir);

        if (deleteArchives) {
          await this.deleteItemsToRecycleBin(path.dirname(absArchive), [absArchive]);
        }

        // 查找解压产物中的嵌套压缩包供下一轮展开
        const nestedFound = [];
        const walkNested = async (dir, rel = '') => {
          const ents = await fs.readdir(dir, { withFileTypes: true });
          for (const e of ents) {
            const full = path.join(dir, e.name);
            const r = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) {
              await walkNested(full, r);
            } else if (ARCHIVE_EXTENSIONS.has(getExtension(e.name))) {
              nestedFound.push({ id: full, path: full, name: e.name, relativeDir: r });
            }
          }
        };
        await walkNested(stagingDir);
        return nestedFound;
      } catch (err) {
        failedArchives.push({
          name: arch.name,
          relativeDir: arch.relativeDir || '',
          error: err.message,
        });
        onProgress?.(`[!] 本地解压失败 "${arch.name}": ${err.message}`);
        return [];
      }
    };

    let currentQueue = [...archiveFiles];
    for (let pass = 1; pass <= maxPasses && currentQueue.length > 0; pass += 1) {
      const nextQueue = [];
      for (const arch of currentQueue) {
        const nested = await unpackSingle(arch, pass);
        nextQueue.push(...nested);
      }
      currentQueue = nextQueue;
    }

    return {
      unpackedCount,
      skippedNonSubCount,
      failedArchives,
      stagingCids,
    };
  }

  /**
   * 防 PT 断种：硬链接保种输出（源目录 100% 只读不动，在 outputRootDir 生成标准目录与硬链接）
   */
  async materializeHardlinkPlan({
    outputRootDir,
    plannedItems = [],
    onProgress = null,
  }) {
    const absOutputRoot = normalizeLocalPath(outputRootDir);
    await fs.mkdir(absOutputRoot, { recursive: true });

    const createdFiles = [];
    let hardlinkedCount = 0;
    let copiedCount = 0;

    for (const item of plannedItems) {
      const srcPath = normalizeLocalPath(item.id);
      const targetDir = item.targetFolderName
        ? path.join(absOutputRoot, item.targetFolderName)
        : absOutputRoot;
      await fs.mkdir(targetDir, { recursive: true });
      const destPath = path.join(targetDir, item.newName);

      if (fsSync.existsSync(destPath)) {
        // 已存在同名目标文件则跳过，避免破坏已有库文件
        continue;
      }

      if (item.mediaType === 'video') {
        try {
          await fs.link(srcPath, destPath);
          hardlinkedCount += 1;
        } catch (err) {
          if (err?.code === 'EXDEV') {
            throw new Error(
              `硬链接创建失败（跨磁盘/跨分区不支持硬链接）: "${srcPath}" -> "${destPath}"。请确保 --output 目录与源目录位于同一磁盘/NAS存储池！`
            );
          }
          throw err;
        }
      } else {
        // 字幕体积小，优先硬链接，跨卷或压缩包临时字幕则直接复制
        try {
          await fs.link(srcPath, destPath);
          hardlinkedCount += 1;
        } catch {
          await fs.copyFile(srcPath, destPath);
          copiedCount += 1;
        }
      }

      createdFiles.push({
        sourcePath: srcPath,
        destPath,
        mediaType: item.mediaType || 'file',
      });
    }

    onProgress?.(
      `保种硬链接模式输出完成：硬链接 ${hardlinkedCount} 个，复制字幕/伴随文件 ${copiedCount} 个 -> ${absOutputRoot}`
    );

    return {
      outputRootDir: absOutputRoot,
      createdFiles,
      hardlinkedCount,
      copiedCount,
    };
  }

  resolveRenamedFolderId(oldPath, newFolderName) {
    const abs = normalizeLocalPath(oldPath);
    return path.join(path.dirname(abs), newFolderName);
  }

  async reloadView() {
    // 本地磁盘无需刷新浏览器视图
  }
}

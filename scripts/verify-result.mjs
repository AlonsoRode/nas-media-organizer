import { parseArgs } from 'node:util';
import {
  CdpManager,
  CdpPageSession,
  looksLikeLocalFilesystemPath,
  normalizeDriveType,
  validateCdpPort,
} from './cdp-client.mjs';
import { Cloud115Bridge } from './115-api.mjs';
import { BaiduDriveBridge } from './baidu-api.mjs';
import { QuarkDriveBridge } from './quark-api.mjs';
import { LocalDriveBridge } from './local-api.mjs';

function createDriveBridge(driveType, session) {
  if (driveType === 'local') return new LocalDriveBridge();
  if (driveType === 'baidu') return new BaiduDriveBridge(session);
  if (driveType === 'quark') return new QuarkDriveBridge(session);
  return new Cloud115Bridge(session);
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      cid: { type: 'string' },
      path: { type: 'string' },
      drive: { type: 'string', default: 'auto' },
      port: { type: 'string', default: '9222' },
      'clean-empty-dirs': { type: 'boolean', default: false },
    },
    allowPositionals: true,
    strict: true,
  });

  const targetCid = values.cid || values.path || positionals[0];
  if (!targetCid) {
    throw new Error('请传入待核验的目标文件夹标识 (如: node verify-result.mjs --cid "<cid/fid/path>")');
  }
  const cleanEmptyDirs = Boolean(values['clean-empty-dirs']);
  const requestedDrive = normalizeDriveType(values.drive);
  const isLocal =
    requestedDrive === 'local' ||
    (requestedDrive === 'auto' && looksLikeLocalFilesystemPath(targetCid));

  let session = null;
  let bridge;
  if (isLocal) {
    bridge = createDriveBridge('local', null);
    bridge.setRecycleRootDir(targetCid);
  } else {
    const cdp = new CdpManager(validateCdpPort(values.port || 9222));
    const { driveType, tab } = await cdp.findOrOpenDriveTab(requestedDrive);
    session = new CdpPageSession(tab.webSocketDebuggerUrl);
    await session.connect();
    bridge = createDriveBridge(driveType, session);
  }

  try {
    const initial = await bridge.listDirectChildren(targetCid);
    const nonSeasonDirs = initial.folders
      .filter((f) => !/^(?:Season\s+\d+|Specials)$/i.test(f.name.trim()))
      .map((f) => ({ id: f.id, parentId: f.parentId, name: f.name, depth: 1, relPath: f.name }));

    if (cleanEmptyDirs && nonSeasonDirs.length > 0) {
      await bridge.cleanVerifiedEmptySubfolders(nonSeasonDirs, (msg) => console.log('[补清理]', msg));
    }

    const finalRoot = await bridge.listDirectChildren(targetCid);
    const sortedFolders = [...finalRoot.folders].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true })
    );

    console.log(`\n=== 最终目录核验 (${bridge.driveLabel}): ${finalRoot.fullPathText} ===`);
    console.log(`顶层子文件夹数: ${sortedFolders.length} | 顶层散落文件数: ${finalRoot.files.length}`);

    let grandTotalFiles = 0;
    for (const dir of sortedFolders) {
      const sub = await bridge.listDirectChildren(dir.id);
      const names = sub.files
        .map((x) => x.name)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      grandTotalFiles += names.length;
      console.log(
        `  ${dir.name.padEnd(11)} | 共 ${String(names.length).padStart(2)} 个文件 | 首尾: ${names[0] || '-'} ~ ${names[names.length - 1] || '-'}`
      );
    }
    console.log(`=== 核验总文件数: ${grandTotalFiles} ===`);

    await bridge.reloadView(targetCid);
  } finally {
    if (session) await session.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

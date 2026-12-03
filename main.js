/**
 * VLC-Style Player - Electron main process
 * A VLC-inspired media player. Native menus, file dialogs, settings,
 * snapshots, subtitle discovery, single-instance + file-association handling.
 */

const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

app.setName('VLC-Style Player');

const VIDEO_EXT = ['.mp4', '.m4v', '.mkv', '.webm', '.avi', '.mov', '.ogv', '.ogg', '.wmv', '.flv', '.ts', '.m2ts', '.mpg', '.mpeg', '.3gp', '.m2v'];
const SUB_EXT = ['.srt', '.vtt', '.ass', '.ssa', '.sub'];

let mainWindow = null;

/* ---------------------------------------------------------------- settings */
function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch {
    return {};
  }
}
function writeSettings(obj) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(obj, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ window */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#141414',
    title: 'VLC-Style Player',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  // surface renderer problems in the main console for troubleshooting
  mainWindow.webContents.on('console-message', (...args) => {
    const level = args[1];
    const message = args[2];
    if (typeof message === 'string' && (level === 2 || level === 3 || /error/i.test(message))) {
      console.log('[renderer]', message);
    }
  });
  mainWindow.webContents.on('preload-error', (_e, preloadPath, err) => {
    console.error('[preload-error]', preloadPath, err);
  });
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[render-process-gone]', details);
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.on('enter-full-screen', () => {
    if (mainWindow) mainWindow.webContents.send('menu-action', 'fullscreen-on');
  });
  mainWindow.on('leave-full-screen', () => {
    if (mainWindow) mainWindow.webContents.send('menu-action', 'fullscreen-off');
  });
}

function sendMenu(action) {
  if (mainWindow) mainWindow.webContents.send('menu-action', action);
}

function sendOpenPaths(paths) {
  if (mainWindow) mainWindow.webContents.send('open-paths', paths);
}

/* --------------------------------------------------------------- video args */
function extractVideoFiles(args) {
  const out = [];
  for (const a of args || []) {
    if (!a || a.startsWith('-') || a === '.') continue;
    try {
      const abs = path.resolve(a);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        const ext = path.extname(abs).toLowerCase();
        if (VIDEO_EXT.includes(ext)) out.push(abs);
      }
    } catch {
      /* ignore */
    }
  }
  return out;
}

/* ------------------------------------------------------------- native menu */
function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Open File…', accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open-files') },
        { label: 'Open Folder…', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendMenu('open-folder') },
        { label: 'Open Network Stream…', accelerator: 'CmdOrCtrl+N', click: () => sendMenu('open-url') },
        { type: 'separator' },
        { label: 'Open Subtitle…', accelerator: 'CmdOrCtrl+Shift+V', click: () => sendMenu('open-subtitle') },
        { type: 'separator' },
        { label: 'Exit', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
      ],
    },
    {
      label: 'Playback',
      submenu: [
        { label: 'Play / Pause', click: () => sendMenu('play-pause') },
        { label: 'Stop', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenu('stop') },
        { type: 'separator' },
        { label: 'Previous', accelerator: 'CmdOrCtrl+Left', click: () => sendMenu('prev') },
        { label: 'Next', accelerator: 'CmdOrCtrl+Right', click: () => sendMenu('next') },
        { type: 'separator' },
        { label: 'Speed Up', click: () => sendMenu('speed-up') },
        { label: 'Speed Down', click: () => sendMenu('speed-down') },
        { label: 'Normal Speed', accelerator: 'CmdOrCtrl+0', click: () => sendMenu('speed-normal') },
        { type: 'separator' },
        { label: 'Repeat Mode', click: () => sendMenu('repeat-cycle') },
        { label: 'Shuffle', click: () => sendMenu('shuffle-toggle') },
        { type: 'separator' },
        { label: 'Toggle Playlist', accelerator: 'CmdOrCtrl+L', click: () => sendMenu('toggle-playlist') },
      ],
    },
    {
      label: 'Audio',
      submenu: [
        { label: 'Increase Volume', accelerator: 'CmdOrCtrl+Up', click: () => sendMenu('vol-up') },
        { label: 'Decrease Volume', accelerator: 'CmdOrCtrl+Down', click: () => sendMenu('vol-down') },
        { label: 'Mute', accelerator: 'CmdOrCtrl+M', click: () => sendMenu('mute') },
        { type: 'separator' },
        { label: 'Equalizer…', accelerator: 'CmdOrCtrl+E', click: () => sendMenu('toggle-eq') },
      ],
    },
    {
      label: 'Video',
      submenu: [
        { label: 'Fullscreen', accelerator: 'F11', click: () => sendMenu('fullscreen') },
        { label: 'Snapshot', accelerator: 'CmdOrCtrl+Alt+S', click: () => sendMenu('snapshot') },
        { type: 'separator' },
        {
          label: 'Aspect Ratio',
          submenu: [
            { label: 'Fit (native)', click: () => sendMenu('aspect:fit') },
            { label: 'Crop', click: () => sendMenu('aspect:crop') },
            { label: 'Stretch', click: () => sendMenu('aspect:stretch') },
            { label: '16:9', click: () => sendMenu('aspect:16:9') },
            { label: '4:3', click: () => sendMenu('aspect:4:3') },
            { label: '1:1', click: () => sendMenu('aspect:1:1') },
          ],
        },
        { type: 'separator' },
        { label: 'Always on Top', accelerator: 'CmdOrCtrl+T', click: () => sendMenu('always-on-top') },
      ],
    },
    {
      label: 'Subtitle',
      submenu: [
        { label: 'Add Subtitle File…', accelerator: 'CmdOrCtrl+Shift+U', click: () => sendMenu('open-subtitle') },
        { label: 'Toggle Subtitles', click: () => sendMenu('toggle-subtitles') },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        { label: 'Previous Track', click: () => sendMenu('prev') },
        { label: 'Next Track', click: () => sendMenu('next') },
        { type: 'separator' },
        { label: 'Open Settings Folder', click: () => shell.openPath(app.getPath('userData')) },
        { label: 'Show Snapshots Folder', click: () => sendMenu('show-snapshots') },
        { type: 'separator' },
        { label: 'Media Information…', accelerator: 'CmdOrCtrl+I', click: () => sendMenu('media-info') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Shortcuts', click: () => sendMenu('shortcuts') },
        {
          label: 'About',
          click: () =>
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About VLC-Style Player',
              message: 'VLC-Style Player',
              detail:
                'A VLC-inspired media player built with Electron.\n\n' +
                'Version 1.0.0\n' +
                'Electron ' + process.versions.electron + '\n' +
                'Chromium ' + process.versions.chrome + '\n\n' +
                'Inspired by the design of VLC media player. Not affiliated with VideoLAN.',
            }),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------- ipc: dialogs */
ipcMain.handle('dialog:openFiles', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Media',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Video', extensions: VIDEO_EXT.map((e) => e.slice(1)) },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return r;
});

ipcMain.handle('dialog:openFolder', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Folder',
    properties: ['openDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true, filePaths: [] };
  return r;
});

ipcMain.handle('dialog:openSubtitle', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Subtitle',
    properties: ['openFile'],
    filters: [
      { name: 'Subtitles', extensions: SUB_EXT.map((e) => e.slice(1)) },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return r;
});

/* -------------------------------------------------------------- ipc: fs ops */
ipcMain.handle('fs:listVideos', async (_e, dir) => {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files = entries
      .filter((d) => d.isFile() && VIDEO_EXT.includes(path.extname(d.name).toLowerCase()))
      .map((d) => path.join(dir, d.name))
      .sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true, sensitivity: 'base' }));
    return files;
  } catch {
    return [];
  }
});

ipcMain.handle('fs:readSubtitle', async (_e, filePath) => {
  try {
    let text = fs.readFileSync(filePath, 'utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return { path: filePath, name: path.basename(filePath), content: text };
  } catch (err) {
    return { error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('fs:autoSubtitle', async (_e, videoPath) => {
  try {
    const dir = path.dirname(videoPath);
    const base = path.join(dir, path.basename(videoPath, path.extname(videoPath)));
    for (const ext of SUB_EXT) {
      const candidate = base + ext;
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    /* ignore */
  }
  return null;
});

ipcMain.handle('fs:saveSnapshot', async (_e, dataUrl) => {
  const m = /^data:image\/png;base64,(.*)$/s.exec(dataUrl || '');
  if (!m) throw new Error('Invalid image data');
  let baseDir;
  try {
    baseDir = path.join(app.getPath('pictures'), 'VLC-Style Player Snapshots');
  } catch {
    baseDir = path.join(app.getPath('documents'), 'VLC-Style Player Snapshots');
  }
  fs.mkdirSync(baseDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(baseDir, 'snapshot-' + stamp + '.png');
  fs.writeFileSync(file, Buffer.from(m[1], 'base64'));
  return file;
});

ipcMain.handle('shell:showItem', async (_e, p) => {
  shell.showItemInFolder(p);
  return true;
});

ipcMain.handle('shell:openPath', async (_e, p) => shell.openPath(p));

ipcMain.handle('snapshots:folder', async () => {
  try {
    return path.join(app.getPath('pictures'), 'VLC-Style Player Snapshots');
  } catch {
    return app.getPath('documents');
  }
});

/* -------------------------------------------------------------- ipc: misc */
ipcMain.handle('settings:load', async () => readSettings());
ipcMain.handle('settings:save', async (_e, payload) => writeSettings(payload));

ipcMain.handle('app:getInfo', async () => ({
  name: app.getName(),
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
}));

ipcMain.handle('window:toggleFullScreen', async () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});
ipcMain.handle('window:getFullScreen', async () => (mainWindow ? mainWindow.isFullScreen() : false));
ipcMain.handle('window:setAlwaysOnTop', async (_e, value) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(!!value);
  return mainWindow.isAlwaysOnTop();
});

/* ------------------------------------------------------------ app lifecycle */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      const files = extractVideoFiles(argv);
      if (files.length) sendOpenPaths(files);
    }
  });

  app.whenReady().then(() => {
    buildMenu();
    createWindow();

    const initial = extractVideoFiles(process.argv.slice(1));
    if (initial.length && mainWindow) {
      mainWindow.webContents.once('did-finish-load', () => sendOpenPaths(initial));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

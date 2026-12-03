/**
 * Preload bridge. Keeps the renderer sandboxed (contextIsolation) while
 * exposing a small, explicit API for files, subtitles, settings and windows.
 */

const { contextBridge, ipcRenderer } = require('electron');
const { pathToFileURL } = require('url');

const menuListeners = new Set();
ipcRenderer.on('menu-action', (_e, action) => {
  for (const cb of menuListeners) {
    try {
      cb(action);
    } catch (err) {
      console.error(err);
    }
  }
});

const openPathListeners = new Set();
ipcRenderer.on('open-paths', (_e, paths) => {
  for (const cb of openPathListeners) {
    try {
      cb(paths);
    } catch (err) {
      console.error(err);
    }
  }
});

contextBridge.exposeInMainWorld('api', {
  // dialogs
  openFiles: () => ipcRenderer.invoke('dialog:openFiles'),
  openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
  openSubtitle: () => ipcRenderer.invoke('dialog:openSubtitle'),

  // filesystem helpers
  listVideos: (dir) => ipcRenderer.invoke('fs:listVideos', dir),
  readSubtitle: (p) => ipcRenderer.invoke('fs:readSubtitle', p),
  autoSubtitle: (videoPath) => ipcRenderer.invoke('fs:autoSubtitle', videoPath),
  saveSnapshot: (dataUrl) => ipcRenderer.invoke('fs:saveSnapshot', dataUrl),
  showItem: (p) => ipcRenderer.invoke('shell:showItem', p),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  snapshotsFolder: () => ipcRenderer.invoke('snapshots:folder'),

  // settings
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),

  // window
  toggleFullScreen: () => ipcRenderer.invoke('window:toggleFullScreen'),
  getFullScreen: () => ipcRenderer.invoke('window:getFullScreen'),
  setAlwaysOnTop: (v) => ipcRenderer.invoke('window:setAlwaysOnTop', v),

  // info + events
  getInfo: () => ipcRenderer.invoke('app:getInfo'),
  onMenu: (cb) => {
    menuListeners.add(cb);
    return () => menuListeners.delete(cb);
  },
  onOpenPaths: (cb) => {
    openPathListeners.add(cb);
    return () => openPathListeners.delete(cb);
  },

  // utilities
  toFileUrl: (p) => pathToFileURL(p).href,
  pathSep: require('path').sep,
});

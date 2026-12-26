'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const api = {
  getCfg: () => ipcRenderer.invoke('cfg:get'),
  saveCfg: (c) => ipcRenderer.invoke('cfg:save', c),
  pickPaths: (kind) => ipcRenderer.invoke('paths:pick', kind),
  addPaths: (paths) => ipcRenderer.invoke('paths:add', paths),
  remove: (id) => ipcRenderer.invoke('item:remove', { id }),
  rename: (id, name) => ipcRenderer.invoke('item:rename', { id, name }),
  open: (id) => ipcRenderer.invoke('item:open', { id }),
  reorder: (id, beforeId) => ipcRenderer.invoke('item:reorder', { id, beforeId }),
  makeFolder: (ids) => ipcRenderer.invoke('folder:make', { ids }),
  moveIntoFolder: (id, folderId) => ipcRenderer.invoke('folder:move', { id, folderId }),
  moveOut: (id) => ipcRenderer.invoke('item:moveOut', { id }),
  mergeFromFolder: (id, targetId) => ipcRenderer.invoke('folder:merge', { id, targetId }),
  unpackFolder: (id) => ipcRenderer.invoke('folder:unpack', { id }),
  setSide: (side) => ipcRenderer.invoke('side:set', side),
  setLang: (l) => ipcRenderer.invoke('lang:set', l),
  setAutostart: (on) => ipcRenderer.invoke('autostart:set', on),
  contextMenu: (payload) => ipcRenderer.invoke('menu:show', payload),
  panelState: (payload) => ipcRenderer.invoke('panel:state', payload),
  dragState: (v) => ipcRenderer.send('drag:state', !!v),
  tongueAt: (pt) => ipcRenderer.send('tongue:at', pt),
  tongueEnd: (save) => ipcRenderer.send('tongue:end', save !== false),
  moveEnter: () => ipcRenderer.send('move:enter'),
  iconFor: (id) => ipcRenderer.invoke('icon:get', id),
  startApps: () => ipcRenderer.invoke('start:apps'),
  startIcon: (aumid) => ipcRenderer.invoke('start:icon', aumid),
  addStartApp: (a) => ipcRenderer.invoke('start:add', a),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  dbg: () => ipcRenderer.invoke('dbg'),
  log: (o) => ipcRenderer.send('dbglog', o),
  quit: () => ipcRenderer.invoke('app:quit'),
  on: (ch, cb) => ipcRenderer.on(ch, (e, d) => cb(d)),
};

contextBridge.exposeInMainWorld('api', api);

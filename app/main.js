'use strict';
const { app, BrowserWindow, ipcMain, screen, shell, dialog, Menu, nativeTheme, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const APP_DIR = __dirname;
const PACKAGED = app.isPackaged;      // نسخة مجمّعة: البيانات في %APPDATA%\\GlassDock
const DATA = PACKAGED ? path.join(app.getPath('appData'), 'GlassDock') : path.join(APP_DIR, 'data');
const ICONS = path.join(DATA, 'icons');
const CFG_PATH = path.join(DATA, 'dock.json');
const SCRIPTS = path.join(APP_DIR, 'scripts');

fs.mkdirSync(ICONS, { recursive: true });

const DOCK_W = 72;
const GAP = 10;
const PANEL_W = 296;
const SIDE_PAD = 24;                 // shadow room on the far side of the panel
const WIN_W = DOCK_W + GAP + PANEL_W + SIDE_PAD;   // 402
const TONGUE_W = 48;                 // hover hit-zone width from the screen edge
const TONGUE_H = 150;                // hover hit-zone height
const TONGUE_CENTER = 0.45;          // vertical center as a share of work area height
const HIDE_DELAY = 500;              // ms after pointer leaves before the drawer hides
const POLL_MS = 50;
const SIDES = ['right', 'left', 'top', 'bottom'];

/* ---------------- لغة الواجهة ---------------- */
const LANGS = ['ar', 'en'];
function normLang(v) { return LANGS.includes(v) ? v : ''; }
// الافتراضي عربي دائماً؛ الإنجليزية تُختار من القائمة (أو GD_LANG=en للاختبار)
function lang() { return normLang(cfg && cfg.lang) || normLang(process.env.GD_LANG) || 'ar'; }
const S = {
  ar: {
    open: 'فتح', rename: 'إعادة تسمية', eject: 'إخراج من المجلد', remove: 'إزالة', unpack: 'تفكيك المجلد',
    addStart: 'إضافة من قائمة ابدأ…', addFile: 'إضافة ملف…', addDir: 'إضافة مجلد…',
    sideRight: 'الطرف الأيمن', sideLeft: 'الطرف الأيسر', sideTop: 'الطرف العلوي', sideBottom: 'الطرف السفلي',
    moveFree: 'تحريك حر…', autostart: 'يعمل مع بداية ويندوز', quit: 'إغلاق الدرج',
    langItem: 'اللغة: English', pickDir: 'اختر مجلداً', pickFile: 'اختر تطبيقاً أو ملفاً', folderName: 'مجلد',
  },
  en: {
    open: 'Open', rename: 'Rename', eject: 'Remove from folder', remove: 'Remove', unpack: 'Ungroup folder',
    addStart: 'Add from Start menu…', addFile: 'Add file…', addDir: 'Add folder…',
    sideRight: 'Right edge', sideLeft: 'Left edge', sideTop: 'Top edge', sideBottom: 'Bottom edge',
    moveFree: 'Free move…', autostart: 'Run at Windows startup', quit: 'Quit',
    langItem: 'Language: العربية', pickDir: 'Choose a folder', pickFile: 'Choose an app or file', folderName: 'Folder',
  },
};
function T(k) { const d = S[lang()] || S.ar; return d[k] != null ? d[k] : k; }

function normSide(v) { return SIDES.includes(v) ? v : 'right'; }
function isVerticalSide(s) { return s === 'right' || s === 'left'; }
function tonguePct() {
  const v = Number(cfg && cfg.tonguePct);
  if (!isFinite(v)) return TONGUE_CENTER;
  return Math.min(1, Math.max(0, v));
}

let win = null;
let cfg = loadConfig();
let isOpen = false;
let isFullscreen = false;
let panelRect = null;                // client coords of the open panel
let closeTimer = null;
let dragActive = false;              // سحب جارٍ من الدرج: يمنع الإخفاء مهما طال
let dragPingAt = 0;
let moveMode = false;                // وضع «تحريك حر»: المقبض قابل للسحب
let movePt = null;
let moveTick = null;
const DRAG_STALE = 8000;             // مهلة أمان إذا انقطع السحب بلا إشعار

function dragHeld() { return dragActive && (Date.now() - dragPingAt) < DRAG_STALE; }
let fgProc = null;

/* ---------------- config ---------------- */

function seedItems() {
  const en = normLang(process.env.GD_LANG) === 'en';
  const candidates = [
    [en ? 'Explorer' : 'المستكشف', 'C:\\Windows\\explorer.exe'],
    [en ? 'Edge' : 'إيدج', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'],
    [en ? 'Notepad' : 'المفكرة', 'C:\\Windows\\System32\\notepad.exe'],
    [en ? 'Terminal' : 'الطرفية', path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'wt.exe')],
    [en ? 'Calculator' : 'الحاسبة', 'C:\\Windows\\System32\\calc.exe'],
  ];
  return candidates
    .filter(([, p]) => { try { return fs.existsSync(p); } catch { return false; } })
    .map(([name, p]) => ({ id: newId(), type: 'app', name, path: p }));
}

function newId() { return crypto.randomBytes(5).toString('hex'); }

function defaultConfig() {
  return { side: 'right', tonguePct: TONGUE_CENTER, autostart: true, lang: '', items: seedItems() };
}

const AR_COLL = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' });
function sortAlpha() {
  if (!cfg || !Array.isArray(cfg.items)) return;
  cfg.items.sort((a, b) => AR_COLL.compare(String((a && a.name) || ''), String((b && b.name) || '')));
}
function sortItemsAlpha() {
  const walk = (arr) => arr.forEach(it => {
    if (it.type === 'folder' && Array.isArray(it.children)) {
      it.children.sort((a, b) => AR_COLL.compare(String(a.name || ''), String(b.name || '')));
      walk(it.children);
    }
  });
  sortAlpha();
  walk(cfg.items);
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CFG_PATH, 'utf8'));
    const tp = Number(raw.tonguePct);
    const c = {
      side: normSide(raw.side),
      tonguePct: isFinite(tp) ? Math.min(1, Math.max(0, tp)) : TONGUE_CENTER,
      autostart: raw.autostart !== false,
      lang: normLang(raw.lang),
      manualOrder: raw.manualOrder === true,
      items: Array.isArray(raw.items) ? raw.items : [],
    };
    return c;
  } catch {
    const c = defaultConfig();
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(CFG_PATH, JSON.stringify(c, null, 2), 'utf8'); } catch {}
    return c;
  }
}

function saveConfig() {
  try { fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2), 'utf8'); } catch {}
}

function broadcastConfig() {
  saveConfig();
  if (win && !win.isDestroyed()) win.webContents.send('cfg', cfg);
}

if (!cfg.manualOrder) { sortItemsAlpha(); try { saveConfig(); } catch {} }

/* ---------------- window ---------------- */

function workArea() {
  return screen.getPrimaryDisplay().workArea;
}

function geometry() {
  const wa = workArea();
  const side = normSide(cfg.side);
  const vert = isVerticalSide(side);
  let x, y, w, h, tongue, drawer, panel;

  if (vert) {
    x = side === 'right' ? wa.x + wa.width - WIN_W : wa.x;
    y = wa.y; w = WIN_W; h = wa.height;

    // المقبض: مركزه على الطرف بحسب النسبة المحفوظة، ثم يُضبط داخل حدود الشاشة
    const half = TONGUE_H / 2;
    const cy = Math.max(wa.y + half, Math.min(wa.y + wa.height - half, wa.y + wa.height * tonguePct()));
    const ty = Math.round(cy - half);
    tongue = side === 'right'
      ? { x: wa.x + wa.width - TONGUE_W, y: ty, w: TONGUE_W, h: TONGUE_H }
      : { x: wa.x, y: ty, w: TONGUE_W, h: TONGUE_H };
    drawer = side === 'right'
      ? { x: x + WIN_W - DOCK_W - 6, y: y, w: DOCK_W + 6, h: h }
      : { x: x, y: y, w: DOCK_W + 6, h: h };
    const dx = side === 'right' ? x + DOCK_W + 6 : x + WIN_W - DOCK_W - 6;
    panel = { x: dx, y: y, w: WIN_W - DOCK_W - 6, h: h };
  } else {
    x = wa.x; y = side === 'bottom' ? wa.y + wa.height - WIN_W : wa.y;
    w = wa.width; h = WIN_W;

    const half = TONGUE_H / 2;
    const cx = Math.max(wa.x + half, Math.min(wa.x + wa.width - half, wa.x + wa.width * tonguePct()));
    const tx = Math.round(cx - half);
    tongue = side === 'bottom'
      ? { x: tx, y: wa.y + wa.height - TONGUE_W, w: TONGUE_H, h: TONGUE_W }
      : { x: tx, y: wa.y, w: TONGUE_H, h: TONGUE_W };
    drawer = side === 'bottom'
      ? { x: x, y: y + WIN_W - DOCK_W - 6, w: w, h: DOCK_W + 6 }
      : { x: x, y: y, w: w, h: DOCK_W + 6 };
    const dy = side === 'bottom' ? y + DOCK_W + 6 : y + WIN_W - DOCK_W - 6;
    panel = { x: x, y: dy, w: w, h: WIN_W - DOCK_W - 6 };
  }

  return { wa, side, x, y, w, h, tongue, drawer, panel };
}

function createWindow() {
  const g = geometry();
  win = new BrowserWindow({
    x: g.x, y: g.y, width: g.w, height: g.h,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: true,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile(path.join(APP_DIR, 'ui', 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    applyIgnore(true);
    win.webContents.send('state', stateObj());
    if (shotUrl) win.webContents.send('shot', { url: shotUrl, w: g.w, h: g.h });
  });
  win.on('closed', () => { win = null; });
}

function applyIgnore(v) {
  if (!win || win.isDestroyed()) return;
  try {
    if (v) win.setIgnoreMouseEvents(true, { forward: true });
    else win.setIgnoreMouseEvents(false);
  } catch {}
}

function stateObj() {
  return { open: isOpen, fullscreen: isFullscreen, side: normSide(cfg.side), tonguePct: tonguePct(), move: moveMode, dark: nativeTheme.shouldUseDarkColors, lang: lang() };
}

/* ---------------- خلفية زجاجية: التقاط ما خلف النافذة ---------------- */

let shotUrl = '';
let shotBusy = false;
let shotTick = null;

async function grabShot() {
  if (shotBusy || !win || win.isDestroyed() || isOpen || isFullscreen) return;
  shotBusy = true;
  try {
    const b = win.getBounds();
    const d = screen.getDisplayMatching(b);
    const disp = d.bounds;
    const srcs = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.max(1, Math.round(disp.width * 0.5)), height: Math.max(1, Math.round(disp.height * 0.5)) },
    });
    const src = srcs.find(s => String(s.display_id) === String(d.id)) || srcs[0];
    if (!src) return;
    const img = src.thumbnail;
    const s = img.getSize();
    const rx = Math.max(0, Math.round((b.x - disp.x) / disp.width * s.width));
    const ry = Math.max(0, Math.round((b.y - disp.y) / disp.height * s.height));
    const rw = Math.max(1, Math.min(s.width - rx, Math.round(b.width / disp.width * s.width)));
    const rh = Math.max(1, Math.min(s.height - ry, Math.round(b.height / disp.height * s.height)));
    const crop = img.crop({ x: rx, y: ry, width: rw, height: rh });
    const tiny = crop.resize({ width: 52, quality: 'good' });
    const soft = tiny.resize({ width: b.width, height: b.height, quality: 'good' });
    const url = 'data:image/jpeg;base64,' + soft.toJPEG(80).toString('base64');
    if (url !== shotUrl) {
      shotUrl = url;
      win.webContents.send('shot', { url, w: b.width, h: b.height });
    }
  } catch (e) {
  } finally {
    shotBusy = false;
  }
}

function startShots() {
  if (shotTick) return;
  shotTick = setInterval(grabShot, 400);
  setTimeout(grabShot, 900);
}

function pushState() {
  if (win && !win.isDestroyed()) win.webContents.send('state', stateObj());
}

function openNow() {
  if (isOpen || isFullscreen) return;
  isOpen = true;
  clearCloseTimer();
  applyIgnore(false);
  pushState();
}

function closeNow() {
  if (!isOpen) return;
  if (dragHeld()) return;            // لا يُغلق ما دام إصبعك ساحباً
  if (moveMode) exitMove(false);     // خرج من وضع التحريك بلا حفظ
  isOpen = false;
  panelRect = null;
  clearCloseTimer();
  applyIgnore(true);
  pushState();
  setTimeout(grabShot, 260);
}

function clearCloseTimer() {
  if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
}

/* ---------------- pointer tracking ---------------- */

function inRect(p, r) {
  return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function panelScreenRect() {
  if (!panelRect || !win || win.isDestroyed()) return null;
  const b = win.getBounds();
  return { x: b.x + panelRect.x, y: b.y + panelRect.y, w: panelRect.w, h: panelRect.h };
}

function poll() {
  if (!win || win.isDestroyed()) return;
  if (isFullscreen) { if (isOpen) closeNow(); return; }
  let p;
  try { p = screen.getCursorScreenPoint(); } catch { return; }
  const g = geometry();
  if (!isOpen) {
    if (inRect(p, g.tongue)) openNow();
    return;
  }
  const overDrawer = inRect(p, g.drawer);
  const overPanel = inRect(p, panelScreenRect());
  if (overDrawer || overPanel || dragHeld() || moveMode) {
    clearCloseTimer();
  } else if (!closeTimer) {
    closeTimer = setTimeout(() => { closeTimer = null; closeNow(); }, HIDE_DELAY);
  }
}

/* ---------------- fullscreen watcher ---------------- */

function startWatcher() {
  const script = path.join(SCRIPTS, 'fgwatch.ps1');
  try {
    fgProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
    let buf = '';
    fgProc.stdout.on('data', d => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line === '1' || line === '0') setFullscreen(line === '1');
      }
    });
    fgProc.on('error', () => {});
    fgProc.on('exit', () => { setTimeout(() => { if (!app.isQuitting) startWatcher(); }, 3000); });
  } catch {}
}

function setFullscreen(v) {
  if (isFullscreen === v) return;
  isFullscreen = v;
  if (v && isOpen) closeNow();
  pushState();
}

/* ---------------- icons ---------------- */

const iconJobs = new Map();

/* حدّ لتشغيل سكربتات الأيقونات معاً: تشغيل عشرات نسخ powershell دفعة واحدة يُغرق الجهاز */
const PS_MAX = 8;
let psActive = 0;
const psWait = [];
function psSlot() {
  if (psActive < PS_MAX) { psActive++; return Promise.resolve(); }
  return new Promise(res => psWait.push(res));
}
function psFree() {
  psActive = Math.max(0, psActive - 1);
  const nx = psWait.shift();
  if (nx) { psActive++; nx(); }
}

function iconName(p) {
  return crypto.createHash('md5').update(String(p).toLowerCase()).digest('hex').slice(0, 16) + '.png';
}

function trimIcon(file) {
  return psSlot().then(() => new Promise(res => {
    let ps;
    try {
      ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'trimicon.ps1'), '-Path', file], { windowsHide: true });
    } catch { psFree(); res(); return; }
    const fin = () => { psFree(); res(); };
    ps.on('exit', fin);
    ps.on('error', fin);
  }));
}

function iconFor(p) {
  const file = path.join(ICONS, iconName(p));
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return Promise.resolve(file);
  if (iconJobs.has(file)) return iconJobs.get(file);
  const job = psSlot().then(() => new Promise(resolve => {
    let ps;
    try {
      ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'icon.ps1'), '-Source', p, '-OutPng', file], { windowsHide: true });
    } catch { psFree(); resolve(null); return; }
    const done = () => {
      psFree();
      try { iconJobs.delete(file); } catch {}
      const ok = fs.existsSync(file) && fs.statSync(file).size > 0;
      if (!ok) { resolve(null); return; }
      trimIcon(file).then(() => {
        send('icon-ok', { path: p, icon: path.basename(file) });
        resolve(file);
      });
    };
    ps.on('exit', done);
    ps.on('error', () => { psFree(); try { iconJobs.delete(file); } catch {} resolve(null); });
  }));
  iconJobs.set(file, job);
  return job;
}

/* ---------------- تطبيقات المتجر (AppX/AUMID) ---------------- */

function uwpKey(aumid) { return 'uwp:' + String(aumid); }

function iconForUwp(aumid) {
  const key = uwpKey(aumid);
  const file = path.join(ICONS, iconName(key));
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return Promise.resolve(file);
  if (iconJobs.has(file)) return iconJobs.get(file);
  const job = psSlot().then(() => new Promise(resolve => {
    let ps;
    try {
      const script = AUMID_RE.test(String(aumid)) ? 'uwpicon.ps1' : 'appicon.ps1';
      ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, script), '-Aumid', String(aumid), '-OutPng', file], { windowsHide: true });
    } catch { psFree(); resolve(null); return; }
    const done = () => {
      psFree();
      try { iconJobs.delete(file); } catch {}
      const ok = fs.existsSync(file) && fs.statSync(file).size > 0;
      if (!ok) { resolve(null); return; }
      trimIcon(file).then(() => {
        send('icon-ok', { path: key, icon: path.basename(file) });
        resolve(file);
      });
    };
    ps.on('exit', done);
    ps.on('error', () => { psFree(); try { iconJobs.delete(file); } catch {} resolve(null); });
  }));
  iconJobs.set(file, job);
  return job;
}

/* ---------------- shortcuts (.lnk) ---------------- */

function resolveLnk(p) {
  return new Promise(res => {
    if (path.extname(String(p)).toLowerCase() !== '.lnk') return res(null);
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, 'lnk.ps1'), '-Path', p],
      { windowsHide: true, maxBuffer: 1 << 20 }, (e, out) => {
        if (e) return res(null);
        try {
          const line = String(out || '').trim().split(/\r?\n/).filter(Boolean).pop();
          const j = JSON.parse(line);
          if (!j || !j.target) return res(null);
          if (!fs.existsSync(j.target)) return res(null);
          return res({ target: j.target, args: j.args || '', cwd: j.cwd || '' });
        } catch { res(null); }
      });
  });
}

async function migrateLinks() {
  let dirty = false;
  for (const it of allItemsFlat()) {
    if (!it.path || path.extname(it.path).toLowerCase() !== '.lnk') continue;
    const r = await resolveLnk(it.path);
    if (!r) continue;
    it.path = r.target;
    if (r.args) it.args = r.args; else delete it.args;
    if (r.cwd) it.cwd = r.cwd; else delete it.cwd;
    it.icon = iconName(it.path);
    dirty = true;
  }
  if (dirty) { saveConfig(); iconKickAll(); broadcastConfig(); }
}

/* ---------------- items ---------------- */

function iconKickAll() {
  for (const it of allItemsFlat()) {
    if (it.aumid) iconForUwp(it.aumid).catch(() => {});
    else if (it.path) iconFor(it.path).catch(() => {});
  }
}

function normalizeIcons() {
  let dirty = false;
  for (const it of allItemsFlat()) {
    if (it.aumid) {
      if (!it.icon) { it.icon = iconName(uwpKey(it.aumid)); dirty = true; }
      iconForUwp(it.aumid).catch(() => {});
      continue;
    }
    if (!it.path) continue;
    if (!it.icon) { it.icon = iconName(it.path); dirty = true; }
    iconFor(it.path).catch(() => {});
  }
  if (dirty) saveConfig();
}

function freshItem(p, type) {
  const base = path.basename(p);
  const ext = path.extname(base);
  const name = (type === 'dir' ? base : base.slice(0, base.length - ext.length)) || base;
  return { id: newId(), type: type === 'dir' ? 'folder-link' : 'app', name, path: p, icon: iconName(p) };
}

function allItemsFlat() {
  const out = [];
  for (const it of cfg.items) {
    out.push(it);
    if (it.type === 'folder' && Array.isArray(it.children)) out.push(...it.children);
  }
  return out;
}

function existsInList(p) {
  const k = p.toLowerCase();
  return allItemsFlat().some(it => it.path && it.path.toLowerCase() === k);
}

async function addPaths(paths) {
  const added = [];
  for (const raw of paths) {
    const p = String(raw || '');
    if (!p || !fs.existsSync(p)) continue;
    if (existsInList(p)) continue;
    let st;
    try { st = fs.statSync(p); } catch { continue; }
    const it = freshItem(p, st.isDirectory() ? 'dir' : 'file');
    if (path.extname(p).toLowerCase() === '.lnk' && !st.isDirectory()) {
      const r = await resolveLnk(p);
      if (r) {
        if (existsInList(r.target)) continue;
        it.path = r.target;
        if (r.args) it.args = r.args;
        if (r.cwd) it.cwd = r.cwd;
        it.icon = iconName(r.target);
      }
    }
    cfg.items.push(it);
    added.push(it);
    iconFor(it.path).catch(() => {});
  }
  if (!cfg.manualOrder) sortItemsAlpha();
  broadcastConfig();
  return { added: added.length };
}

function findItem(id) {
  for (const it of cfg.items) {
    if (it.id === id) return { item: it, parent: null };
    if (it.type === 'folder' && Array.isArray(it.children)) {
      const c = it.children.find(x => x.id === id);
      if (c) return { item: c, parent: it };
    }
  }
  return null;
}

function pruneEmptyFolders() {
  const before = cfg.items.length;
  cfg.items = cfg.items.filter(x => !(x.type === 'folder' && !(Array.isArray(x.children) && x.children.length)));
  return cfg.items.length !== before;
}

function removeItem(id) {
  const hit = findItem(id);
  if (!hit) return;
  if (hit.parent) hit.parent.children = hit.parent.children.filter(x => x.id !== id);
  else cfg.items = cfg.items.filter(x => x.id !== id);
  pruneEmptyFolders();
  broadcastConfig();
}

function renameItem(id, name) {
  const hit = findItem(id);
  const clean = String(name || '').trim().slice(0, 40);
  if (!hit || !clean) return;
  hit.item.name = clean;
  broadcastConfig();
}

function makeFolder(ids) {
  const targets = cfg.items.filter(x => ids.includes(x.id) && x.type !== 'folder');
  if (targets.length < 2) return null;
  const folder = { id: newId(), type: 'folder', name: T('folderName'), children: targets.map(t => ({ ...t })) };
  const firstIndex = cfg.items.findIndex(x => x.id === targets[0].id);
  cfg.items = cfg.items.filter(x => !ids.includes(x.id));
  cfg.items.splice(Math.max(0, Math.min(firstIndex, cfg.items.length)), 0, folder);
  broadcastConfig();
  return folder.id;
}

function moveIntoFolder(id, folderId) {
  const src = findItem(id);
  const dst = cfg.items.find(x => x.id === folderId && x.type === 'folder');
  if (!src || !dst || src.item.id === dst.id) return;
  if (src.item.type === 'folder') return;
  if (src.parent) src.parent.children = src.parent.children.filter(x => x.id !== id);
  else cfg.items = cfg.items.filter(x => x.id !== id);
  if (!dst.children) dst.children = [];
  if (!dst.children.some(c => c.path === src.item.path)) dst.children.push({ ...src.item });
  pruneEmptyFolders();
  broadcastConfig();
}

function moveOut(id) {
  const hit = findItem(id);
  if (!hit || !hit.parent) return;
  const item = hit.item;
  hit.parent.children = hit.parent.children.filter(x => x.id !== id);
  if (!cfg.items.some(x => x.path && item.path && x.path.toLowerCase() === item.path.toLowerCase())) cfg.items.push({ ...item });
  pruneEmptyFolders();
  broadcastConfig();
}

function reorder(id, beforeId) {
  if (id === beforeId) return;
  const from = cfg.items.findIndex(x => x.id === id);
  if (from < 0) return;
  const [it] = cfg.items.splice(from, 1);
  let to = beforeId ? cfg.items.findIndex(x => x.id === beforeId) : -1;
  if (to < 0) cfg.items.push(it); else cfg.items.splice(to, 0, it);
  cfg.manualOrder = true;
  broadcastConfig();
}

/* ---------------- autostart ---------------- */

function setAutostart(on) {
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
    if (on) {
      const val = PACKAGED ? `"${process.execPath}"` : `"${process.execPath}" "${APP_DIR}"`;
      execFile('reg', ['add', key, '/v', 'GlassDock', '/t', 'REG_SZ', '/d', val, '/f'], { windowsHide: true }, () => {});
    } else {
      execFile('reg', ['delete', key, '/v', 'GlassDock', '/f'], { windowsHide: true }, () => {});
    }
  } catch {}
}

/* ---------------- open ---------------- */

function regQuery(key, value) {
  return new Promise(res => {
    const args = value ? ['query', key, '/v', value] : ['query', key, '/ve'];
    execFile('reg', args, { windowsHide: true }, (e, stdout) => res(e ? '' : String(stdout || '')));
  });
}

function splitCmd(cmd) {
  const s = String(cmd || '').trim();
  const m = /^"([^"]+)"\s*(.*)$/.exec(s) || /^(\S+)\s*(.*)$/.exec(s);
  if (!m) return null;
  return { exe: m[1], args: m[2] || '' };
}

function splitArgs(s) {
  const out = []; let cur = '', q = false;
  for (const ch of String(s || '')) {
    if (ch === '"') { q = !q; continue; }
    if (/\s/.test(ch) && !q) { if (cur) { out.push(cur); cur = ''; } continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const DIRECT_EXT = new Set(['.lnk', '.exe', '.url', '.bat', '.cmd', '.msc', '.ps1', '.vbs']);

async function resolveOpen(p) {
  const ext = path.extname(p).toLowerCase();
  if (!ext || DIRECT_EXT.has(ext)) return null;
  let prog = '';
  const uc = await regQuery(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${ext}\\UserChoice`);
  let m = /\bProgId\s+REG_SZ\s+([^\r\n]+)/.exec(uc);
  if (m) prog = m[1].trim();
  if (!prog) {
    const a = await regQuery(`HKCR\\${ext}`);
    m = /\bREG_SZ\s+([^\r\n]+)/.exec(a);
    if (m) prog = m[1].trim();
  }
  if (!prog) return null;
  const c = await regQuery(`HKCR\\${prog}\\shell\\open\\command`);
  m = /\bREG_(?:SZ|EXPAND_SZ)\s+([^\r\n]+)/.exec(c);
  if (!m) return null;
  const parsed = splitCmd(m[1].trim());
  if (!parsed || !fs.existsSync(parsed.exe)) return null;
  const args = splitArgs(parsed.args).map(a => a.replace(/%1|%L|%l/g, p));
  return { exe: parsed.exe, args };
}

async function openTarget(p, o) {
  o = o || {};
  if (o.aumid) {
    try {
      const ch = spawn('explorer.exe', ['shell:AppsFolder\\' + o.aumid], { detached: true, stdio: 'ignore' });
      ch.unref();
      return;
    } catch {}
  }
  if (!p) return;
  if (o.args && path.extname(p).toLowerCase() === '.exe') {
    try {
      const ch = spawn(p, splitArgs(o.args), { cwd: o.cwd || undefined, detached: true, stdio: 'ignore' });
      ch.unref();
      return;
    } catch {}
  }
  let st = null;
  try { st = fs.statSync(p); } catch { return; }
  if (st.isFile()) {
    try {
      const r = await resolveOpen(p);
      if (r) {
        const ch = spawn(r.exe, r.args, { detached: true, stdio: 'ignore', windowsHide: false });
        ch.unref();
        return;
      }
    } catch {}
  }
  try { await shell.openPath(p); } catch {}
}

/* ---------------- context menu ---------------- */

function showMenu(payload) {
  const { kind, id, parentId } = payload || {};
  const items = [];
  if (kind === 'item') {
    const hit = id ? findItem(id) : null;
    if (hit) {
      const it = hit.item;
      items.push({ label: T('open'), click: () => { if (it.aumid) openTarget(null, it); else if (it.path) openTarget(it.path, it); } });
      items.push({ label: T('rename'), click: () => send('ask-rename', { id: it.id }) });
      if (hit.parent) items.push({ label: T('eject'), click: () => removeItem(it.id) });
      else items.push({ label: T('remove'), click: () => removeItem(it.id) });
      if (it.type === 'folder' && hit.parent === null && cfg.items.length > 1) {
        items.push({ type: 'separator' });
        items.push({ label: T('unpack'), click: () => { unpackFolder(it.id); } });
      }
    }
  } else {
    items.push({ label: T('addStart'), click: () => send('open-apps') });
    items.push({ label: T('addFile'), click: () => pickAndAdd('files') });
    items.push({ label: T('addDir'), click: () => pickAndAdd('dirs') });
    items.push({ type: 'separator' });
    items.push({ label: T('sideRight'), type: 'radio', checked: normSide(cfg.side) === 'right', click: () => setSide('right') });
    items.push({ label: T('sideLeft'), type: 'radio', checked: normSide(cfg.side) === 'left', click: () => setSide('left') });
    items.push({ label: T('sideTop'), type: 'radio', checked: normSide(cfg.side) === 'top', click: () => setSide('top') });
    items.push({ label: T('sideBottom'), type: 'radio', checked: normSide(cfg.side) === 'bottom', click: () => setSide('bottom') });
    items.push({ type: 'separator' });
    items.push({ label: T('moveFree'), click: () => enterMove() });
    items.push({ type: 'separator' });
    items.push({ label: T('langItem'), click: () => setLang(lang() === 'ar' ? 'en' : 'ar') });
    items.push({ type: 'separator' });
    items.push({ label: T('autostart'), type: 'checkbox', checked: cfg.autostart !== false, click: (mi) => { cfg.autostart = mi.checked; saveConfig(); setAutostart(cfg.autostart); } });
    items.push({ type: 'separator' });
    items.push({ label: T('quit'), click: () => app.quit() });
  }
  if (!items.length) return;
  Menu.buildFromTemplate(items).popup({ window: win });
}

function send(ch, data) {
  if (win && !win.isDestroyed()) win.webContents.send(ch, data);
}

function unpackFolder(folderId) {
  const f = cfg.items.find(x => x.id === folderId && x.type === 'folder');
  if (!f) return;
  const idx = cfg.items.indexOf(f);
  const kids = (f.children || []).map(c => ({ ...c }));
  cfg.items.splice(idx, 1, ...kids);
  broadcastConfig();
}

async function pickAndAdd(mode) {
  const props = mode === 'dirs' ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'];
  try {
    const r = await dialog.showOpenDialog({ properties: props, title: mode === 'dirs' ? T('pickDir') : T('pickFile') });
    if (!r.canceled && r.filePaths.length) await addPaths(r.filePaths);
  } catch {}
}

function relayout() {
  if (!win || win.isDestroyed()) return;
  const g = geometry();
  win.setBounds({ x: g.x, y: g.y, width: g.w, height: g.h });
  pushState();
}

function setSide(side) {
  cfg.side = normSide(side);
  saveConfig();
  relayout();
}

function setLang(l) {
  cfg.lang = normLang(l) || 'ar';
  saveConfig();
  pushState();
  broadcastConfig();
}

/* ---------------- التحريك الحر ---------------- */

function enterMove() {
  moveMode = true;
  openNow();
  pushState();
}

function exitMove(save) {
  if (!moveMode) return;
  moveMode = false;
  if (moveTick) { clearInterval(moveTick); moveTick = null; }
  movePt = null;
  if (save) saveConfig();
  pushState();
}

// أقرب طرف لنقطة المؤشر، ونسبة الموضع على طوله
function snapToEdge(p) {
  const wa = workArea();
  const dist = {
    right: wa.x + wa.width - p.x,
    left: p.x - wa.x,
    top: p.y - wa.y,
    bottom: wa.y + wa.height - p.y,
  };
  let side = SIDES[0];
  for (const s of SIDES) if (dist[s] < dist[side]) side = s;
  const pct = isVerticalSide(side)
    ? (p.y - wa.y) / wa.height
    : (p.x - wa.x) / wa.width;
  return { side, pct: Math.min(1, Math.max(0, pct)) };
}

function applyMovePt() {
  if (!movePt) return;
  const p = movePt;
  movePt = null;
  const s = snapToEdge(p);
  if (s.side === cfg.side && Math.abs(s.pct - tonguePct()) < 0.0005) return;
  cfg.side = s.side;
  cfg.tonguePct = s.pct;
  relayout();
}

/* ---------------- ipc ---------------- */

ipcMain.handle('cfg:get', () => ({ cfg, iconBase: ICONS, state: stateObj() }));
ipcMain.handle('state:get', () => stateObj());
ipcMain.handle('cfg:save', (e, c) => { if (c && typeof c === 'object') { const tp = Number(c.tonguePct); cfg = { side: normSide(c.side), tonguePct: isFinite(tp) ? Math.min(1, Math.max(0, tp)) : tonguePct(), autostart: c.autostart !== false, manualOrder: c.manualOrder === true, items: Array.isArray(c.items) ? c.items : cfg.items }; broadcastConfig(); relayout(); } return cfg; });
ipcMain.handle('paths:pick', async (e, kind) => { await pickAndAdd(kind === 'dirs' ? 'dirs' : 'files'); return cfg; });
ipcMain.handle('paths:add', async (e, paths) => { const r = await addPaths(paths); return { ...r, cfg }; });
ipcMain.handle('item:remove', (e, p) => { removeItem(p.id); return cfg; });
ipcMain.handle('item:rename', (e, p) => { renameItem(p.id, p.name); return cfg; });
ipcMain.handle('item:open', async (e, p) => {
  const hit = findItem(p.id);
  if (hit && hit.item.aumid) { try { await openTarget(null, hit.item); } catch {} }
  else {
    const target = hit ? hit.item.path : p.path;
    if (target) { try { await openTarget(target, hit ? hit.item : null); } catch {} }
  }
  setTimeout(closeNow, 120);
  return true;
});
ipcMain.handle('item:reorder', (e, p) => { reorder(p.id, p.beforeId); return cfg; });
ipcMain.handle('folder:make', (e, p) => { const fid = makeFolder(p.ids || []); if (fid) send('open-folder', { id: fid, rename: true }); return { folderId: fid, cfg }; });
ipcMain.handle('folder:move', (e, p) => { moveIntoFolder(p.id, p.folderId); return cfg; });
ipcMain.handle('item:moveOut', (e, p) => { moveOut(p.id); return cfg; });
ipcMain.handle('folder:merge', (e, p) => { moveOut(p.id); const hit = findItem(p.id); const current = hit ? hit.item.id : p.id; makeFolder([current, p.targetId]); return cfg; });
ipcMain.handle('folder:unpack', (e, p) => { unpackFolder(p.id); return cfg; });
ipcMain.handle('side:set', (e, side) => { setSide(side); return cfg; });
ipcMain.handle('lang:set', (e, l) => { setLang(l); return cfg; });
ipcMain.handle('autostart:set', (e, on) => { cfg.autostart = !!on; saveConfig(); setAutostart(cfg.autostart); return cfg; });
ipcMain.handle('panel:state', (e, p) => { panelRect = p && p.open && p.rect ? p.rect : null; return true; });
ipcMain.handle('menu:show', (e, p) => { showMenu(p); return true; });
ipcMain.on('drag:state', (e, v) => {
  dragActive = !!v;
  dragPingAt = Date.now();
  if (dragActive) clearCloseTimer();
});
ipcMain.on('tongue:at', (e, pt) => {
  if (!moveMode || !pt) return;
  movePt = { x: Number(pt.x) || 0, y: Number(pt.y) || 0 };
  if (!moveTick) moveTick = setInterval(applyMovePt, 16);
});
ipcMain.on('tongue:end', (e, save) => exitMove(save !== false));
ipcMain.on('move:enter', () => enterMove());
ipcMain.on('dbglog', (e, o) => {
  try { fs.appendFileSync(path.join(DATA, 'drop.log'), new Date().toISOString() + ' ' + JSON.stringify(o) + '\n'); } catch {}
});

ipcMain.handle('dbg', () => ({ cursor: screen.getCursorScreenPoint(), geo: geometry(), open: isOpen, fs: isFullscreen, panelRect, drag: dragHeld(), move: moveMode, side: normSide(cfg.side), tonguePct: tonguePct(), lang: lang(), bounds: win && !win.isDestroyed() ? win.getBounds() : null }));
ipcMain.handle('app:quit', () => { app.quit(); return true; });
ipcMain.handle('icon:get', async (e, itemId) => {
  const hit = findItem(itemId);
  if (!hit) return null;
  if (hit.item.aumid) return await iconForUwp(hit.item.aumid);
  if (!hit.item.path) return null;
  return await iconFor(hit.item.path);
});

/* ---------------- قائمة ابدأ (تطبيقات المتجر) ---------------- */

// مغلّف UWP: PackageFamily_PublisherId!AppId
const AUMID_RE = /^[A-Za-z0-9._-]+_[a-z0-9]+![A-Za-z0-9._-]+$/;

// أي معرّف تطبيق صالح في shell:AppsFolder (UWP · حزم حديثة · اختصارات وين32)
function isAppId(id) {
  const s = String(id || '').trim();
  if (!s || s.length > 300) return false;
  if (/^https?:\/\//i.test(s)) return false;
  if (/\.(chm|html?|url|pdf|txt|rtf|lnk|docx?|xlsx?|pptx?)$/i.test(s)) return false;
  if (/\.(msc|cpl|scr)$/i.test(s)) return false;
  if (/^Microsoft\.AutoGenerated\./i.test(s)) return false;
  if (/unins\d*\.exe$/i.test(s)) return false;
  return true;
}

function listStartApps() {
  return new Promise(res => {
    try {
      execFile('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'],
        { windowsHide: true, maxBuffer: 16 << 20 }, (err, out) => {
          if (err) return res([]);
          try {
            let j = JSON.parse(String(out || '').trim() || '[]');
            if (!Array.isArray(j)) j = [j];
            const seen = new Set();
            const apps = [];
            for (const a of j) {
              const id = String((a && a.AppID) || '');
              const name = String((a && a.Name) || '').trim();
              if (!name || !isAppId(id) || seen.has(id)) continue;
              seen.add(id);
              apps.push({ name, aumid: id });
            }
            apps.sort((x, y) => x.name.localeCompare(y.name, 'ar'));
            res(apps);
          } catch { res([]); }
        });
    } catch { res([]); }
  });
}

ipcMain.handle('start:apps', async () => await listStartApps());
ipcMain.handle('start:icon', async (e, aumid) => {
  const f = await iconForUwp(String(aumid || ''));
  return f ? path.basename(f) : null;
});
ipcMain.handle('start:add', async (e, p) => {
  const aumid = String((p && p.aumid) || '');
  const name = String((p && p.name) || '').trim();
  if (!isAppId(aumid) || !name) return cfg;
  if (!allItemsFlat().some(it => it.aumid === aumid)) {
    cfg.items.push({ id: newId(), type: 'app', name, aumid, icon: iconName(uwpKey(aumid)) });
    if (!cfg.manualOrder) sortItemsAlpha();
    saveConfig();
    iconForUwp(aumid).catch(() => {});
    broadcastConfig();
  }
  return cfg;
});

/* ---------------- lifecycle ---------------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { win.showInactive(); applyIgnore(!isOpen); } });
  app.whenReady().then(() => {
    normalizeIcons();
    migrateLinks().catch(() => {});
    createWindow();
    startWatcher();
    startShots();
    setInterval(poll, POLL_MS);
    if (cfg.autostart !== false && process.env.GD_NO_AUTOSTART !== '1') setAutostart(true);
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    if (fgProc) { try { fgProc.kill(); } catch {} }
  });
}

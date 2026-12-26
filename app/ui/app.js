'use strict';

/* ---------------- أدوات ---------------- */

const AR = '٠١٢٣٤٥٦٧٨٩';
let lang = 'ar';
const STR = {
  ar: {
    apps: 'تطبيقات قائمة ابدأ', searchPh: 'ابحث بالعربي أو الإنجليزي…', loading: 'جارٍ التحميل…', noRes: 'لا نتائج',
    added: 'مضاف', add: 'إضافة', folderHint: 'اسحب أيقونة إلى الخارج لإخراجها من المجلد، أو إلى أيقونة أخرى لدمجها',
    itemName: 'اسم العنصر', cancel: 'إلغاء', save: 'حفظ', dropHere: 'أفلت هنا', trash: 'إزالة',
    moveHint: 'اسحب المقبض إلى أي طرف وأي موضع — ثم أفلته', dockLabel: 'قائمة الوصول السريع', docTitle: 'الدرج الزجاجي',
  },
  en: {
    apps: 'Start menu apps', searchPh: 'Search by Arabic or English name…', loading: 'Loading…', noRes: 'No results',
    added: 'Added', add: 'Add', folderHint: 'Drag an icon out to remove it from the folder, or onto another icon to group them',
    itemName: 'Item name', cancel: 'Cancel', save: 'Save', dropHere: 'Drop here', trash: 'Remove',
    moveHint: 'Drag the handle to any edge and any spot — then release', dockLabel: 'Quick access dock', docTitle: 'Glass Dock',
  },
};
const t = k => (STR[lang] || STR.ar)[k];
const ar = n => { const s = String(n); return lang === 'ar' ? s.replace(/\d/g, d => AR[+d]) : s; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const $ = s => document.querySelector(s);
const dockEl = $('#dock');
const listEl = $('#list');
const panelEl = $('#panel');
const tipEl = $('#tip');
const trashEl = $('#trash');
const peekEl = $('#peek');
const emptyEl = $('#empty');

let cfg = { side: 'right', autostart: true, items: [] };
let iconBase = '';
let view = { open: false, fullscreen: false, side: 'right', dark: true };
let panel = null;          // { kind: 'folder' | 'rename', id, draft? }
let drag = null;           // { id, parentId }
let dragDropped = false;
let lastDragPoint = null;
let shot = null;

/* ---------------- تهيئة ---------------- */

boot();

async function boot() {
  const init = await window.api.getCfg();
  cfg = init.cfg;
  iconBase = init.iconBase;
  view = Object.assign(view, init.state);
  bindGlobal();
  applyView();
  render();
  renderPanel();

  window.api.on('shot', s => {
    shot = s;
    const r = document.documentElement.style;
    r.setProperty('--shot', 'url("' + s.url + '")');
    r.setProperty('--sw', s.w + 'px');
    r.setProperty('--sh', s.h + 'px');
    syncGlass();
  });
  window.api.on('state', s => { view = Object.assign(view, s); applyView(); });
  window.api.on('cfg', c => { cfg = c; render(); if (panel && panel.kind !== 'apps') renderPanel(); });
  window.api.on('ask-rename', p => openRename(p.id));
  window.api.on('open-folder', p => { openFolder(p.id); if (p.rename) openRename(p.id); });
  window.api.on('open-apps', () => openApps());
  window.api.on('icon-ok', () => {
    if (!document.querySelector('.ph')) return;
    if (panel && panel.kind === 'rename') return;
    render();
    if (panel) renderPanel();
  });
}

function applyView() {
  const SIDES = ['right', 'left', 'top', 'bottom'];
  const lg = view.lang === 'en' ? 'en' : (view.lang === 'ar' ? 'ar' : lang);
  if (lg !== lang) applyLang(lg);
  document.body.dataset.side = SIDES.includes(view.side) ? view.side : 'right';
  document.body.dataset.theme = view.dark ? 'dark' : 'light';
  document.body.style.setProperty('--tpos', ((view.tonguePct == null ? 0.45 : view.tonguePct) * 100).toFixed(2) + '%');
  document.body.classList.toggle('open', !!view.open);
  document.body.classList.toggle('full', !!view.fullscreen);
  document.body.classList.toggle('move', !!view.move);
  if (!view.open) closePanel(true);
  syncGlass();
}

function applyLang(l) {
  lang = l === 'en' ? 'en' : 'ar';
  const d = document.documentElement;
  d.lang = lang;
  d.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('docTitle');
  dockEl.setAttribute('aria-label', t('dockLabel'));
  const em = emptyEl.querySelector('span'); if (em) em.textContent = t('dropHere');
  const ts = trashEl.querySelector('span'); if (ts) ts.textContent = t('trash');
  const mh = $('#movehint'); if (mh) mh.textContent = t('moveHint');
  render();
  if (panel) { if (panel.kind === 'apps') renderApps(); else renderPanel(); }
}

/* مواضع طبقات الزجاج: كل طبقة تعرض الجزء المقابل من لقطة الشاشة */
function syncGlass() {
  const gd = document.querySelector('.g-dock');
  if (gd) {
    gd.style.setProperty('--sx', gd.offsetLeft + 'px');
    gd.style.setProperty('--sy', gd.offsetTop + 'px');
  }
  const gp = document.querySelector('.g-panel');
  if (gp && panel && panelEl.offsetWidth) {
    const side = document.body.dataset.side;
    const w = panelEl.offsetWidth;
    const h = panelEl.offsetHeight;
    let left, top;
    if (side === 'right' || side === 'left') {
      left = side === 'right' ? innerWidth - 72 - 18 - w : 72 + 18;
      top = Math.round(innerHeight * 0.48 - h / 2);
    } else {
      left = Math.round(innerWidth / 2 - w / 2);
      top = side === 'bottom' ? innerHeight - 72 - 18 - h : 72 + 18;
    }
    gp.style.left = left + 'px';
    gp.style.right = 'auto';
    gp.style.top = top + 'px';
    gp.style.width = w + 'px';
    gp.style.height = h + 'px';
    gp.style.setProperty('--sx', left + 'px');
    gp.style.setProperty('--sy', top + 'px');
  }
}

/* ---------------- الأيقونات ---------------- */

function iconUrl(name) {
  return 'file:///' + encodeURI((iconBase + '/' + name).replace(/\\/g, '/')).replace(/#/g, '%23');
}

function phNode(it, mini) {
  const d = document.createElement('div');
  d.className = mini ? 'ph ph-mini' : 'ph';
  const ch = (it.name || '؟').trim().charAt(0);
  d.textContent = ch || (lang === 'ar' ? '؟' : '?');
  return d;
}

function iconNode(it, mini) {
  if (it.icon) {
    const img = document.createElement('img');
    img.className = mini ? 'mini' : 'icon';
    img.src = iconUrl(it.icon);
    img.alt = '';
    img.draggable = false;
    img.addEventListener('error', () => { img.replaceWith(phNode(it, mini)); });
    return img;
  }
  return phNode(it, mini);
}

function folderTile(f) {
  const kids = (f.children || []).slice(0, 4);
  const tile = document.createElement('div');
  tile.className = 'tile-folder mini-' + Math.max(1, Math.min(4, kids.length));
  for (const k of kids) tile.appendChild(iconNode(k, true));
  return tile;
}

/* ---------------- الدرج ---------------- */

function render() {
  listEl.innerHTML = '';
  for (const it of cfg.items) listEl.appendChild(itemEl(it, null));
  emptyEl.style.display = cfg.items.length ? 'none' : 'grid';
}

function itemEl(it, parentId) {
  const el = document.createElement('div');
  el.className = 'item';
  el.dataset.id = it.id;
  el.dataset.kind = it.type;
  el.draggable = true;

  if (it.type === 'folder') el.appendChild(folderTile(it));
  else el.appendChild(iconNode(it, false));

  el.addEventListener('mouseenter', () => showTip(el, it.name));
  el.addEventListener('mouseleave', hideTip);

  el.addEventListener('click', e => {
    e.stopPropagation();
    hideTip();
    if (it.type === 'folder') openFolder(it.id);
    else window.api.open(it.id);
  });

  el.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
    hideTip();
    window.api.contextMenu({ kind: 'item', id: it.id, parentId: parentId || null });
  });

  el.addEventListener('dragstart', e => {
    drag = { id: it.id, parentId: parentId || null };
    dragDropped = false;
    lastDragPoint = null;
    beginDragHold();
    el.classList.add('dragging');
    document.body.classList.add('drag');
    hideTip();
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', it.id);
      const r = el.getBoundingClientRect();
      e.dataTransfer.setDragImage(el, r.width / 2, r.height / 2);
    } catch {}
  });

  el.addEventListener('dragend', () => {
    endDragHold();
    el.classList.remove('dragging');
    document.body.classList.remove('drag');
    document.querySelectorAll('.item.drop').forEach(n => n.classList.remove('drop'));
    dockEl.classList.remove('ext');
    if (drag && !dragDropped) {
      // أُفلت فوق مربع الحذف (ولو بلا حدث drop) أو خارج النافذة: إزالة مثل أندرويد
      if (overTrash(lastDragPoint) || (lastDragPoint && outsideWindow(lastDragPoint))) window.api.remove(drag.id);
    }
    drag = null;
  });

  // استقبال الإفلات فوق عنصر
  el.addEventListener('dragover', e => {
    if (!drag || drag.id === it.id) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('drop');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', e => {
    if (!drag || drag.id === it.id) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('drop');
    dragDropped = true;
    endDragHold();
    const src = drag;
    if (it.type === 'folder') {
      if (parentId) window.api.moveIntoFolder(src.id, it.id);   // من لوحة مجلد إلى مجلد آخر
      else window.api.moveIntoFolder(src.id, it.id);
    } else if (src.parentId) {
      // سحب عنصر من لوحة المجلد إلى أيقونة في الدرج: إخراجه ثم دمجه مع الهدف في مجلد جديد
      window.api.mergeFromFolder(src.id, it.id);
    } else {
      window.api.makeFolder([src.id, it.id]);                  // مجلد جديد كأندرويد
    }
  });

  return el;
}

/* إبقاء الدرج مفتوحاً ما دام السحب جارياً (حتى لو طال وبَعُد المؤشر) */
let dragHoldTimer = null;
function beginDragHold() {
  window.api.dragState(true);
  if (dragHoldTimer) clearInterval(dragHoldTimer);
  dragHoldTimer = setInterval(() => window.api.dragState(true), 1000);
}
function endDragHold() {
  if (dragHoldTimer) { clearInterval(dragHoldTimer); dragHoldTimer = null; }
  window.api.dragState(false);
}

/* هل النقطة فوق مربع الحذف (بهامش سماح) */
function overTrash(pt) {
  if (!pt) return false;
  const r = trashEl.getBoundingClientRect();
  const m = 22;
  return pt.x >= r.left - m && pt.x <= r.right + m && pt.y >= r.top - m && pt.y <= r.bottom + m;
}

/* سحب خارج النافذة */
function outsideWindow(pt) {
  return pt.x < 0 || pt.y < 0 || pt.x > window.innerWidth || pt.y > window.innerHeight;
}

/* ---------------- التلميح ---------------- */

let tipRaf = 0;
function showTip(el, name) {
  const r = el.getBoundingClientRect();
  tipEl.textContent = name;
  tipEl.classList.add('show');
  cancelAnimationFrame(tipRaf);
  tipRaf = requestAnimationFrame(() => {
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    const side = document.body.dataset.side;
    let x, y;
    if (side === 'right') {
      x = r.left - w - 12;
      y = r.top + r.height / 2 - h / 2;
    } else if (side === 'left') {
      x = r.right + 12;
      y = r.top + r.height / 2 - h / 2;
    } else if (side === 'bottom') {
      x = r.left + r.width / 2 - w / 2;
      y = r.top - h - 12;
    } else {
      x = r.left + r.width / 2 - w / 2;
      y = r.bottom + 12;
    }
    x = Math.max(6, Math.min(window.innerWidth - w - 6, x));
    y = Math.max(6, Math.min(window.innerHeight - h - 6, y));
    tipEl.style.left = x + 'px';
    tipEl.style.top = y + 'px';
  });
}
function hideTip() {
  tipEl.classList.remove('show');
}

/* ---------------- اللوحة ---------------- */

function openFolder(id) {
  const f = cfg.items.find(x => x.id === id && x.type === 'folder');
  if (!f) return;
  panel = { kind: 'folder', id };
  document.body.classList.add('panel');
  renderPanel();
}

function openRename(id) {
  const hit = findAny(id);
  if (!hit) return;
  panel = { kind: 'rename', id };
  document.body.classList.add('panel');
  renderPanel();
  const input = panelEl.querySelector('input');
  if (input) { input.focus(); input.select(); }
}

function closePanel(silent) {
  panel = null;
  document.body.classList.remove('panel');
  if (!silent) window.api.panelState({ open: false });
}

/* ---------------- تطبيقات قائمة ابدأ ---------------- */

let appList = [];
let appIcons = {};
let appQuery = '';
let appIconQ = [];
let appIconBusy = 0;

const AR_ALIAS = {
  'calculator': ['الحاسبة', 'حاسبة'],
  'calendar': ['التقويم', 'تقويم'],
  'camera': ['الكاميرا', 'كاميرا'],
  'chatgpt': ['شات', 'جبت', 'شات جي بي تي'],
  'claude': ['كلود'],
  'click to do': ['انقر', 'النقر للتنفيذ'],
  'clock': ['الساعة', 'ساعة', 'المنبه'],
  'concepts': ['كونسبت'],
  'copilot': ['كوبايلوت', 'مساعد'],
  'dev home': ['المطور'],
  'epson print and scan': ['ابسون', 'طابعة'],
  'family': ['العائلة', 'عائلة'],
  'feedback hub': ['الملاحظات', 'رأي'],
  'files': ['الملفات', 'ملفات'],
  'free timer': ['مؤقت'],
  'game bar': ['شريط الألعاب', 'الألعاب'],
  'get help': ['مساعدة'],
  'get started': ['البدء'],
  'journal': ['المفكرة', 'يوميات'],
  'media player': ['مشغل الوسائط', 'وسائط'],
  'microsoft clipchamp': ['مونتاج', 'كليب'],
  'microsoft defender': ['الحماية', 'الأمان', 'دفندر'],
  'microsoft news': ['الأخبار', 'أخبار'],
  'microsoft store': ['المتجر', 'متجر'],
  'microsoft teams': ['تيمز', 'فرق'],
  'microsoft to do': ['المهام', 'مهام'],
  'microsoft whiteboard': ['السبورة', 'سبورة'],
  'mobile plans': ['الجوال', 'الهاتف'],
  'nanazip': ['ضغط'],
  'notepad': ['المفكرة', 'مفكرة'],
  'outlook': ['البريد', 'بريد', 'أوتلوك'],
  'paint': ['الرسام', 'رسم'],
  'people': ['الأشخاص', 'أشخاص', 'جهات الاتصال'],
  'phone link': ['ربط الهاتف', 'الجوال'],
  'photos': ['الصور', 'صور'],
  'power automate': ['الأتمتة'],
  'quick assist': ['مساعدة سريعة'],
  'quicklook': ['معاينة'],
  'recall': ['استرجاع'],
  'settings': ['الإعدادات', 'إعدادات'],
  'snipping tool': ['القصاص', 'لقطة الشاشة', 'تصوير'],
  'solitaire & casual games': ['سوليتير', 'ألعاب'],
  'sound recorder': ['مسجل الصوت', 'تسجيل'],
  'sticky notes': ['الملاحظات', 'ملاحظات'],
  'surface': ['سيرفس'],
  'terminal': ['الطرفية', 'طرفية'],
  'weather': ['الطقس', 'طقس'],
  'whatsapp': ['واتساب', 'واتس'],
  'windows back up': ['النسخ الاحتياطي', 'نسخ'],
  'windows security': ['الحماية', 'الأمان'],
  'wireless display': ['العرض اللاسلكي'],
  'xbox': ['اكس بوكس', 'إكس بوكس', 'ألعاب'],
  'hermes': ['هيرميس', 'هرمس'],
  'discord': ['ديسكورد', 'دسكورد'],
  'obsidian': ['أوبسيديان', 'اوبسيديان'],
  'google chrome': ['كروم', 'جوجل كروم', 'المتصفح'],
  'microsoft edge': ['إيدج', 'ايدج', 'المتصفح'],
  'word': ['وورد', 'الوورد'],
  'excel': ['اكسل', 'إكسل', 'اكسيل'],
  'powerpoint': ['بوربوينت', 'العروض'],
  'onenote': ['ون نوت'],
  'onedrive': ['ون درايف'],
  'outlook (classic)': ['أوتلوك', 'اوتلوك'],
  'tailscale': ['تيل سكيل'],
  'wsl': ['لينكس', 'وو اس ال'],
  'wsl settings': ['إعدادات لينكس'],
  '7-zip file manager': ['ضغط', 'فك الضغط', 'زيب'],
  'git gui': ['جت'],
  'node.js': ['نود'],
  'paint.net': ['بينت', 'الرسام'],
  'file explorer': ['المستكشف', 'الملفات'],
  'control panel': ['لوحة التحكم'],
  'windows powershell': ['باور شل', 'الطرفية'],
  'windows powershell ise 5.1': ['باور شل'],
  'command prompt': ['موجه الأوامر', 'الاوامر'],
  'visual studio installer': ['فيجوال ستوديو'],
  'docker desktop': ['دوكر'],
  'tabbit': ['تاببت', 'تبت'],
  'nami': ['نامي'],
  'send anywhere': ['إرسال', 'ارسال'],
  'smart school': ['المدرسة الذكية'],
  'camtasia 2025': ['كامتاسيا', 'مونتاج'],
  'camtasia recorder 2025': ['كامتاسيا', 'تصوير'],
  'sticky notes (new)': ['الملاحظات'],
  'registry editor': ['محرر التسجيل'],
  'remote desktop connection': ['سطح المكتب البعيد'],
  'windows tools': ['أدوات ويندوز'],
  'windows media player legacy': ['مشغل الوسائط'],
  'magnifier': ['المكبر'],
  'narrator': ['الراوي'],
  'on-screen keyboard': ['لوحة المفاتيح'],
  'live captions': ['الترجمة الفورية'],
  'character map': ['جدول الرموز'],
  'disk clean-up': ['تنظيف القرص'],
  'defragment and optimise drives': ['إلغاء التجزئة'],
  'asc timetables': ['الجدول المدرسي'],
  'epson scan 2': ['ابسون', 'المسح الضوئي'],
  'epson scansmart': ['ابسون', 'المسح الضوئي'],
  'craft anything': ['كرافت'],
};

function normAr(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}
function hayOf(a) {
  if (!a._hay) {
    const al = AR_ALIAS[String(a.name || '').toLowerCase()] || [];
    a._hay = normAr(a.name + ' ' + al.join(' '));
  }
  return a._hay;
}

function openApps() {
  panel = { kind: 'apps' };
  document.body.classList.add('panel');
  renderPanel();
  if (!appList.length) {
    window.api.startApps().then(list => {
      appList = Array.isArray(list) ? list : [];
      if (panel && panel.kind === 'apps') renderPanel();
    });
  }
}

function dockedAumids() {
  const s = new Set();
  for (const it of cfg.items) {
    if (it.aumid) s.add(it.aumid);
    if (it.type === 'folder') for (const c of it.children || []) if (c.aumid) s.add(c.aumid);
  }
  return s;
}

function pumpAppIcons() {
  while (appIconBusy < 2 && appIconQ.length) {
    const id = appIconQ.shift();
    appIconBusy++;
    window.api.startIcon(id).then(f => {
      appIcons[id] = f || null;
      appIconBusy--;
      if (f) {
        const url = iconUrl(f);
        panelEl.querySelectorAll('.s-row').forEach(r => { if (r.dataset.a === id) { const im = r.querySelector('img.s-ic'); if (im) im.src = url; } });
      }
      pumpAppIcons();
    }).catch(() => { appIconBusy--; pumpAppIcons(); });
  }
}

function wantAppIcon(id) {
  if (id in appIcons) return;
  appIcons[id] = null;
  appIconQ.push(id);
  pumpAppIcons();
}

function renderApps() {
  panelEl.innerHTML = `
    <div class="p-head">
      <span class="p-title">${esc(t('apps'))}</span>
      <span class="p-count">${ar(appList.length)}</span>
    </div>
    <div class="s-search"><input type="text" placeholder="${esc(t('searchPh'))}" spellcheck="false"></div>
    <div class="s-list"></div>`;
  const input = panelEl.querySelector('input');
  const listBox = panelEl.querySelector('.s-list');
  const io = new IntersectionObserver(es => {
    for (const en of es) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      wantAppIcon(en.target.dataset.a);
    }
  }, { root: listBox, rootMargin: '80px' });

  const draw = () => {
    io.disconnect();
    listBox.innerHTML = '';
    if (!appList.length) {
      const em = document.createElement('div');
      em.className = 's-empty';
      em.textContent = t('loading');
      listBox.appendChild(em);
      return;
    }
    const q = normAr(appQuery.trim());
    const docked = dockedAumids();
    const rows = appList.filter(a => !q || hayOf(a).includes(q)).slice(0, 150);
    if (!rows.length) {
      const em = document.createElement('div');
      em.className = 's-empty';
      em.textContent = t('noRes');
      listBox.appendChild(em);
      return;
    }
    for (const a of rows) {
      const row = document.createElement('div');
      row.className = 's-row' + (docked.has(a.aumid) ? ' on' : '');
      row.dataset.a = a.aumid;
      const img = document.createElement('img');
      img.className = 's-ic';
      img.alt = '';
      if (appIcons[a.aumid]) img.src = iconUrl(appIcons[a.aumid]);
      const nm = document.createElement('span');
      nm.className = 's-name';
      nm.textContent = a.name;
      const tag = document.createElement('span');
      tag.className = 's-tag';
      tag.textContent = docked.has(a.aumid) ? t('added') : t('add');
      row.append(img, nm, tag);
      img.draggable = false;
      const addIt = () => {
        if (docked.has(a.aumid)) return;
        window.api.addStartApp({ name: a.name, aumid: a.aumid }).then(() => {
          docked.add(a.aumid);
          row.classList.add('on');
          tag.textContent = t('added');
        });
      };
      row.draggable = true;
      row.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('application/x-dock-app', JSON.stringify({ name: a.name, aumid: a.aumid }));
        e.dataTransfer.setData('text/plain', a.name);
        drag = null;
      });
      row.addEventListener('click', addIt);
      listBox.appendChild(row);
      io.observe(row);
    }
  };

  input.value = appQuery;
  input.addEventListener('input', () => { appQuery = input.value; draw(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closePanel(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = listBox.querySelector('.s-row');
      if (first) first.click();
    }
  });
  draw();
  syncGlass();
  reportPanelRect();
  setTimeout(() => { try { input.focus(); } catch {} }, 40);
}

function findAny(id) {
  for (const it of cfg.items) {
    if (it.id === id) return { item: it, parent: null };
    if (it.type === 'folder' && Array.isArray(it.children)) {
      const c = it.children.find(x => x.id === id);
      if (c) return { item: c, parent: it };
    }
  }
  return null;
}

function renderPanel() {
  if (!panel) {
    panelEl.innerHTML = '';
    return;
  }
  if (panel.kind === 'folder') {
    const f = cfg.items.find(x => x.id === panel.id);
    if (!f) { closePanel(); return; }
    const kids = f.children || [];
    panelEl.innerHTML = `
      <div class="p-head">
        <span class="p-title">${esc(f.name)}</span>
        <span class="p-count">${ar(kids.length)}</span>
      </div>
      <div class="p-grid"></div>
      <div class="p-hint">${esc(t('folderHint'))}</div>`;
    const grid = panelEl.querySelector('.p-grid');
    for (const c of kids) grid.appendChild(itemEl(c, f.id));
    panelEl.querySelector('.p-title').addEventListener('contextmenu', e => {
      e.preventDefault();
      window.api.contextMenu({ kind: 'item', id: f.id, parentId: null });
    });
  } else if (panel.kind === 'apps') {
    renderApps();
    return;
  } else if (panel.kind === 'rename') {
    const hit = findAny(panel.id);
    if (!hit) { closePanel(); return; }
    panelEl.innerHTML = `
      <div class="p-rename">
        <label>${esc(t('itemName'))}</label>
        <input type="text" maxlength="40" value="${esc(hit.item.name)}" spellcheck="false">
        <div class="p-actions">
          <button type="button" data-act="cancel">${esc(t('cancel'))}</button>
          <button type="button" class="primary" data-act="ok">${esc(t('save'))}</button>
        </div>
      </div>`;
    const input = panelEl.querySelector('input');
    const save = () => {
      const v = input.value.trim();
      if (v) window.api.rename(panel.id, v);
      closePanel();
    };
    panelEl.querySelector('[data-act="ok"]').addEventListener('click', save);
    panelEl.querySelector('[data-act="cancel"]').addEventListener('click', () => closePanel());
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); save(); }
      else if (e.key === 'Escape') { e.preventDefault(); closePanel(); }
    });
  }
  syncGlass();
  reportPanelRect();
}

function reportPanelRect() {
  if (!panel) { window.api.panelState({ open: false }); return; }
  // انتظر الإطار التالي حتى يستقر التخطيط والحركة
  requestAnimationFrame(() => {
    if (!panel) { window.api.panelState({ open: false }); return; }
    const r = panelEl.getBoundingClientRect();
    const pad = 6;
    window.api.panelState({ open: true, rect: { x: r.x - pad, y: r.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 } });
  });
}

/* ---------------- السحب والإفلات العام ---------------- */

function bindGlobal() {
  // منع فتح الملف إذا أُفلت خارج الهدف
  window.addEventListener('dragover', e => {
    if (drag) { lastDragPoint = { x: e.clientX, y: e.clientY }; return; }
    const types = e.dataTransfer ? Array.from(e.dataTransfer.types || []) : [];
    if (types.includes('application/x-dock-app')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      document.body.classList.add('ext');
      return;
    }
    if (types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      document.body.classList.add('ext');
    }
  });
  window.addEventListener('dragleave', e => {
    if (!drag && (!e.relatedTarget || e.clientX <= 0)) document.body.classList.remove('ext');
  });
  window.addEventListener('drop', e => {
    if (drag) return;
    if (!e.dataTransfer) return;
    e.preventDefault();
    document.body.classList.remove('ext');
    try {
      const raw = e.dataTransfer.getData('application/x-dock-app');
      if (raw) {
        const a = JSON.parse(raw);
        if (a && a.aumid) {
          window.api.addStartApp({ name: a.name, aumid: a.aumid }).then(() => {
            appQuery = '';
            if (panel && panel.kind === 'apps') renderApps();
          });
          return;
        }
      }
    } catch {}
    const files = Array.from(e.dataTransfer.files || []);
    const paths = files.map(f => window.api.pathForFile(f)).filter(Boolean);
    try {
      window.api.log({
        ev: 'drop',
        types: Array.from(e.dataTransfer.types || []),
        files: files.map(f => ({ name: f.name, type: f.type, size: f.size, path: window.api.pathForFile(f) })),
        uri: (() => { try { return e.dataTransfer.getData('text/uri-list'); } catch { return ''; } })(),
        txt: (() => { try { return e.dataTransfer.getData('text/plain'); } catch { return ''; } })(),
        dl: (() => { try { return e.dataTransfer.getData('DownloadURL'); } catch { return ''; } })(),
      });
    } catch {}
    if (paths.length) window.api.addPaths(paths);
  });

  // إفلات على خلفية الدرج: نهاية القائمة أو إخراج من مجلد
  dockEl.addEventListener('dragover', e => {
    if (drag) { e.preventDefault(); dockEl.classList.add('ext'); }
  });
  dockEl.addEventListener('dragleave', () => dockEl.classList.remove('ext'));
  dockEl.addEventListener('drop', e => {
    if (!drag) return;
    e.preventDefault();
    dragDropped = true;
    endDragHold();
    dockEl.classList.remove('ext');
    const src = drag;
    if (src.parentId) window.api.moveOut(src.id);
    else window.api.reorder(src.id, null);
  });

  // منطقة الإزالة
  trashEl.addEventListener('dragover', e => {
    if (!drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    trashEl.classList.add('over');
  });
  trashEl.addEventListener('dragleave', () => trashEl.classList.remove('over'));
  trashEl.addEventListener('drop', e => {
    if (!drag) return;
    e.preventDefault();
    trashEl.classList.remove('over');
    dragDropped = true;
    endDragHold();
    window.api.remove(drag.id);
  });

  // قائمة السياق على الخلفية
  dockEl.addEventListener('contextmenu', e => {
    if (e.target.closest('.item')) return;
    e.preventDefault();
    window.api.contextMenu({ kind: 'bg' });
  });
  panelEl.addEventListener('contextmenu', e => {
    if (e.target.closest('.item') || e.target.closest('input')) return;
    e.preventDefault();
    window.api.contextMenu({ kind: 'bg' });
  });

  // إغلاق اللوحة عند إبعاد المؤشر منها (المحرك الرئيسي يغلق عند الخروج من الدرج أيضاً)
  document.addEventListener('click', e => {
    if (panel && !e.target.closest('.item') && !e.target.closest('#panel')) closePanel();
  });

  // «تحريك حر»: سحب المقبض نفسه إلى أي طرف وأي موضع
  peekEl.addEventListener('mousedown', e => {
    if (!view.move) return;
    e.preventDefault();
    document.body.classList.add('tgrab');
    window.api.dragState(true);
    window.api.tongueAt({ x: e.screenX, y: e.screenY });
    const onMove = ev => window.api.tongueAt({ x: ev.screenX, y: ev.screenY });
    const onUp = () => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      document.body.classList.remove('tgrab');
      window.api.dragState(false);
      window.api.tongueEnd(true);
    };
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
  });

  // «تحريك حر»: click خارج المقبض = إلغاء
  document.addEventListener('mousedown', e => {
    if (!view.move) return;
    if (e.target.closest && e.target.closest('#peek')) return;
    window.api.tongueEnd(false);
  }, true);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && view.move) {
      e.preventDefault();
      window.api.tongueEnd(false);
    }
  });

  window.addEventListener('resize', () => { reportPanelRect(); syncGlass(); });
}

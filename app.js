{
// ================= 配置 =================
const DEFAULT_API = 'https://script.google.com/macros/s/AKfycbwH4bJr9IMlgYtvdiYIHwr_sN_ZjiJzcuclotTNufzlUJ1G5fvvwDHKqmUxwZ5AY65N/exec';
const MONTH_GOAL = 5;
const STATUSES = [
  ['批发商', '#f59f00'], ['已付费', '#0b6bcb'], ['已寄卖', '#1f9d55'], ['跟进中', '#f08c00'], ['跑过没结果', '#8a94a3'],
  ['未拜访', '#c3cad5'], ['Evans的店', '#cfc8e6'], ['同事的店', '#c2255c'], ['暂缓', '#c92a2a'], ['不做', '#343a40']
];
const COLOR = Object.fromEntries(STATUSES);
const RESULTS = ['寄售成功', '收到补货单', '做了动销', '盘点/收款', '见到老板，再跟进', '老板不在', '拒绝'];
const ST_NOTE = { '已付费': '店家已经付钱进货', '已寄卖': '签了寄售单，货在店里', '跟进中': '谈过，有戏，约了下次', '跑过没结果': '去过，没谈成也没约', '未拜访': '还没去过（灰色小点是地图上扫出来的烟店）', '暂缓': '有原因先放着（比如只从别的批发商进货）', '不做': '明确拒绝或不值得做', 'Evans的店': '离职销售 Evans 跑过的店', '同事的店': '简道云里同事在做的店，别去撞单', '批发商': '批发商 / 分销商' };
const FL = ['SM', 'WI', 'BRI', 'VB', 'CM', 'SAI', 'DFL', 'JPI'];
const COMP = ['Flum/UT', 'Geek Bar', 'Raz', 'Lost Mary', 'Foger', '其他'];
const LIVE = ['已寄卖', '已付费'];
const DEF = { '我的名字': 'Harrison', '入职日期': '2026-12-08', '底薪每月': 3500, '每支单价': 9.7, '每盒支数': 5, '销售提成率': 0.05, '批发提成率': 0.02, '动销每支': 1, '餐补每天': 30, '车补每天': 35, '出差开始': '2026-12-08', '出差结束': '', '不算出差天数': 0, '赊销上限': 3000, '拓店规则': '{"2026-12":{"起":5,"一档":50,"二线":10,"二档":100,"批发":50,"动销覆盖":0.5}}' };
const normName = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(smoke|vape|shop|and|the|llc|store|vapor|cigars?|more)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const stOf = s => s['状态'] === '待确认' ? '跑过没结果' : s['状态'] === '公司老客户' ? 'Evans的店' : (s['状态'] || '未拜访');

const S = { api: '', key: '', stores: [], visits: [], sales: [], promos: [], income: [], bank: [], settings: {}, me: null, hidden: new Set(), q: '', cur: null, adding: false };
try { S.api = localStorage.getItem('pd_api') || DEFAULT_API; S.key = localStorage.getItem('pd_key') || ''; S.hidden = new Set(JSON.parse(localStorage.getItem('pd_hidden') || '[]')); } catch (e) {}

// ================= 小工具 =================
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return dstr(d); };
const dnum = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const ddiff = (a, b) => dnum(b) - dnum(a);
const usd = (n, dp) => '$' + (+n || 0).toLocaleString('en-US', { minimumFractionDigits: dp ?? 0, maximumFractionDigits: dp ?? 0 });
const usd2 = n => usd(n, 2);
const sum = o => Object.values(o || {}).reduce((a, v) => a + (+v || 0), 0);
const pj = s => { try { const o = typeof s === 'object' ? s : JSON.parse(s || 'null'); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
const toast = (m, ms = 2200) => { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', ms); };
const ll = s => { const a = parseFloat(s['纬度']), b = parseFloat(s['经度']); return isFinite(a) && isFinite(b) && a ? [a, b] : null; };
const miles = (a, b) => { if (!a || !b) return null; const R = 3958.8, r = x => x * Math.PI / 180; const dl = r(b[0] - a[0]), dg = r(b[1] - a[1]); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const distTxt = s => { const d = miles(S.me, ll(s)); return d == null ? '' : d < 0.1 ? '就在附近' : d.toFixed(1) + ' 英里'; };
const isDue = s => s['下次日期'] && s['下次日期'].slice(0, 10) <= today() && !['不做', '暂缓'].includes(stOf(s));
const stTag = st => `<span class="st" style="background:${COLOR[st] || '#8a94a3'}${['未拜访', 'Evans的店', '批发商'].includes(st) ? ';color:#0f1b2d' : ''}">${esc(st)}</span>`;
const cfg = k => { const v = S.settings[k]; if (v === undefined || v === '') return DEF[k]; return typeof DEF[k] === 'number' ? (+v || 0) : v; };
const isMe = n => String(n || '').trim().toLowerCase() === String(cfg('我的名字')).trim().toLowerCase();
const mine = () => S.stores.filter(s => !['同事的店', 'Evans的店', '批发商'].includes(stOf(s)));
const mateHit = (name, selfId) => { const n = normName(name); if (!n) return null; return S.stores.find(x => x['ID'] !== selfId && ['同事的店', 'Evans的店'].includes(stOf(x)) && (normName(x['店名']) === n || (n.length > 3 && normName(x['店名']).includes(n)) || (normName(x['店名']).length > 3 && n.includes(normName(x['店名']))))) || null; };
const photoUrl = id => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w400';
const photoLink = id => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';

// ================= 接口 + 离线队列 =================
async function apiGet() {
  const r = await fetch(S.api + '?t=' + encodeURIComponent(S.key));
  const j = await r.json(); if (!j.ok) throw new Error(j.error); return j;
}
async function apiPost(body) {
  let r;
  try { r = await fetch(S.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, body, { t: S.key })) }); }
  catch (e) { e.network = true; throw e; }
  const j = await r.json(); if (!j.ok) throw new Error(j.error); return j;
}
const Q = {
  get() { try { return JSON.parse(localStorage.getItem('pd_queue') || '[]'); } catch (e) { return []; } },
  set(a) { try { localStorage.setItem('pd_queue', JSON.stringify(a)); } catch (e) { toast('手机存储满了，这条可能没存住', 4000); } updBadge(); }
};
function updBadge() { const n = Q.get().length; $('qBadge').style.display = n ? 'block' : 'none'; $('qBadge').textContent = n; $('offline').style.display = navigator.onLine ? 'none' : 'block'; }
async function sendOne(item) {
  const body = JSON.parse(JSON.stringify(item));
  if (body.photo) { const j = await apiPost({ a: 'photo', data: body.photo, name: (body.visit && body.visit['店名']) || 'photo' }); body.visit['照片'] = j.id; delete body.photo; item.visit['照片'] = j.id; delete item.photo; }
  return apiPost(body);
}
// 先试着直接发；没网或断线就进队列，之后自动补发
async function send(item) {
  if (!navigator.onLine) { Q.set(Q.get().concat([item])); return { queued: true }; }
  try { return await sendOne(item); }
  catch (e) { if (e.network) { Q.set(Q.get().concat([item])); return { queued: true }; } throw e; }
}
let flushing = false;
async function flush() {
  if (flushing || !navigator.onLine) return; flushing = true;
  let q = Q.get(), done = 0;
  try {
    while (q.length) {
      try { await sendOne(q[0]); q.shift(); Q.set(q); done++; }
      catch (e) { if (e.network) break; toast('有一条上传失败：' + e.message, 4000); q.shift(); Q.set(q); }
    }
  } finally { flushing = false; }
  if (done) toast('离线记录已上传 ' + done + ' 条');
  return done;
}
// 本地先改，界面马上更新
function applyLocal(item) {
  if (item.a === 'visit') {
    const v = item.visit, s = S.stores.find(x => x['ID'] === v['ID']); if (!s) return;
    if (!S.visits.some(x => x._k && x._k === v._k)) S.visits.push(Object.assign({ '时间': v['时间'] || v['日期'] }, v));
    ['状态', '下次日期', '下次行动', '开店日期', '铺货', '寄卖货值', '铺货明细', '最近盘点', '盘点日期', '已结算金额', '竞品', '竞品备注'].forEach(k => { if (v[k] !== undefined && v[k] !== '') s[k] = v[k]; });
    const t = v['时间'] || v['日期']; if (!s['最近拜访'] || t > s['最近拜访']) s['最近拜访'] = t;
  } else if (item.a === 'save') {
    const s = S.stores.find(x => x['ID'] === item.store['ID']); if (s) Object.assign(s, item.store); else S.stores.push(item.store);
  } else if (item.a === 'income') {
    const r = item.row, i = S.income.findIndex(x => x['ID'] === r['ID']);
    if (r['删除']) { if (i >= 0) S.income.splice(i, 1); } else if (i >= 0) S.income[i] = r; else S.income.push(r);
  } else if (item.a === 'setting') Object.assign(S.settings, item.settings);
}
function cache() { try { localStorage.setItem('pd_cache', JSON.stringify({ stores: S.stores, visits: S.visits, sales: S.sales, promos: S.promos, income: S.income, bank: S.bank, settings: S.settings })); } catch (e) {} }
async function load(quiet) {
  try {
    await flush();
    const j = await apiGet();
    S.stores = j.stores; S.visits = j.visits; S.sales = j.sales || []; S.promos = j.promos || []; S.income = j.income || []; S.bank = j.bank || []; S.settings = j.settings || {};
    Q.get().forEach(applyLocal);
    cache(); renderAll(); if (!quiet) toast('已同步 ' + S.stores.length + ' 家店');
  } catch (e) {
    if (!quiet) toast(navigator.onLine ? '同步失败：' + e.message : '没网，用的是手机里存的数据', 4000);
    if (String(e.message).includes('密钥')) showLogin(e.message);
  }
}
const uid = () => Math.random().toString(36).slice(2, 10);
addEventListener('online', () => { updBadge(); load(true); });
addEventListener('offline', updBadge);

// ================= 寄售对账 =================
function placed(s) {
  let m = pj(s['铺货明细']);
  if (!m && /各1盒/.test(s['铺货'] || '')) { m = {}; FL.forEach(f => m[f] = cfg('每盒支数')); }
  return m || {};
}
function recon(s) {
  const p = placed(s), c = pj(s['最近盘点']), price = cfg('每支单价');
  const tp = sum(p); if (!tp) return null;
  const keys = FL.concat(Object.keys(p).filter(f => !FL.includes(f)));
  const flv = keys.filter(f => (+p[f] || 0) || (c && +c[f])).map(f => ({ f, p: +p[f] || 0, c: c ? (+c[f] || 0) : (+p[f] || 0) }));
  const cur = flv.reduce((a, x) => a + x.c, 0), sold = Math.max(0, tp - cur), settled = +s['已结算金额'] || 0;
  return { tp, cur, sold, soldVal: sold * price, settled, due: Math.max(0, sold * price - settled), shelfVal: cur * price, counted: !!c, date: String(s['盘点日期'] || '').slice(0, 10), flv, out: c ? flv.filter(x => x.p > 0 && x.c === 0).map(x => x.f) : [] };
}
function restockAlerts() {
  return S.stores.filter(s => LIVE.includes(stOf(s))).map(s => {
    const r = recon(s); if (!r) return null; const why = [];
    if (r.counted && r.sold / r.tp >= 0.5) why.push('卖掉 ' + Math.round(r.sold / r.tp * 100) + '%');
    if (r.out.length) why.push(r.out.join('/') + ' 卖空了');
    const since = r.date || String(s['开店日期'] || '').slice(0, 10);
    const d = since ? ddiff(since, today()) : null;
    if (d != null && d >= 7) why.push(r.counted ? d + ' 天没盘点' : '铺货 ' + d + ' 天还没盘点过');
    if (r.due >= 1) why.push('应收 ' + usd2(r.due));
    return why.length ? { s, why, r } : null;
  }).filter(Boolean);
}
function settleText(s, r) {
  const price = cfg('每支单价');
  return `${s['店名']} 对账（${r.date || today()}）\n累计铺货 ${r.tp} 支，现在架上 ${r.cur} 支，卖出 ${r.sold} 支\n${r.flv.map(x => `${x.f}: 铺 ${x.p} / 剩 ${x.c}`).join('\n')}\n卖出货款 ${r.sold} × ${usd2(price)} = ${usd2(r.soldVal)}\n已结 ${usd2(r.settled)}，本次应收 ${usd2(r.due)}`;
}

// ================= 地图 =================
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([33.45, -112.05], 10);
const esri = n => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: '© Esri' });
let street;
try { street = L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap' }); } catch (e) { street = esri('World_Street_Map'); }
street.addTo(map);
const sat = L.layerGroup([esri('World_Imagery'), esri('Reference/World_Boundaries_and_Places')]);
let isSat = false;
$('layerBtn').onclick = () => { isSat = !isSat; if (isSat) { map.removeLayer(street); sat.addTo(map); } else { map.removeLayer(sat); street.addTo(map); } $('layerBtn').setAttribute('aria-pressed', isSat); };
const layer = L.layerGroup().addTo(map);
let meMarker = null, meAcc = null, firstFix = true;
function drawMarkers() {
  layer.clearLayers();
  const low = new Set(restockAlerts().map(x => x.s['ID']));
  visibleStores().forEach(s => {
    const p = ll(s); if (!p) return;
    const st = stOf(s), osm = st === '未拜访' && /OSM/.test(s['备注'] || '');
    const sz = st === '批发商' ? 32 : st === 'Evans的店' ? 16 : osm ? 12 : 26;
    const cls = st === '批发商' ? ' dist' : st === 'Evans的店' ? ' sm' : osm ? ' xs' : '';
    const ring = low.has(s['ID']) ? ' low' : isDue(s) ? ' due' : '';
    const icon = L.divIcon({ className: '', html: `<div class="pin${cls}${ring}" style="background:${COLOR[st]}"></div>`, iconSize: [sz, sz], iconAnchor: [sz / 2, st === '批发商' ? sz / 2 : sz] });
    L.marker(p, { icon, title: s['店名'], zIndexOffset: st === '批发商' ? 500 : (st === 'Evans的店' || osm) ? -500 : 0 }).on('click', () => openStore(s['ID'])).addTo(layer);
  });
}
if ('geolocation' in navigator) {
  navigator.geolocation.watchPosition(pos => {
    S.me = [pos.coords.latitude, pos.coords.longitude];
    if (!meMarker) {
      meMarker = L.marker(S.me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000 }).addTo(map);
      meAcc = L.circle(S.me, { radius: pos.coords.accuracy, color: '#1a73e8', weight: 1, fillOpacity: .08 }).addTo(map);
    } else { meMarker.setLatLng(S.me); meAcc.setLatLng(S.me).setRadius(pos.coords.accuracy); }
    if (firstFix) { firstFix = false; map.setView(S.me, 12); renderToday(); }
  }, err => toast('拿不到定位：' + err.message, 3500), { enableHighAccuracy: true, maximumAge: 15000 });
}
$('locate').onclick = () => S.me ? map.setView(S.me, 15) : toast('还没拿到定位');

// ================= 过滤 =================
function visibleStores() {
  const q = S.q.trim().toLowerCase();
  return S.stores.filter(s => !S.hidden.has(stOf(s)) && (!q || [s['店名'], s['老板联系人'], s['地址'], s['电话'], s['备注'], s['竞品'], s['竞品备注']].join(' ').toLowerCase().includes(q)));
}
function renderChips() {
  const cnt = {}; S.stores.forEach(s => { const k = stOf(s); cnt[k] = (cnt[k] || 0) + 1; });
  $('chips').innerHTML = STATUSES.map(([n, c]) => `<button class="chip${S.hidden.has(n) ? ' off' : ''}" data-s="${esc(n)}" aria-pressed="${!S.hidden.has(n)}"><span class="dot" style="background:${c}"></span>${esc(n)} ${cnt[n] || 0}</button>`).join('');
  $('chips').querySelectorAll('.chip').forEach(b => b.onclick = () => {
    const n = b.dataset.s; S.hidden.has(n) ? S.hidden.delete(n) : S.hidden.add(n);
    try { localStorage.setItem('pd_hidden', JSON.stringify([...S.hidden])); } catch (e) {}
    renderAll();
  });
}
$('q').oninput = e => { S.q = e.target.value; renderAll(); };

// ================= 日历 =================
function calUrl(s, date, what) {
  const d = String(date).slice(0, 10).replace(/-/g, '');
  const e = encodeURIComponent;
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + e('回访 ' + s['店名']) + '&dates=' + d + 'T100000/' + d + 'T103000&ctz=America/Phoenix&details=' + e([what, [s['老板联系人'], s['电话']].filter(Boolean).join(' ')].filter(Boolean).join('\n')) + '&location=' + e(s['地址'] || '');
}

// ================= 照片压缩 =================
function compress(file) {
  return new Promise((ok, bad) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => bad(new Error('照片读不了'));
    img.src = url;
  });
}

// ================= 店卡 =================
function navLinks(s) {
  const p = ll(s), q = p ? p[0] + ',' + p[1] : encodeURIComponent(s['地址'] || s['店名']);
  return { g: `https://www.google.com/maps/dir/?api=1&destination=${q}`, a: `https://maps.apple.com/?daddr=${q}&dirflg=d` };
}
function invTable(s) {
  const r = recon(s);
  const rows = (r ? r.flv.map(x => x.f) : FL).concat(r ? FL.filter(f => !r.flv.some(x => x.f === f)) : []);
  return `<table class="inv"><colgroup><col style="width:17%"><col style="width:15%"><col style="width:34%"><col style="width:34%"></colgroup><thead><tr><th>口味</th><th>上次</th><th>现在剩</th><th>补货</th></tr></thead><tbody>${rows.map(f => { const x = r && r.flv.find(y => y.f === f); return `<tr><td><b>${esc(f)}</b></td><td class="mute" style="text-align:center">${x ? x.c : 0}</td><td><input data-left="${esc(f)}" inputmode="numeric" placeholder="—" aria-label="${esc(f)} 现在剩几支"></td><td><input data-add="${esc(f)}" inputmode="numeric" placeholder="0" aria-label="${esc(f)} 补几支"></td></tr>`; }).join('')}</tbody></table>
  <p class="mute" style="margin:6px 0 0">单位是支。"现在剩"不填就当没盘点那个口味。补货填这次新放上去的。</p>
  <div class="grid2"><div><label for="vPaid">这次收了多少钱（美元）</label><input id="vPaid" inputmode="decimal" placeholder="0"></div><div></div></div>`;
}
function openStore(id) {
  const s = S.stores.find(x => x['ID'] === id); if (!s) return;
  S.cur = id; const st = stOf(s);
  const vs = S.visits.filter(v => v['ID'] === id).sort((a, b) => String(b['时间']).localeCompare(String(a['时间']))).slice(0, 10);
  const nl = navLinks(s);
  const planned = String(s['下次日期'] || '').slice(0, 10);
  const tel = String(s['电话'] || '').split('/')[0].trim();
  const r = recon(s);
  const comps = String(s['竞品'] || '').split(/[,，]/).map(x => x.trim()).filter(Boolean);
  const live = LIVE.includes(st);
  $('sheetBody').innerHTML = `
    <div class="row sb"><div>${stTag(st)} <span class="mute">${esc(distTxt(s))}</span></div><button id="shClose">关闭</button></div>
    <h2>${esc(s['店名'])}</h2>
    <div class="mute">${esc(s['地址'])}</div>
    <div class="row" style="margin-top:10px">
      <a href="${esc(nl.g)}" target="_blank" rel="noopener"><button class="blue">谷歌地图导航</button></a>
      <a href="${esc(nl.a)}" target="_blank" rel="noopener"><button>苹果地图导航</button></a>
      ${tel ? `<a href="tel:${esc(tel.replace(/[^\d+]/g, ''))}"><button>打电话</button></a>` : ''}
    </div>
    ${tel ? `<p class="mute" style="margin:6px 0 0">${esc(s['老板联系人'] || '')} ${esc(s['电话'])}</p>` : ''}
    ${(() => { const m = mateHit(s['店名'], s['ID']); return m ? `<p style="margin:8px 0 0;padding:8px 10px;border-radius:10px;background:#fde8ef;color:#a61e4d">注意：简道云里有一家名字很像的「${esc(m['店名'])}」，${esc(stOf(m) === '同事的店' ? m['备注'] : 'Evans 跑过')}。进门前先确认是不是同一家。</p>` : ''; })()}
    ${['同事的店', 'Evans的店', '批发商'].includes(st) ? `<p class="mute" style="margin:8px 0 0">${esc(s['备注'] || '')}</p>` : ''}
    ${comps.length || s['竞品备注'] ? `<p class="mute" style="margin:8px 0 0">竞品：${esc(comps.join('、'))} ${esc(s['竞品备注'] || '')}</p>` : ''}
    ${r && live ? `<div class="card" style="margin-top:10px"><div class="row sb"><b>寄售对账</b><span class="mute">${r.counted ? '上次盘点 ' + esc(r.date.slice(5)) : '还没盘点过'}</span></div>
      <div class="mute" style="margin-top:4px">铺了 ${r.tp} 支，架上 ${r.cur} 支，卖出 ${r.sold} 支 · 货款 ${usd2(r.soldVal)}，已结 ${usd2(r.settled)}，<b style="color:var(--ink)">应收 ${usd2(r.due)}</b></div>
      ${r.out.length ? `<div style="color:var(--warn);font-size:13px;margin-top:4px">${esc(r.out.join('/'))} 卖空了</div>` : ''}
      <button id="cpSettle" style="width:100%;margin-top:8px">复制对账单发给老板</button></div>` : ''}
    <h3>签到</h3>
    <div class="seg" id="res">${RESULTS.map(x => `<button data-r="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="grid2"><div><label for="vDate">哪天去的</label><input id="vDate" type="date" value="${esc(today())}" max="${esc(today())}"></div>
    <div><label>拍照（货架/寄售单）</label><label for="vPhoto" class="filebtn"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span id="vPhotoTxt">拍一张</span></label><input id="vPhoto" class="sr" type="file" accept="image/*" capture="environment"></div></div>
    <img id="vPrev" class="thumb" alt="" style="display:none">
    <details id="invBox"${live ? ' open' : ''}><summary>盘点 / 补货 / 收款</summary>${invTable(s)}</details>
    <label for="vNote">这次聊了什么</label><textarea id="vNote" placeholder="老板说…"></textarea>
    <label>店里在卖的竞品</label>
    <div class="seg" id="comp">${COMP.map(c => `<button data-c="${esc(c)}" class="${comps.includes(c) ? 'on' : ''}" aria-pressed="${comps.includes(c)}">${esc(c)}</button>`).join('')}</div>
    <input id="vComp" style="margin-top:6px" value="${esc(s['竞品备注'] || '')}" placeholder="竞品价格/卖得怎么样，比如 Geek Bar $18 卖得快">
    <h3>下次安排</h3>
    <div class="grid2"><div><label for="fNext">下次去</label><input id="fNext" type="date" value="${esc(planned > today() ? planned : addDays(7))}"></div>
    <div><label for="fAct">下次干什么</label><input id="fAct" value="${esc(planned > today() ? s['下次行动'] || '' : '')}" placeholder="回访看动销"></div></div>
    <p class="row"><button class="pri" id="vGo" style="flex:2">签到并保存</button><button id="calBtn" style="flex:1">加到日历</button></p>
    <details id="cardBox"><summary>店卡资料（点开修改）</summary>
    <label for="fSt">状态</label><select id="fSt">${STATUSES.map(([n]) => `<option${n === st ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <p class="mute" id="stNote" style="margin:4px 0 0">${esc(ST_NOTE[st] || '')}</p>
    <div class="grid2">
      <div><label for="fBoss">老板/联系人</label><input id="fBoss" value="${esc(s['老板联系人'])}"></div>
      <div><label for="fTel">电话</label><input id="fTel" value="${esc(s['电话'])}"></div>
      <div><label for="fOpen">开店日期</label><input id="fOpen" type="date" value="${esc(String(s['开店日期'] || '').slice(0, 10))}"></div>
      <div><label for="fVal">寄卖货值（美元）</label><input id="fVal" inputmode="decimal" value="${esc(s['寄卖货值'])}"></div>
      <div><label for="fSrc">怎么开的</label><select id="fSrc"><option value="">自己开的</option><option${s['来源'] === '批发商动销' ? ' selected' : ''}>批发商动销</option></select></div>
      <div><label for="fPaid">累计已结算（美元）</label><input id="fPaid" inputmode="decimal" value="${esc(s['已结算金额'])}"></div>
    </div>
    <label for="fGoods">铺货（文字）</label><input id="fGoods" value="${esc(s['铺货'])}">
    <label for="fNote">备注</label><textarea id="fNote">${esc(s['备注'])}</textarea>
    <label for="fName">店名</label><input id="fName" value="${esc(s['店名'])}">
    <label for="fAddr">地址</label><input id="fAddr" value="${esc(s['地址'])}">
    <p><button id="fSave" style="width:100%">只保存店卡（不算签到）</button></p>
    </details>
    <h3>拜访记录</h3>
    <div>${vs.length ? vs.map(v => `<div class="item" style="cursor:default"><div class="grow"><b>${esc(v['结果'])}</b><span class="mute">${esc(v['时间'])}</span><div>${esc(v['备注'])}</div>${v['照片'] ? `<a href="${esc(photoLink(v['照片']))}" target="_blank" rel="noopener"><img class="thumb" loading="lazy" src="${esc(photoUrl(v['照片']))}" alt="拜访照片"></a>` : ''}</div></div>`).join('') : '<p class="mute">还没有签到记录</p>'}</div>`;

  let chosen = '', photo = null;
  $('res').querySelectorAll('button').forEach(b => b.onclick = () => {
    chosen = b.dataset.r; $('res').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (['寄售成功', '收到补货单', '盘点/收款'].includes(chosen)) $('invBox').open = true;
    if (chosen === '寄售成功' && !sum(placed(s))) $('invBox').querySelectorAll('[data-add]').forEach(i => { if (!i.value) i.value = cfg('每盒支数'); });
  });
  $('comp').querySelectorAll('button').forEach(b => b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); });
  $('vPhoto').onchange = async () => {
    const f = $('vPhoto').files[0]; if (!f) return;
    try { photo = await compress(f); $('vPrev').src = photo; $('vPrev').style.display = 'block'; $('vPhotoTxt').textContent = '已拍，点这里重拍'; } catch (e) { toast(e.message); }
  };
  $('fSt').onchange = () => $('stNote').textContent = ST_NOTE[$('fSt').value] || '';
  $('shClose').onclick = closeSheet;
  if ($('cpSettle')) $('cpSettle').onclick = () => copy(settleText(s, recon(s)));
  $('calBtn').onclick = () => { if (!$('fNext').value) return toast('先选下次哪天去'); window.open(calUrl(s, $('fNext').value, $('fAct').value), '_blank', 'noopener'); };
  $('vGo').onclick = async () => {
    if (!chosen) return toast('先选这次的结果');
    const day = $('vDate').value || today();
    if (day > today()) return toast('不能签以后的日子');
    const v = { _k: uid(), 'ID': s['ID'], '店名': s['店名'], '结果': chosen, '备注': $('vNote').value, '日期': day, '下次日期': $('fNext').value, '下次行动': $('fAct').value };
    if (S.me && day === today()) { v['纬度'] = S.me[0]; v['经度'] = S.me[1]; }
    // 盘点、补货、收款
    const left = {}, add = {};
    $('invBox').querySelectorAll('[data-left]').forEach(i => { if (i.value.trim() !== '') left[i.dataset.left] = Math.max(0, parseInt(i.value, 10) || 0); });
    $('invBox').querySelectorAll('[data-add]').forEach(i => { const n = parseInt(i.value, 10) || 0; if (n > 0) add[i.dataset.add] = n; });
    const paid = parseFloat($('vPaid').value) || 0;
    if (Object.keys(left).length || Object.keys(add).length) {
      const p = Object.assign({}, placed(s)), prev = recon(s), cur = {};
      FL.concat(Object.keys(p)).forEach(f => { const x = prev && prev.flv.find(y => y.f === f); cur[f] = x ? x.c : (+p[f] || 0); });
      Object.keys(left).forEach(f => cur[f] = left[f]);
      Object.keys(add).forEach(f => { p[f] = (+p[f] || 0) + add[f]; cur[f] = (+cur[f] || 0) + add[f]; });
      Object.keys(cur).forEach(f => { if (!(+p[f]) && !(+cur[f])) { delete cur[f]; delete p[f]; } });
      v['铺货明细'] = JSON.stringify(p); v['最近盘点'] = JSON.stringify(cur);
      if (Object.keys(left).length) v['盘点日期'] = day;
      v['寄卖货值'] = String(Math.round(sum(cur) * cfg('每支单价') * 100) / 100);
      v['盘点'] = JSON.stringify({ 剩: left, 补: add, 收: paid });
    } else if (paid) v['盘点'] = JSON.stringify({ 收: paid });
    if (paid) v['已结算金额'] = String(Math.round(((+s['已结算金额'] || 0) + paid) * 100) / 100);
    // 竞品
    const cs = [...$('comp').querySelectorAll('button.on')].map(b => b.dataset.c);
    v['竞品'] = cs.join(', '); v['竞品备注'] = $('vComp').value.trim();
    if (!cs.length && !v['竞品备注'] && !s['竞品'] && !s['竞品备注']) { delete v['竞品']; delete v['竞品备注']; }
    // 状态
    if (chosen === '寄售成功') { v['状态'] = '已寄卖'; if (!s['开店日期']) v['开店日期'] = day; if (!s['铺货'] && !v['铺货明细']) v['铺货'] = 'SM/WI/BRI/VB/CM/SAI/DFL/JPI 各1盒，$48.50/盒'; if (!v['寄卖货值'] && !s['寄卖货值']) v['寄卖货值'] = '388'; }
    if (chosen === '收到补货单') v['状态'] = '已付费';
    if (chosen === '拒绝') v['状态'] = '不做';
    if (chosen === '见到老板，再跟进' && ['未拜访', '跑过没结果'].includes(st)) v['状态'] = '跟进中';
    if (chosen === '老板不在' && st === '未拜访') v['状态'] = '跑过没结果';
    const item = { a: 'visit', visit: v }; if (photo) item.photo = photo;
    $('vGo').disabled = true; $('vGo').textContent = photo ? '传照片中…' : '保存中…';
    try {
      const j = await send(item);
      v['时间'] = j.time || (day === today() ? day + ' ' + new Date().toTimeString().slice(0, 5) : day + ' 补签');
      if (item.visit['照片']) v['照片'] = item.visit['照片'];
      applyLocal({ a: 'visit', visit: v }); cache();
      toast(j.queued ? '没网，先存手机里了，有网自动上传' : day === today() ? '签到成功' : '已补签 ' + day.slice(5), 3000);
      renderAll(); openStore(s['ID']);
    } catch (e) { toast('没存上：' + e.message, 4000); $('vGo').disabled = false; $('vGo').textContent = '签到并保存'; }
  };
  $('fSave').onclick = async () => {
    const upd = { 'ID': s['ID'], '状态': $('fSt').value, '老板联系人': $('fBoss').value, '电话': $('fTel').value, '下次日期': $('fNext').value, '开店日期': $('fOpen').value, '下次行动': $('fAct').value, '铺货': $('fGoods').value, '寄卖货值': $('fVal').value, '备注': $('fNote').value, '店名': $('fName').value, '地址': $('fAddr').value, '来源': $('fSrc').value, '已结算金额': $('fPaid').value };
    $('fSave').disabled = true;
    try { const j = await send({ a: 'save', store: upd }); applyLocal({ a: 'save', store: upd }); cache(); toast(j.queued ? '没网，先存手机里了' : '店卡已保存'); renderAll(); openStore(s['ID']); }
    catch (e) { toast('没存上：' + e.message, 4000); $('fSave').disabled = false; }
  };
  $('sheet').classList.add('on'); $('sheet').scrollTop = 0;
}
function closeSheet() { $('sheet').classList.remove('on'); S.cur = null; }
function focusStore(id) { const s = S.stores.find(x => x['ID'] === id); const p = s && ll(s); show('map'); if (p) map.setView(p, 16); openStore(id); }
function copy(t) { navigator.clipboard.writeText(t).then(() => toast('已复制')).catch(() => toast('复制不了，长按文字手动复制')); }

// ================= 新增门店 =================
$('addBtn').onclick = () => {
  if (!S.adding) { S.adding = true; show('map'); $('cross').style.display = 'block'; if (S.me) map.setView(S.me, 17); toast('把十字对准那家店，再点一次加号', 3500); return; }
  S.adding = false; $('cross').style.display = 'none';
  const c = map.getCenter();
  $('sheetBody').innerHTML = `<div class="row sb"><h2>新增门店</h2><button id="shClose">取消</button></div>
    <label for="nName">店名</label><input id="nName">
    <label for="nAddr">地址</label><input id="nAddr" placeholder="正在查地址…">
    <div class="grid2"><div><label for="nBoss">老板/联系人</label><input id="nBoss"></div><div><label for="nTel">电话</label><input id="nTel" inputmode="tel"></div></div>
    <label for="nSt">状态</label><select id="nSt">${STATUSES.map(([n]) => `<option${n === '未拜访' ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <label for="nNote">备注</label><textarea id="nNote"></textarea>
    <p><button class="pri" id="nGo" style="width:100%">保存</button></p>`;
  $('shClose').onclick = closeSheet; $('sheet').classList.add('on');
  fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${c.lat}&lon=${c.lng}`).then(r => r.json()).then(j => { const a = j.address || {}; if (!$('nAddr').value) $('nAddr').value = [[a.house_number, a.road].filter(Boolean).join(' '), a.city || a.town, a.state, a.postcode].filter(Boolean).join(', '); }).catch(() => { $('nAddr').placeholder = '手动填一下地址'; });
  $('nGo').onclick = async () => {
    if (!$('nName').value.trim()) return toast('店名要填');
    const hit = mateHit($('nName').value); if (hit && !$('nGo').dataset.ok) { $('nGo').dataset.ok = 1; return toast('简道云里有「' + hit['店名'] + '」（' + stOf(hit) + '），确认不是同一家再点一次保存', 5000); }
    const addr = $('nAddr').value; const city = (addr.split(',')[1] || '').trim();
    const st = { 'ID': uid(), '店名': $('nName').value.trim(), '地址': addr, '城市': city, '老板联系人': $('nBoss').value, '电话': $('nTel').value, '状态': $('nSt').value, '备注': $('nNote').value, '纬度': c.lat.toFixed(7), '经度': c.lng.toFixed(7), '标注日期': today() };
    $('nGo').disabled = true;
    try { const j = await send({ a: 'save', store: st }); applyLocal({ a: 'save', store: st }); cache(); toast(j.queued ? '没网，先存手机里了' : '已加上'); renderAll(); openStore(st['ID']); }
    catch (e) { toast('没存上：' + e.message, 4000); $('nGo').disabled = false; }
  };
};

// ================= 今日 =================
function routeUrl(list) {
  let cur = S.me, left = list.filter(s => ll(s)), order = [];
  while (left.length && order.length < 10) {
    left.sort((a, b) => (miles(cur, ll(a)) ?? 0) - (miles(cur, ll(b)) ?? 0));
    const n = left.shift(); order.push(n); cur = ll(n);
  }
  if (!order.length) return null;
  const pt = s => ll(s).join(',');
  const dest = order[order.length - 1], way = order.slice(0, -1);
  return { n: order.length, url: 'https://www.google.com/maps/dir/?api=1' + (S.me ? '&origin=' + S.me.join(',') : '') + '&destination=' + pt(dest) + (way.length ? '&waypoints=' + way.map(pt).join('%7C') : '') + '&travelmode=driving' };
}
function renderToday() {
  const al = restockAlerts();
  const alIds = new Set(al.map(x => x.s['ID']));
  const due = S.stores.filter(s => isDue(s) || alIds.has(s['ID'])).sort((a, b) => (miles(S.me, ll(a)) ?? 999) - (miles(S.me, ll(b)) ?? 999));
  const near = S.stores.filter(s => ['未拜访', '跑过没结果'].includes(stOf(s)) && ll(s)).map(s => [s, miles(S.me, ll(s))]).filter(x => x[1] == null || x[1] < 8).sort((a, b) => (stOf(a[0]) === '未拜访' ? 0 : 1) - (stOf(b[0]) === '未拜访' ? 0 : 1) || (a[1] ?? 999) - (b[1] ?? 999)).slice(0, 10).map(x => x[0]);
  const upcoming = S.stores.filter(s => s['下次日期'] && s['下次日期'].slice(0, 10) > today() && !['不做', '暂缓'].includes(stOf(s))).sort((a, b) => a['下次日期'].localeCompare(b['下次日期'])).slice(0, 12);
  const item = (s, sub) => `<div class="item" data-id="${esc(s['ID'])}"><span class="dot" style="background:${COLOR[stOf(s)]}"></span><div class="grow"><b>${esc(s['店名'])}</b><span class="mute">${esc(sub || s['下次行动'] || stOf(s) + (s['城市'] ? ' · ' + s['城市'] : ''))}</span></div><span class="mute">${esc(String(s['下次日期'] || '').slice(5, 10))} ${esc(distTxt(s))}</span></div>`;
  const r = routeUrl(due);
  $('today').innerHTML = `<h2>今天 ${esc(today())}</h2>
    ${al.length ? `<div class="card warn"><h3 style="margin-top:0">该补货 / 该盘点 ${al.length} 家</h3>${al.map(x => item(x.s, x.why.join(' · '))).join('')}</div>` : ''}
    <div class="card"><h3 style="margin-top:0">该去的 ${due.length} 家</h3>${due.map(s => item(s)).join('') || '<p class="mute">今天没有到期的回访</p>'}
    ${r ? `<a href="${esc(r.url)}" target="_blank" rel="noopener"><button class="blue" style="width:100%;margin-top:8px">按顺路排好，谷歌地图一键导航（${r.n} 家）</button></a>` : ''}</div>
    <div class="card"><h3 style="margin-top:0">接下来</h3>${upcoming.map(s => item(s)).join('') || '<p class="mute">没有排好的回访</p>'}</div>
    <div class="card"><h3 style="margin-top:0">附近还没拿下的</h3><p class="mute" style="margin-top:-4px">先列没去过的，再列跑过没结果的</p>${near.map(s => item(s)).join('') || '<p class="mute">附近没有</p>'}</div>`;
  bindItems('today');
}
function bindItems(id) { $(id).querySelectorAll('.item[data-id]').forEach(el => el.onclick = () => focusStore(el.dataset.id)); }

// ================= 客户 =================
function renderList() {
  const vs = visibleStores();
  $('list').innerHTML = `<div class="card"><h3 style="margin-top:0">颜色说明</h3>${STATUSES.map(([n, c]) => `<div class="row" style="margin:4px 0"><span class="dot" style="background:${c}"></span><b style="font-size:14px">${esc(n)}</b><span class="mute">${esc(ST_NOTE[n])}</span></div>`).join('')}
    <p class="mute" style="margin:6px 0 0">图钉外面一圈橙色是今天该回访，红色是该补货或该盘点。</p>
    <button id="kml" style="width:100%;margin-top:10px">导出全部门店到谷歌地图（KML 文件）</button>
    <p class="mute" style="margin:6px 0 0">导出后在电脑上打开 Google My Maps，新建地图，点"导入"选这个文件；之后手机谷歌地图的"已保存 → 地图"里就能看到。</p></div>` +
  STATUSES.map(([n, c]) => {
    const g = vs.filter(s => stOf(s) === n).sort((a, b) => (miles(S.me, ll(a)) ?? 999) - (miles(S.me, ll(b)) ?? 999));
    if (!g.length) return '';
    const show = n === '未拜访' && g.length > 60 ? g.slice(0, 60) : g;
    return `<div class="card"><h3 style="margin-top:0"><span class="dot" style="background:${c}"></span> ${esc(n)} · ${g.length}</h3>${show.map(s => `<div class="item" data-id="${esc(s['ID'])}"><div class="grow"><b>${esc(s['店名'])}</b><span class="mute">${esc([s['老板联系人'], s['城市'], s['竞品']].filter(Boolean).join(' · '))}</span></div><span class="mute">${esc(distTxt(s))}</span></div>`).join('')}${show.length < g.length ? `<p class="mute">只列最近的 60 家，其余在地图上看，或者搜索</p>` : ''}</div>`;
  }).join('');
  bindItems('list');
  $('kml').onclick = exportKml;
}
function exportKml() {
  const x = t => String(t ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const folders = STATUSES.map(([n]) => {
    const g = S.stores.filter(s => stOf(s) === n && ll(s)); if (!g.length) return '';
    return `<Folder><name>${x(n)}</name>${g.map(s => { const p = ll(s); return `<Placemark><name>${x(s['店名'])}</name><description>${x([n, s['老板联系人'], s['电话'], s['下次行动'], s['备注']].filter(Boolean).join(' | '))}</description><Point><coordinates>${p[1]},${p[0]},0</coordinates></Point></Placemark>`; }).join('')}</Folder>`;
  }).join('');
  const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>跑店门店 ${today()}</name>${folders}</Document></kml>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' })); a.download = '跑店门店-' + today() + '.kml'; document.body.appendChild(a); a.click(); a.remove();
  toast('已导出');
}

// ================= 团队对比 =================
const isWhName = (name, qty) => /wholesale|distro|批发/i.test(name) || qty >= 100 || S.stores.some(s => stOf(s) === '批发商' && normName(s['店名']) && normName(s['店名']) === normName(name));
function teamStats() {
  const P = {};
  const get = n => P[n] = P[n] || { name: n, total: 0, wh: 0, retail: 0, moves: 0, stores: {}, first: '', last: '', ph: 0, pq: 0, pn: 0 };
  S.sales.forEach(r => {
    const n = String(r['业务员'] || '').trim(); if (!n) return; const q = +r['数量'] || 0, c = String(r['客户名称'] || ''), d = String(r['日期'] || '').slice(0, 10);
    const p = get(n);
    if (/周转仓/.test(c)) { p.moves += q; return; }
    p.total += q; if (!p.first || d < p.first) p.first = d; if (d > p.last) p.last = d;
    if (isWhName(c, q)) p.wh += q; else { p.retail += q; const k = normName(c) || c; (p.stores[k] = p.stores[k] || []).push(d); }
  });
  S.promos.forEach(r => { const n = String(r['人员'] || '').trim(); if (!n) return; const p = get(n); p.ph += +r['时长'] || 0; p.pq += +r['数量'] || 0; p.pn++; });
  return Object.values(P).map(p => {
    const st = Object.values(p.stores), nStores = st.length, re = st.filter(x => x.length > 1).length;
    const days = p.first ? Math.max(7, ddiff(p.first, today()) + 1) : 0;
    const perWeek = days ? nStores / days * 7 : 0, whPct = p.total ? p.wh / p.total : 0, reRate = nStores ? re / nStores : 0, eff = p.ph ? p.pq / p.ph : 0;
    const tags = [];
    if (whPct >= .3) tags.push('靠批发商拉量');
    if (perWeek >= 4) tags.push('开店快');
    if (nStores >= 3 && reRate >= .3) tags.push('回头补货多');
    if (nStores >= 8 && reRate < .3) tags.push('开得多、补货少');
    if (eff >= 2 && p.ph >= 10) tags.push('动销能打');
    if (p.ph >= 10 && eff < 1.2) tags.push('动销效率偏低');
    if (nStores >= 8 && p.ph < 6) tags.push('自己很少做动销');
    if (p.moves && !nStores) tags.push('主要管调货');
    return Object.assign(p, { nStores, re, perWeek, whPct, reRate, eff, tags });
  }).filter(p => p.total || p.ph).sort((a, b) => b.total - a.total || b.ph - a.ph);
}
const barRows = (L, f, fmt, hi) => { const mx = Math.max(...L.map(f), 0.0001); return L.map(p => `<div class="row" style="gap:8px;margin:3px 0;flex-wrap:nowrap"><span style="width:76px;flex:none;font-size:13px${hi && hi(p) ? ';font-weight:700;color:var(--accent)' : ''}">${esc(p.name)}</span><div class="bar" style="flex:1;margin:0"><i style="width:${f(p) / mx * 100}%${hi && hi(p) ? '' : ';background:#8a94a3'}"></i></div><span style="width:64px;flex:none;text-align:right;font-size:13px">${fmt(f(p))}</span></div>`).join(''); };
function renderTeam() {
  const T = teamStats(); if (!T.length) return '<div class="card"><h3 style="margin-top:0">团队对比</h3><p class="mute">还没有同步到出货和动销数据，等每天的自动同步跑一次就有了。</p></div>';
  const sel = T.filter(p => p.total > 0), pro = T.filter(p => p.ph > 0), hi = p => isMe(p.name);
  const dates = S.sales.map(r => String(r['日期']).slice(0, 10)).filter(Boolean).sort();
  const m = (label, L, f, fmt) => `<div style="margin:12px 0 4px"><b style="font-size:14px">${label}</b></div>` + barRows(L, f, fmt, hi);
  return `<div class="card"><h3 style="margin-top:0">团队对比</h3><p class="mute" style="margin-top:-4px">简道云首页报表，${esc(dates[0] || '')} 到 ${esc(dates[dates.length - 1] || '')}。只算出货，看不出寄售还是付费；调去周转仓的货不算业绩。</p>
    ${m('出货总量（个）', sel, p => p.total, v => v.toLocaleString())}
    ${m('其中卖给批发商 / 大单', sel, p => p.wh, v => v.toLocaleString())}
    ${m('零售门店数', sel, p => p.nStores, v => v)}
    ${m('每周新开零售店', sel, p => p.perWeek, v => v.toFixed(1))}
    ${m('有补货的店占比', sel, p => p.reRate, v => Math.round(v * 100) + '%')}
    ${m('动销总时长（小时）', pro, p => p.ph, v => v)}
    ${m('动销效率（个/小时，满8小时才算）', pro, p => p.ph >= 8 ? p.eff : 0, v => v ? v.toFixed(1) : '样本少')}
  </div>` + T.map(p => `<div class="card"><div class="row sb"><h3 style="margin:0">${esc(p.name)}${isMe(p.name) ? '（我）' : ''}</h3><span class="mute">${esc(p.first ? p.first.slice(5) + ' 起' : '')}</span></div>
    <div class="row" style="margin:8px 0">${p.tags.map(t => `<span class="st" style="background:#0f1b2d">${esc(t)}</span>`).join('') || '<span class="mute">数据还少，看不出打法</span>'}</div>
    <div class="mute">出货 ${p.total} 个（批发 ${p.wh}，零售 ${p.retail}）· 零售店 ${p.nStores} 家，${p.re} 家补过货${p.moves ? ' · 调周转仓 ' + p.moves + ' 个' : ''} · 动销 ${p.pn} 次 ${p.ph} 小时卖 ${p.pq} 个</div></div>`).join('');
}

// ================= 看板 =================
function renderDash() {
  const t = today(), d = new Date(), wk = new Date(d); wk.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const wkStr = dstr(wk), mStr = t.slice(0, 7);
  const M = mine();
  const opened = M.filter(s => s['开店日期']);
  const wkOpen = opened.filter(s => s['开店日期'].slice(0, 10) >= wkStr).length;
  const mOpen = opened.filter(s => s['开店日期'].slice(0, 7) === mStr).length;
  const live = S.stores.filter(s => LIVE.includes(stOf(s)));
  const recs = live.map(s => [s, recon(s)]).filter(x => x[1]);
  const shelf = recs.reduce((a, x) => a + x[1].shelfVal, 0), due = recs.reduce((a, x) => a + x[1].due, 0);
  const tv = S.visits.filter(v => String(v['时间']).slice(0, 10) === t);
  const wv = S.visits.filter(v => String(v['时间']).slice(0, 10) >= wkStr);
  const touched = new Set(S.visits.map(v => v['ID'])).size;
  const todayOpen = S.stores.filter(s => String(s['开店日期']).slice(0, 10) === t);
  const tomorrow = S.stores.filter(s => String(s['下次日期']).slice(0, 10) === addDays(1));
  const report = `${t.slice(5)} 工作汇报\n今日拜访 ${new Set(tv.map(v => v['ID'])).size} 家，新开 ${todayOpen.length} 家${todayOpen.length ? '：' + todayOpen.map(s => s['店名']).join('、') : ''}\n本周开店 ${wkOpen} 家，本月 ${mOpen} 家\n在铺门店 ${live.length} 家，架上货值 ${usd(shelf)}\n明日计划：${tomorrow.map(s => s['店名'] + (s['下次行动'] ? '（' + s['下次行动'] + '）' : '')).join('、') || '扫新店'}`;
  // 口味排行
  const fs = {}; let counted = 0;
  recs.forEach(([s, r]) => { if (!r.counted) return; counted++; r.flv.forEach(x => { fs[x.f] = fs[x.f] || { name: x.f, sold: 0, p: 0 }; fs[x.f].sold += Math.max(0, x.p - x.c); fs[x.f].p += x.p; }); });
  const fl = Object.values(fs).sort((a, b) => b.sold - a.sold);
  // 竞品
  const cc = {}; S.stores.forEach(s => String(s['竞品'] || '').split(/[,，]/).map(x => x.trim()).filter(Boolean).forEach(c => cc[c] = (cc[c] || 0) + 1));
  const cl = Object.entries(cc).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  const limit = cfg('赊销上限');
  $('dash').innerHTML = `<h2>${mOpen >= MONTH_GOAL ? '本月指标已完成' : '本月还差 ' + (MONTH_GOAL - mOpen) + ' 家'}</h2>
    <div class="kpis">
      <div class="card"><div class="mute">本月开店 / 目标</div><div class="big">${mOpen}<span class="mute" style="font-size:16px"> / ${MONTH_GOAL}</span></div><div class="bar"><i style="width:${Math.min(100, mOpen / MONTH_GOAL * 100)}%"></i></div></div>
      <div class="card"><div class="mute">本周开店</div><div class="big">${wkOpen}</div></div>
      <div class="card"><div class="mute">在铺门店</div><div class="big">${live.length}</div><div class="mute">架上货值 ${usd(shelf)}</div></div>
      <div class="card"><div class="mute">今日 / 本周签到</div><div class="big">${tv.length}<span class="mute" style="font-size:16px"> / ${wv.length}</span></div></div>
    </div>
    <div class="card"><h3 style="margin-top:0">寄售在外</h3>
      <div class="money"><span>架上货值（还在店里没卖的）</span><b>${usd2(shelf)}</b></div>
      <div class="money"><span>已卖出、还没收的钱</span><b>${usd2(due)}</b></div>
      <div class="money"><span>赊销上限</span><b>${usd(limit)}</b></div>
      <div class="bar"><i style="width:${Math.min(100, (shelf + due) / limit * 100)}%${shelf + due > limit ? ';background:var(--warn)' : ''}"></i></div>
      <p class="mute" style="margin:6px 0 0">在外合计 ${usd2(shelf + due)}，${shelf + due > limit ? '超过上限了' : '离上限还有 ' + usd2(limit - shelf - due)}。上限按公司规定 $3,000–5,000，看上月销售，在收入页的设置里改。</p></div>
    <div class="card"><h3 style="margin-top:0">口味排行</h3>${fl.length ? `<p class="mute" style="margin-top:-4px">${counted} 家店盘点过，按卖出支数排</p>` + barRows(fl, x => x.sold, v => v + ' 支') : '<p class="mute">还没盘点过。下次回访在签到里把每个口味剩几支填上，这里就有排行。</p>'}</div>
    <div class="card"><h3 style="margin-top:0">竞品出现次数</h3>${cl.length ? barRows(cl, x => x.n, v => v + ' 家') : '<p class="mute">签到时点一下店里在卖哪些竞品，这里会汇总。</p>'}</div>
    <div class="card"><h3 style="margin-top:0">转化</h3>
      ${[['我库里的店', M.length], ['拜访过', touched], ['铺了货', opened.length], ['付费补货', M.filter(s => s['状态'] === '已付费').length]].map(([k, v]) => `<div style="margin:6px 0"><div class="row sb"><span>${k}</span><b>${v}</b></div><div class="bar"><i style="width:${M.length ? v / M.length * 100 : 0}%"></i></div></div>`).join('')}
    </div>
    <div class="card"><h3 style="margin-top:0">今日汇报</h3><pre>${esc(report)}</pre><button class="pri" id="cp" style="width:100%">复制，贴到群里</button></div>` + renderTeam();
  $('cp').onclick = () => copy(report);
}

// ================= 收入 =================
function bonusRule(month) { const all = pj(cfg('拓店规则')) || {}; return all[month] || null; }
function storeBonus(month) {
  const rule = bonusRule(month);
  const M = mine().filter(s => String(s['开店日期'] || '').slice(0, 7) === month && LIVE.includes(stOf(s)));
  const own = M.filter(s => s['来源'] !== '批发商动销'), wh = M.filter(s => s['来源'] === '批发商动销');
  const promoted = M.filter(s => S.visits.some(v => v['ID'] === s['ID'] && v['结果'] === '做了动销') || S.promos.some(p => isMe(p['人员']) && normName(p['店铺']) && normName(p['店铺']) === normName(s['店名']))).length;
  if (!rule) return { rule, n: M.length, own: own.length, wh: wh.length, promoted, amt: 0, note: '这个月的拓店规则还没填' };
  const n = M.length, start = +rule['起'] || 0, line2 = +rule['二线'] || Infinity;
  // 第 start+1 到 line2 家：一档；line2 以上：自己开的给二档，批发商动销开的只给批发价。自己开的店优先占高档。
  const H = Math.max(0, n - line2), Mid = Math.max(0, Math.min(n, line2) - start);
  const ownHigh = Math.min(own.length, H), whHigh = H - ownHigh;
  const midOwn = Math.min(own.length - ownHigh, Mid), midWh = Mid - midOwn;
  const amt = ownHigh * (+rule['二档'] || 0) + whHigh * (+rule['批发'] || 0) + midOwn * (+rule['一档'] || 0) + midWh * Math.min(+rule['一档'] || 0, +rule['批发'] || 0);
  const need = +rule['动销覆盖'] || 0, ok = !n || promoted / n >= need;
  const next = n < start + 1 ? start + 1 - n : 0;
  return { rule, n, own: own.length, wh: wh.length, promoted, amt: ok ? amt : 0, raw: amt, ok, need, next };
}
const COMPANY_TYPES = /工资|差旅|提成|补助|报销|奖励|餐补|车补/;
const money = v => { const t = String(v ?? '').replace(/[$,\s]/g, ''); const neg = /^\(.*\)$/.test(t) || t.startsWith('-'); const n = parseFloat(t.replace(/[()\-]/g, '')) || 0; return neg ? -n : n; };
function earnings() {
  const t = today(), start = cfg('入职日期'), base = cfg('底薪每月'), price = cfg('每支单价');
  // 底薪按天折算
  const baseRows = []; let baseAmt = 0;
  if (start && start <= t) {
    let y = +start.slice(0, 4), m = +start.slice(5, 7);
    while (`${y}-${pad(m)}` <= t.slice(0, 7)) {
      const ms = `${y}-${pad(m)}`, dim = new Date(y, m, 0).getDate();
      const a = ms === start.slice(0, 7) ? start : ms + '-01', b = ms === t.slice(0, 7) ? t : ms + '-' + pad(dim);
      const days = ddiff(a, b) + 1, amt = base * days / dim;
      baseRows.push({ ms, days, dim, amt }); baseAmt += amt;
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  const mySales = S.sales.filter(r => isMe(r['业务员']) && !/周转仓/.test(r['客户名称'] || '') && String(r['日期'] || '').slice(0, 10) >= start);
  let retail = 0, wh = 0; mySales.forEach(r => { const q = +r['数量'] || 0; if (isWhName(String(r['客户名称'] || ''), q)) wh += q; else retail += q; });
  const promoPcs = S.promos.filter(r => isMe(r['人员']) && String(r['日期'] || '').slice(0, 10) >= start).reduce((a, r) => a + (+r['数量'] || 0), 0);
  const tStart = cfg('出差开始'), tEnd = cfg('出差结束') && cfg('出差结束') < t ? cfg('出差结束') : t;
  const tDays = tStart && tStart <= tEnd ? Math.max(0, ddiff(tStart, tEnd) + 1 - cfg('不算出差天数')) : 0;
  const months = baseRows.map(r => r.ms); if (!months.length) months.push(t.slice(0, 7));
  const bonus = months.map(ms => Object.assign({ ms }, storeBonus(ms)));
  const extra = S.income.filter(r => r['去向'] === '应得');
  // 已到手 = 银行里公司打来的钱 + 手动记的现金；手动那笔要是之后存进了银行（同金额、前后 10 天内），只算一次
  const bankIn = S.bank.map(r => Object.assign({}, r, { _amt: money(r['金额']), _d: String(r['日期'] || '').slice(0, 10) }))
    .filter(r => r._amt > 0 && r._d >= start && (COMPANY_TYPES.test(r['类型'] || '') || /oolaa|payroll|rrozz|winma/i.test(r['付款方/摘要'] || '')));
  const used = new Set();
  const manual = S.income.filter(r => r['去向'] !== '应得').map(r => {
    const a = +r['金额'] || 0, d = String(r['日期'] || '').slice(0, 10);
    const i = bankIn.findIndex((b, k) => !used.has(k) && Math.abs(b._amt - a) < 0.01 && Math.abs(ddiff(d, b._d)) <= 10);
    if (i >= 0) used.add(i);
    return Object.assign({}, r, { _dup: i >= 0 });
  });
  const got = bankIn.map(b => ({ 'ID': '', '日期': b._d, '类型': b['类型'] || '银行进账', '金额': b._amt, '备注': [b['付款方/摘要'], b['备注']].filter(Boolean).join('，'), _src: b['账户'] || '银行' }))
    .concat(manual.map(r => Object.assign(r, { _src: r._dup ? '已在银行里，不重复算' : '现金/手动' })));
  const rows = [
    { k: '底薪（按天折算）', v: baseAmt, note: baseRows.map(r => `${+r.ms.slice(5)}月 ${r.days}/${r.dim} 天`).join('，') + ` × ${usd(base)}/月` },
    { k: '销售提成 ' + Math.round(cfg('销售提成率') * 100) + '%（预估）', v: retail * price * cfg('销售提成率'), note: `零售出货 ${retail} 支 × ${usd2(price)}；按回款结算的话要等店家付钱` },
    { k: '批发提成 ' + Math.round(cfg('批发提成率') * 100) + '%', v: wh * price * cfg('批发提成率'), note: `批发出货 ${wh} 支` },
    { k: '在店动销提成', v: promoPcs * cfg('动销每支'), note: `动销卖出 ${promoPcs} 支 × ${usd(cfg('动销每支'))}` },
    ...bonus.map(b => ({ k: `${+b.ms.slice(5)}月拓店奖励`, v: b.amt, note: !b.rule ? '这个月的规则还没填，在下面设置里填' : `本月开 ${b.n} 家（批发商动销 ${b.wh}），做过动销 ${b.promoted} 家` + (b.next ? `，再开 ${b.next} 家开始有钱` : '') + (b.ok ? '' : `，动销覆盖不到 ${Math.round(b.need * 100)}%` + (b.raw ? `，满足前先算 0（满足后是 ${usd(b.raw)}）` : '')) })),
    { k: '餐补', v: tDays * cfg('餐补每天'), note: `${tDays} 天 × ${usd(cfg('餐补每天'))}` },
    { k: '车补', v: tDays * cfg('车补每天'), note: `${tDays} 天 × ${usd(cfg('车补每天'))}` },
    ...extra.map(r => ({ k: r['类型'] || '其他', v: +r['金额'] || 0, note: [r['日期'], r['备注']].filter(Boolean).join(' '), id: r['ID'] }))
  ];
  const total = rows.reduce((a, r) => a + r.v, 0), gotSum = got.filter(r => !r._dup).reduce((a, r) => a + (+r['金额'] || 0), 0);
  const tax = taxEst(base * 12), w2Net = baseAmt * (1 - tax.rate), cash = total - baseAmt;
  return { rows, total, got, gotSum, tDays, baseAmt, tax, w2Net, cash, net: w2Net + cash };
}
// 加州居民、单身、W-4/DE 4 都按默认填，按全年都拿这个底薪粗算；2026 年数字：
// 联邦：标准扣除 $16,100，10% 到 $12,400，12% 到 $50,400，22% 到 $105,700，24% 到 $201,775
// FICA 7.65%；加州 SDI 1.3%；加州：标准扣除 $5,900，个人免税额抵免 $158
const FED = [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [640600, .35], [Infinity, .37]];
const CA = [[11456, .01], [27157, .02], [42861, .04], [59498, .06], [75197, .08], [384109, .093], [460927, .103], [768213, .113], [Infinity, .123]];
const brk = (x, T) => { let t = 0, lo = 0; for (const [hi, r] of T) { if (x <= lo) break; t += (Math.min(x, hi) - lo) * r; lo = hi; } return t; };
function taxEst(annual) {
  const fed = brk(Math.max(0, annual - 16100), FED), fica = annual * 0.0765, ca = Math.max(0, brk(Math.max(0, annual - 5900), CA) - 158), sdi = annual * 0.013;
  const sumT = fed + fica + ca + sdi;
  return { fed, fica, ca, sdi, sum: sumT, rate: annual ? sumT / annual : 0 };
}
function bankCard() {
  if (!S.bank.length) return '';
  const ms = today().slice(0, 7);
  const rows = S.bank.map(r => Object.assign({}, r, { _amt: money(r['金额']), _d: String(r['日期'] || '').slice(0, 10) })).sort((a, b) => b._d.localeCompare(a._d));
  const mon = rows.filter(r => r._d.slice(0, 7) === ms);
  const inn = mon.filter(r => r._amt > 0).reduce((a, r) => a + r._amt, 0), out = mon.filter(r => r._amt < 0).reduce((a, r) => a - r._amt, 0);
  return `<div class="card"><h3 style="margin-top:0">银行流水</h3>
    <div class="kpis"><div><div class="mute">本月进账</div><div style="font-size:22px;font-weight:700">${usd2(inn)}</div></div><div><div class="mute">本月出账</div><div style="font-size:22px;font-weight:700">${usd2(out)}</div></div></div>
    <div style="margin-top:8px">${rows.slice(0, 12).map(r => `<div class="money"><div><div>${esc(r['付款方/摘要'] || r['类型'] || '')}</div><div class="mute">${esc(r._d)} · ${esc(r['账户'] || '')}${r['类型'] ? ' · ' + esc(r['类型']) : ''}</div></div><div><b style="color:${r._amt < 0 ? 'var(--warn)' : 'var(--good)'}">${r._amt < 0 ? '−' : '+'}${usd2(Math.abs(r._amt))}</b></div></div>`).join('')}</div>
    <p class="mute" style="margin:6px 0 0">表里共 ${rows.length} 笔，由银行助手写进表格「银行流水」分页。这里只显示，不改。</p></div>`;
}
function renderPay() {
  const E = earnings();
  const types = ['工资', '差旅预支', '报销', '拓店奖励', '提成', '其他'];
  const setKeys = [['底薪每月', '底薪（每月，税前）'], ['入职日期', '入职日期', 'date'], ['每支单价', '每支单价（$48.50/盒 ÷ 每盒支数）'], ['每盒支数', '每盒几支'], ['销售提成率', '销售提成率（0.05 = 5%）'], ['批发提成率', '批发提成率'], ['动销每支', '动销每支奖励'], ['餐补每天', '餐补每天'], ['车补每天', '车补每天'], ['出差开始', '出差开始', 'date'], ['出差结束', '出差结束（还在出差就空着）', 'date'], ['不算出差天数', '中间回家不算的天数'], ['赊销上限', '赊销上限'], ['我的名字', '简道云里我的名字']];
  const ms = today().slice(0, 7), rule = bonusRule(ms) || { '起': 5, '一档': 50, '二线': 10, '二档': 100, '批发': 50, '动销覆盖': 0.5 };
  $('pay').innerHTML = `<h2>在 Rrozz 赚了多少</h2>
    <div class="card"><div class="mute">从 ${esc(cfg('入职日期'))} 到今天，应得合计（税前）</div><div class="big" style="margin-top:4px">${usd2(E.total)}</div></div>
    <div class="card"><h3 style="margin-top:0">预估税后（加州、单身）</h3>
      <div class="big">${usd2(E.net)}</div>
      <div class="money"><div><div>底薪 W-2 税后</div><div class="mute">税前 ${usd2(E.baseAmt)}，扣税约 ${(E.tax.rate * 100).toFixed(1)}%</div></div><div><b>${usd2(E.w2Net)}</b></div></div>
      <div class="money"><div><div>提成、补助、奖励（现金）</div><div class="mute">公司不代扣税</div></div><div><b>${usd2(E.cash)}</b></div></div>
      <details style="margin-top:6px"><summary class="mute" style="font-weight:400">底薪每月 ${usd(cfg('底薪每月'))} 的扣税明细</summary>
        ${[['联邦所得税', E.tax.fed], ['社安 + 医保 7.65%', E.tax.fica], ['加州所得税', E.tax.ca], ['加州 SDI 1.3%', E.tax.sdi]].map(([k, v]) => `<div class="money"><div>${k}</div><div><b>${usd2(v / 12)}/月</b></div></div>`).join('')}
        <div class="money"><div>每月到手约</div><div><b>${usd2(cfg('底薪每月') - E.tax.sum / 12)}</b></div></div>
      </details>
      <div class="row sb" style="margin-top:12px"><span>已经到手</span><b>${usd2(E.gotSum)}</b></div>
      <div class="bar"><i style="width:${Math.min(100, E.net ? E.gotSum / E.net * 100 : 0)}%;background:var(--good)"></i></div>
      <div class="row sb" style="margin-top:10px"><span>税后还没到手</span><b style="font-size:20px">${usd2(Math.max(0, E.net - E.gotSum))}</b></div>
      <p class="mute" style="margin:8px 0 0">按 2026 年税率、全年都拿这个底薪粗算，实际以工资单为准。现金提成公司不扣税，但报税时还是算收入；出差补贴如果是按标准报销的，一般不算收入。</p></div>
    <div class="card"><h3 style="margin-top:0">应得明细</h3>${E.rows.map(r => `<div class="money"><div><div>${esc(r.k)}</div><div class="mute">${esc(r.note)}</div></div><div style="text-align:right"><b>${usd2(r.v)}</b>${r.id ? `<div><button class="mute" data-del="${esc(r.id)}" style="min-height:30px;padding:2px 8px;font-size:12px">删</button></div>` : ''}</div></div>`).join('')}</div>
    <div class="card"><h3 style="margin-top:0">已到手</h3>${E.got.length ? E.got.slice().sort((a, b) => String(b['日期']).localeCompare(String(a['日期']))).map(r => `<div class="money"${r._dup ? ' style="opacity:.5"' : ''}><div><div>${esc(r['类型'])} <span class="mute">${esc(r['日期'])}</span></div><div class="mute">${esc(r._src)}${r['备注'] ? ' · ' + esc(r['备注']) : ''}</div></div><div style="text-align:right"><b${r._dup ? ' style="text-decoration:line-through"' : ''}>${usd2(r['金额'])}</b>${r['ID'] ? `<div><button class="mute" data-del="${esc(r['ID'])}" style="min-height:30px;padding:2px 8px;font-size:12px">删</button></div>` : ''}</div></div>`).join('') : '<p class="mute">还没记</p>'}</div>
    ${bankCard()}
    <div class="card"><h3 style="margin-top:0">记一笔</h3>
      <div class="grid2"><div><label for="iDate">日期</label><input id="iDate" type="date" value="${esc(today())}"></div><div><label for="iAmt">金额（美元）</label><input id="iAmt" inputmode="decimal"></div>
      <div><label for="iType">类型</label><select id="iType">${types.map(x => `<option>${x}</option>`).join('')}</select></div>
      <div><label for="iDir">算哪边</label><select id="iDir"><option value="到手">已经到手</option><option value="应得">应得但还没发</option></select></div></div>
      <label for="iNote">备注</label><input id="iNote" placeholder="比如 第二次 payroll，税后">
      <p><button class="pri" id="iGo" style="width:100%">保存</button></p>
      <p class="mute" style="margin:0">工资这类打进银行的钱，会自动从银行流水里算进"已经到手"，不用记。这里只记现金，和没进银行的钱。现金后来存进银行的，系统会认出来，不会重复算。公司答应了、还没发的钱，记"应得"。</p></div>
    <details class="card"><summary>本月拓店奖励规则（每月会变）</summary>
      <div class="grid2">
        <div><label for="rStart">超过几家开始奖励</label><input id="rStart" inputmode="numeric" value="${esc(rule['起'])}"></div>
        <div><label for="r1">每家奖励</label><input id="r1" inputmode="decimal" value="${esc(rule['一档'])}"></div>
        <div><label for="rLine">超过几家进高档</label><input id="rLine" inputmode="numeric" value="${esc(rule['二线'])}"></div>
        <div><label for="r2">高档每家</label><input id="r2" inputmode="decimal" value="${esc(rule['二档'])}"></div>
        <div><label for="rWh">批发商动销开的店每家</label><input id="rWh" inputmode="decimal" value="${esc(rule['批发'])}"></div>
        <div><label for="rCov">至少多少比例的店做过动销</label><input id="rCov" inputmode="decimal" value="${esc(rule['动销覆盖'])}"></div>
      </div>
      <p class="mute">批发商动销开的店在店卡里"怎么开的"选一下。算法：第 ${esc(+rule['起'] + 1)} 到 ${esc(rule['二线'])} 家每家 ${usd(rule['一档'])}，第 ${esc(+rule['二线'] + 1)} 家起自己开的每家 ${usd(rule['二档'])}，批发商动销开的只给 ${usd(rule['批发'])}。</p>
      <button id="rGo" style="width:100%">保存 ${esc(ms)} 的规则</button></details>
    <details class="card"><summary>算钱用的设置</summary>${setKeys.map(([k, l, ty]) => `<label for="set_${k}">${esc(l)}</label><input id="set_${k}" data-k="${esc(k)}" ${ty ? 'type="' + ty + '"' : ''} value="${esc(cfg(k))}">`).join('')}
      <p><button id="setGo" style="width:100%">保存设置</button></p></details>
    <p class="mute">提成是按简道云出货估的，具体以公司算的为准：提成只按归属权发，批发商赊销没正常流通的不算。</p>`;
  $('pay').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('删掉这一笔？')) return;
    const row = { 'ID': b.dataset.del, '删除': 1 };
    try { await send({ a: 'income', row }); applyLocal({ a: 'income', row }); cache(); renderPay(); toast('已删'); } catch (e) { toast('没删掉：' + e.message, 4000); }
  });
  $('iGo').onclick = async () => {
    const amt = parseFloat($('iAmt').value); if (!amt) return toast('金额要填');
    const row = { 'ID': uid(), '日期': $('iDate').value, '类型': $('iType').value, '金额': amt, '去向': $('iDir').value, '备注': $('iNote').value };
    $('iGo').disabled = true;
    try { const j = await send({ a: 'income', row }); applyLocal({ a: 'income', row }); cache(); renderPay(); toast(j.queued ? '没网，先存手机里了' : '记上了'); } catch (e) { toast('没存上：' + e.message, 4000); $('iGo').disabled = false; }
  };
  $('rGo').onclick = async () => {
    const all = pj(cfg('拓店规则')) || {};
    all[ms] = { '起': +$('rStart').value || 0, '一档': +$('r1').value || 0, '二线': +$('rLine').value || 0, '二档': +$('r2').value || 0, '批发': +$('rWh').value || 0, '动销覆盖': +$('rCov').value || 0 };
    const settings = { '拓店规则': JSON.stringify(all) };
    try { await send({ a: 'setting', settings }); applyLocal({ a: 'setting', settings }); cache(); renderPay(); toast('规则已保存'); } catch (e) { toast('没存上：' + e.message, 4000); }
  };
  $('setGo').onclick = async () => {
    const settings = {}; $('pay').querySelectorAll('[data-k]').forEach(i => settings[i.dataset.k] = i.value.trim());
    try { await send({ a: 'setting', settings }); applyLocal({ a: 'setting', settings }); cache(); renderAll(); toast('设置已保存'); } catch (e) { toast('没存上：' + e.message, 4000); }
  };
}

// ================= 切换 =================
function show(v) {
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === v));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  ['locate', 'addBtn', 'layerBtn'].forEach(id => $(id).style.display = v === 'map' ? 'grid' : 'none');
  if (v === 'map') setTimeout(() => map.invalidateSize(), 50);
  try { localStorage.setItem('pd_view', v); } catch (e) {}
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { closeSheet(); show(b.dataset.v); });
function renderAll() { renderChips(); drawMarkers(); renderToday(); renderList(); renderDash(); renderPay(); updBadge(); }
$('refresh').onclick = () => load();

// ================= 登录 =================
function showLogin(msg) { $('login').style.display = 'block'; $('lgApi').value = S.api; $('lgKey').value = S.key; $('lgErr').textContent = msg || ''; }
$('lgGo').onclick = async () => {
  S.api = $('lgApi').value.trim(); S.key = $('lgKey').value.trim();
  try { await apiGet(); localStorage.setItem('pd_api', S.api); localStorage.setItem('pd_key', S.key); $('login').style.display = 'none'; load(); }
  catch (e) { $('lgErr').textContent = '连不上：' + e.message; }
};

// ================= 启动 =================
try { const c = JSON.parse(localStorage.getItem('pd_cache') || 'null'); if (c) { S.stores = c.stores || []; S.visits = c.visits || []; S.sales = c.sales || []; S.promos = c.promos || []; S.income = c.income || []; S.bank = c.bank || []; S.settings = c.settings || {}; } } catch (e) {}
Q.get().forEach(applyLocal);
renderAll();
try { const v = new URLSearchParams(location.search).get('v') || ''; if (['today', 'list', 'dash', 'pay'].includes(v)) show(v); } catch (e) {}
if (!S.api || !S.key) showLogin(); else load(true);
setInterval(() => { if (!document.hidden && S.api && S.key) load(true); }, 120000);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.PD = { S, apiPost, load, send };
}

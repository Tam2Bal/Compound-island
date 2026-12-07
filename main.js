// Compound Island — game loop and interface. The economy lives in sim.js (tested by the balance bots);
// the 3D island lives in world.js. This file connects them and draws the designed screens.
import { createWorld } from './world.js';

const CI = window.CI;
const $ = id => document.getElementById(id);
const SAVE_KEY = 'compound-island-save-v1', PREF_KEY = 'compound-island-prefs-v1';
const DAY_SECONDS = 120;              // one game day = 2 minutes at 1×
const WAGE = 1;                       // Glim per worker per day at wage level 1.0 (same as sim.js)
const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_ICON = ['blossom', 'sun', 'leaf', 'snow'];
const GOOD_BAR = { fish: '#5aa7d8', wheat: '#e3b23c', flour: '#cbb894', bread: '#c98a4e', logs: '#9c6b45', planks: '#d6b07e' };
const ICONS = ['fish', 'wheat', 'flour', 'bread', 'logs', 'planks', 'glim', 'sprig', 'blossom', 'sun', 'leaf', 'snow'];
const PROD = ['fishing', 'farm', 'mill', 'bakery', 'woodcutter', 'sawmill'];
const src = n => `assets/${n}.png`;
const img = (n, s = 24) => `<img src="${src(n)}" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px;object-fit:contain;flex:none">`;
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmt1 = n => { const v = Math.round(n * 10) / 10; return (Math.abs(v) >= 100 ? Math.round(v) : v).toLocaleString('en-US'); };
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt1(Math.abs(n));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON_SVG = {
  close: '<path d="M7 7l10 10M17 7L7 17" stroke="C" stroke-width="2" stroke-linecap="round"/>',
  bulb: '<path d="M9 17h6M10 20h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" fill="none" stroke="C" stroke-width="1.8" stroke-linejoin="round"/>',
  ship: '<path d="M4 15h16l-2 4H6z" fill="none" stroke="C" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 4v10M12 5l6 8h-6" fill="none" stroke="C" stroke-width="1.8" stroke-linejoin="round"/>',
  happy: '<circle cx="12" cy="12" r="9" fill="none" stroke="C" stroke-width="2"/><path d="M8.5 14c1 1.5 2.2 2.2 3.5 2.2s2.5-.7 3.5-2.2" fill="none" stroke="C" stroke-width="2" stroke-linecap="round"/><circle cx="9" cy="10" r="1.2" fill="C"/><circle cx="15" cy="10" r="1.2" fill="C"/>',
  up: '<path d="M7 14l5-5 5 5" stroke="C" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  down: '<path d="M7 10l5 5 5-5" stroke="C" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
};
const line = (k, s = 20, c = '#2a2e3a') => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" style="flex:none">${ICON_SVG[k].replaceAll('C', c)}</svg>`;

// ------------------------------------------------------------------ boot
const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; } })();
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {} };
const icons = {};
await Promise.all(ICONS.map(n => new Promise(res => { const im = new Image(); im.onload = im.onerror = res; im.src = src(n); icons[n] = im; })));
await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]);
let world;
const coarse = matchMedia('(pointer: coarse)').matches;
try { world = createWorld($('world'), { icons, quality: prefs.quality || (coarse ? 'low' : 'high') }); }
catch (e) { const el = $('err'); el.style.display = 'flex'; el.textContent = 'This device could not start the 3D island (WebGL is not available). Try a recent version of Chrome, Edge, Safari or Firefox.'; $('loading').remove(); throw e; }

// ------------------------------------------------------------------ state
let st = loadSave() || CI.newGame('mistward-' + Date.now());
let speed = 0, lastSpeed = 1, acc = 0, running = false, modalOpen = false;
let placing = null, lockK = null, hoverK = null, lastBuiltK = null, selectedId = null, armDemolish = 0;
let seen = { day: st.day, season: st.season, report: st.lastReport, log: st.log[0] };
const TILES = Object.values(st.tiles);

function loadSave() { try { const s = localStorage.getItem(SAVE_KEY); if (!s) return null; const o = CI.load(s); return o && o.v === 1 && o.tiles && o.buildings ? o : null; } catch (e) { return null; } }
function save() { if (!running) return false; try { localStorage.setItem(SAVE_KEY, CI.save(st)); return true; } catch (e) { return false; } }
const hasSave = () => { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } };

// ------------------------------------------------------------------ static UI
const BNAME = t => CI.BUILDINGS[t].name;
function costHtml(type, size = 15) {
  const c = CI.BUILDINGS[type].cost;
  return Object.keys(c).map(k => { const have = k === 'glim' ? st.glim : st.stock[k] || 0; return `<span style="display:inline-flex;align-items:center;gap:2px" class="${have < c[k] ? 'no' : ''}">${img(k, size)}${c[k]}</span>`; }).join(' ');
}
$('goods').innerHTML = CI.GOOD_KEYS.map(g => `<div class="good glass" data-tip="good:${g}" id="g_${g}"><div class="row">${img(g, 26)}<span class="n">${CI.GOODS[g].name}</span><span class="v">0</span></div><div class="bar"><i style="background:${GOOD_BAR[g]};width:0"></i></div></div>`).join('');
$('cards').innerHTML = CI.BUILD_ORDER.map(t => `<button type="button" class="card" data-type="${t}" data-tip="card:${t}" aria-label="${BNAME(t)}"><div class="im"><img src="${world.thumbnail(t)}" alt=""></div><span class="nm">${BNAME(t)}</span><span class="cost"></span></button>`).join('');
for (const el of document.querySelectorAll('.card')) el.addEventListener('click', () => { if (placing === el.dataset.type) exitPlace(); else enterPlace(el.dataset.type); });
for (const el of document.querySelectorAll('[data-speed]')) el.addEventListener('click', () => setSpeed(+el.dataset.speed));
$('menuBtn').addEventListener('click', () => openMenu());

// ------------------------------------------------------------------ rendering
let shownGlim = st.glim;
function renderTop() {
  $('vPop').textContent = `${Math.floor(st.pop)} / ${CI.housing(st)}`;
  const h = Math.round(st.happy); $('vHappy').textContent = h;
  const col = h >= 60 ? '#c98a1e' : h >= 42 ? '#a9661a' : '#c2453b';
  for (const el of $('happyIc').querySelectorAll('circle,path')) { if (el.getAttribute('fill') !== 'none') el.setAttribute('fill', col); else el.setAttribute('stroke', col); }
  $('happyMouth').setAttribute('d', h >= 42 ? 'M8.5 14c1 1.5 2.2 2.2 3.5 2.2s2.5-.7 3.5-2.2' : 'M8.5 16.2c1-1.5 2.2-2.2 3.5-2.2s2.5.7 3.5 2.2');
  const need = Math.max(1, st.pop * 0.5), stockFood = st.stock.fish + 2 * st.stock.bread, days = stockFood / need, net = CI.netFoodPerDay(st);
  $('vFood').textContent = days >= 99 ? '99+ days' : `${fmt1(days)} day${Math.abs(days - 1) < 0.05 ? '' : 's'}`;
  const fd = $('vFoodD'); fd.textContent = st.yesterday ? `${sign(net)}/day` : ''; fd.style.color = net >= 0 ? 'var(--good)' : 'var(--bad)';
  $('vSeason').textContent = CI.SEASONS[st.season]; $('seasonIc').src = src(SEASON_ICON[st.season]);
  renderClock();
  for (const el of document.querySelectorAll('[data-speed]')) { const on = +el.dataset.speed === speed; el.classList.toggle('on', on); el.classList.toggle('paused', on && speed === 0); el.setAttribute('aria-pressed', on); }
}
function renderClock() {
  const f = ((st.tick % CI.TICKS_PER_DAY) + acc) / CI.TICKS_PER_DAY;
  const tod = f < 0.8 ? 0.22 + f / 0.8 * 0.6 : (0.82 + (f - 0.8) / 0.2 * 0.4) % 1;
  const mins = Math.floor(tod * 24 * 60 / 15) * 15, hh = String(Math.floor(mins / 60)).padStart(2, '0'), mm = String(mins % 60).padStart(2, '0');
  $('vDay').textContent = `Day ${((st.day - 1) % CI.DAYS_PER_SEASON) + 1} of ${CI.DAYS_PER_SEASON} · ${hh}:${mm}`;
}
function renderGoods() {
  const cap = CI.storageCap(st);
  for (const g of CI.GOOD_KEYS) { const el = $('g_' + g), v = st.stock[g]; el.querySelector('.v').textContent = fmt(Math.floor(v)); el.querySelector('i').style.width = clamp(v / cap * 100, 0, 100) + '%'; el.classList.toggle('full', v >= cap - 0.5); }
}
function renderTray() {
  for (const el of document.querySelectorAll('.card')) { const t = el.dataset.type; el.querySelector('.cost').innerHTML = costHtml(t); el.classList.toggle('poor', !CI.canAfford(st, t)); el.classList.toggle('sel', placing === t); el.setAttribute('aria-pressed', placing === t); }
}
function renderStatus() {
  const out = [];
  st.ships.forEach((s, i) => {
    if (s.state === 'home' || !s.trip) return;
    const tr = s.trip, travel = tr.returnAt - tr.arriveAt, clan = CI.CLANS[tr.clan].name;
    const now = st.tick + acc, left = s.state === 'out' ? tr.arriveAt - now : tr.returnAt - now, total = travel;
    const k = clamp(1 - left / total, 0, 1); const hrs = Math.max(1, Math.round(left / CI.TICKS_PER_DAY * 24));
    const load = Object.entries(tr.sell || {}).map(([g, q]) => `${q} ${g}`).join(', ') || 'empty hold';
    out.push(`<div class="stat glass" data-open="map" style="cursor:pointer"><span class="ic" style="background:rgba(95,207,214,0.28)">${line('ship', 20, '#1f6f8a')}</span><div style="flex:1;min-width:0"><div class="t">${s.state === 'out' ? 'Ship to the ' + clan : 'Ship back from the ' + clan}</div><div class="s">${s.state === 'out' ? esc(load) + ' · arrives' : 'home'} in ${hrs} h</div><div class="pbar"><i style="width:${k * 100}%"></i></div></div></div>`);
  });
  const c = st.contract;
  if (c && !c.accepted) out.push(`<div class="stat glass" data-open="market" style="cursor:pointer;background:rgba(255,240,205,0.9)">${img(c.good, 34)}<div style="flex:1"><div class="t">The Reed Weavers offer a contract</div><div class="s">${c.qty} ${c.good} a season at ${fmt1(c.price)} · tap to review</div></div></div>`);
  if (c && c.accepted) out.push(`<div class="stat glass">${img(c.good, 34)}<div style="flex:1"><div class="t">Reed Weavers contract</div><div class="s">${c.delivered} of ${c.qty} ${c.good} this season · ${c.seasonsLeft} season${c.seasonsLeft > 1 ? 's' : ''} left</div></div></div>`);
  if (!st.goalDone) { const G = st.goals; const row = (ok, t) => `<div style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;color:${ok ? 'var(--good)' : 'var(--ink)'}"><span style="width:18px;height:18px;flex:none;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;${ok ? 'background:var(--good);color:#fff' : 'border:2px solid var(--line)'}">${ok ? '✓' : ''}</span>${t}</div>`;
    out.push(`<div class="stat glass chapter" style="flex-direction:column;align-items:stretch;gap:7px"><div class="lab">Chapter 1 · A harbour of our own</div>${row(G.food, 'Feed the island for 3 days in a row')}${row(G.pop50, `Reach 50 Sprigs <span style="color:var(--soft)">(${Math.floor(st.pop)})</span>`)}${row(G.profit, 'Make a profit from a trade trip')}</div>`); }
  const html = out.join(''); if ($('status')._h !== html) { $('status').innerHTML = html; $('status')._h = html; for (const el of $('status').querySelectorAll('[data-open]')) el.onclick = () => el.dataset.open === 'map' ? openMap() : openScreen('market', 'reed'); }
}
function refresh() { renderTop(); renderGoods(); renderTray(); renderStatus(); renderNav(); if (selectedId != null) renderInspector(); if (placing) renderPlaceCard(true);
  if (mapOn && $('mapCards')) { $('mapCards').innerHTML = CLAN_IDS.map(clanCard).join(''); renderPlanner(); } if (screenOn) renderScreen(); }

// ------------------------------------------------------------------ inspector
function bById(id) { return st.buildings.find(b => b.id === id); }
function select(id) {
  selectedId = id; armDemolish = 0; world.setSelected(id); $('right').classList.toggle('shift', id != null); document.body.classList.toggle('inspecting', id != null);
  if (id == null) { $('inspector').classList.add('hidden'); return; }
  $('inspector').classList.remove('hidden'); $('inspector').style.animation = 'none'; void $('inspector').offsetWidth; $('inspector').style.animation = ''; renderInspector();
}
function renderInspector() {
  const b = bById(selectedId); const el = $('inspector');
  if (!b) { select(null); return; }
  const def = CI.BUILDINGS[b.type], g = def.out ? Object.keys(def.out)[0] : null;
  const tEff = CI.terrainEff(st, b.type, b.q, b.r, b.id), reach = CI.inReach(st, b.q, b.r), reachF = g ? (reach ? 1 : 0.6) : 1;
  const winterF = st.season === 3 ? (b.type === 'farm' ? 0.6 : b.type === 'fishing' ? 0.7 : 1) : 1;
  const potF = tEff * reachF * winterF, eff = b.eff || 0;
  let chip, chipCol;
  if (!b.done) { chip = `Building · ${Math.round(clamp((CI.TICKS_PER_DAY - b.buildLeft + acc) / CI.TICKS_PER_DAY, 0, 1) * 100)}%`; chipCol = 'var(--accent)'; }
  else if (b.paused) { chip = 'Paused'; chipCol = 'var(--soft)'; }
  else if (g) { if (eff >= potF * 0.95 && eff > 0) { chip = '✓ Full speed'; chipCol = 'var(--good)'; } else if (eff > 0.01) { chip = 'Slowed · ' + ((b.why || [])[0] || 'not fully staffed'); chipCol = 'var(--warn)'; } else { chip = 'Stopped · ' + ((b.why || [])[0] || 'no workers'); chipCol = 'var(--bad)'; } }
  else if (def.workers && b.assigned < def.workers) { chip = `Understaffed · ${b.assigned}/${def.workers}`; chipCol = 'var(--warn)'; }
  else { chip = b.type === 'house' ? '✓ Lived in' : '✓ Working'; chipCol = 'var(--good)'; }
  const chips = [];
  const c = (t, bg, fg) => `<span class="chip" style="background:${bg};color:${fg}">${t}</span>`;
  const t = st.tiles[CI.key(b.q, b.r)];
  if (b.type === 'mill') chips.push(tEff > 1 ? c('River bonus ×1.25', 'rgba(53,114,192,0.12)', 'var(--accent)') : c('No river · ×1.00', 'rgba(42,46,58,0.07)', 'var(--soft)'));
  if (b.type === 'farm') chips.push(c(`Soil ×${t.fert.toFixed(2)}`, tEff >= 1 ? 'rgba(38,128,78,0.12)' : 'rgba(169,102,26,0.12)', tEff >= 1 ? 'var(--good)' : 'var(--warn)'));
  if (b.type === 'woodcutter') chips.push(c(`Forest around ×${tEff.toFixed(2)}`, tEff >= 1 ? 'rgba(38,128,78,0.12)' : 'rgba(169,102,26,0.12)', tEff >= 1 ? 'var(--good)' : 'var(--warn)'));
  if (b.type === 'fishing') chips.push(tEff < 1 ? c(`Shared waters ×${tEff.toFixed(2)}`, 'rgba(169,102,26,0.12)', 'var(--warn)') : c('Own fishing waters', 'rgba(53,114,192,0.12)', 'var(--accent)'));
  if (g) chips.push(reach ? c('In warehouse reach', 'rgba(38,128,78,0.12)', 'var(--good)') : c('Outside reach · ×0.60', 'rgba(194,69,59,0.12)', 'var(--bad)'));
  if (winterF < 1) chips.push(c(`Winter ×${winterF.toFixed(1)}`, 'rgba(53,114,192,0.12)', 'var(--accent)'));
  let mid = '';
  if (g) {
    const actual = def.out[g] * eff, cap = def.out[g] * potF;
    mid += `<div><div style="display:flex;justify-content:space-between;align-items:baseline"><span class="lab">Output</span><span class="num" style="font-size:18px">${fmt1(actual)} ${g} / day</span></div>
      <div class="obar" style="margin-top:8px"><i style="width:${cap > 0 ? clamp(actual / cap, 0, 1) * 100 : 0}%"></i></div>
      <div class="kv" style="margin-top:6px"><span>At full staff here</span><span>${fmt1(cap)} / day</span></div>
      <div class="chips" style="margin-top:8px">${chips.join('')}</div></div>`;
    if (def.inp) { const ig = Object.keys(def.inp)[0];
      mid += `<div class="chain">${img(ig, 34)}<div>${fmt1(def.inp[ig] * eff)} ${ig}<small>${fmt(st.stock[ig])} in store</small></div><span class="arr">→</span>${img(g, 34)}<div>${fmt1(actual)} ${g}<small>${fmt(st.stock[g])} in store</small></div></div>`; }
    else mid += `<div class="chain">${img(g, 34)}<div>${fmt1(actual)} ${g} a day<small>to the warehouse</small></div><span class="arr">→</span><div style="text-align:right">${fmt(st.stock[g])} in store<small>room for ${fmt(CI.storageCap(st))}</small></div></div>`;
  } else if (b.type === 'house') {
    mid += `<div class="kv"><span>Room for</span><span>5 Sprigs</span></div><div class="kv"><span>Village</span><span>${Math.floor(st.pop)} Sprigs in ${CI.housing(st)} homes</span></div>`;
    if (chips.length) mid += `<div class="chips">${chips.join('')}</div>`;
  } else if (b.type === 'warehouse') {
    const inR = st.buildings.filter(o => o.id !== b.id && CI.BUILDINGS[o.type].out && CI.hexDist(o, b) <= def.reach).length;
    mid += `<div class="kv"><span>Storage</span><span>+${def.storage} of every good</span></div><div class="kv"><span>Reach</span><span>${def.reach} hexes · ${inR} workplace${inR === 1 ? '' : 's'}</span></div><div class="kv"><span>Island storage</span><span>${fmt(CI.storageCap(st))} per good</span></div>`;
  } else if (b.type === 'dock') {
    const sh = st.ships.find(s => s.dock === b.id);
    mid += `<div class="kv"><span>Trade ship</span><span>${!sh ? (b.done ? '—' : 'arrives when built') : sh.state === 'home' ? 'In port' : sh.state === 'out' ? 'Sailing to the ' + CI.CLANS[sh.trip.clan].name : 'Coming home'}</span></div><div class="kv"><span>Cargo</span><span>${CI.SHIP_CAPACITY} goods</span></div>`;
  }
  let workers = '';
  if (def.workers) {
    workers = `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><span class="lab">Workers ${b.assigned || 0} / ${def.workers}</span><div class="workers">${Array.from({ length: def.workers }, (_, i) => i < (b.assigned || 0) ? `<span>${img('sprig', 24)}</span>` : '<span class="empty"></span>').join('')}</div></div>
      <div><div class="lab" style="margin-bottom:6px">Priority</div><div class="seg" role="group" aria-label="Priority">${['Low', 'Normal', 'High'].map((n, i) => `<button type="button" data-prio="${i}" class="${b.prio === i ? 'on' : ''}" aria-pressed="${b.prio === i}">${n}</button>`).join('')}</div></div>`;
  }
  const running = def.upkeep + (b.assigned || 0) * WAGE * st.wageLevel;
  const built = b.builtAt ? `Built ${CI.SEASONS[b.builtAt.season].toLowerCase()}, year ${b.builtAt.year}` : b.done ? 'Founding building' : 'Under construction';
  const armed = armDemolish > performance.now();
  const refund = Math.round((def.cost.glim || 0) * 0.25);
  el.innerHTML = `<div class="hero"><img src="${world.thumbnail(b.type, 720, 340)}" alt=""><button type="button" class="x glass" aria-label="Close">${line('close', 18)}</button><span class="chipst" style="background:${chipCol}">${esc(chip)}</span></div>
    <div class="body"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px"><h2>${BNAME(b.type)}</h2><span style="font-size:12px;font-weight:800;color:var(--soft)">${built}</span></div>
    ${mid}${workers}
    <div class="kv" style="padding-top:10px;border-top:1px solid var(--line)"><span>Running cost</span><span>${img('glim', 16)}${fmt1(running)} / day</span></div>
    <div style="display:flex;gap:8px">${def.workers ? `<button type="button" class="btn ghost" data-act="pause" style="flex:1">${b.paused ? 'Resume' : 'Pause'}</button>` : ''}<button type="button" class="btn ghost danger ${armed ? 'arm' : ''}" data-act="demolish" style="flex:1">${armed ? `Confirm · +${refund}` : 'Demolish'}</button></div></div>`;
  el.querySelector('.x').onclick = () => select(null);
  for (const p of el.querySelectorAll('[data-prio]')) p.onclick = () => { CI.setPrio(st, b.id, +p.dataset.prio); renderInspector(); };
  const pz = el.querySelector('[data-act="pause"]'); if (pz) pz.onclick = () => { CI.setPaused(st, b.id, !b.paused); renderInspector(); };
  el.querySelector('[data-act="demolish"]').onclick = () => {
    if (armDemolish > performance.now()) { const r = CI.demolish(st, b.id); if (!r.ok) note(r.why || 'Cannot demolish this now.', 'warn'); select(null); refresh(); }
    else { armDemolish = performance.now() + 3000; renderInspector(); setTimeout(() => { if (selectedId === b.id) renderInspector(); }, 3050); }
  };
}

// ------------------------------------------------------------------ placement
const needsReach = t => !!CI.BUILDINGS[t].out;
function effOf(type, q, r) { return Math.round(CI.terrainEff(st, type, q, r) * (needsReach(type) ? (CI.inReach(st, q, r) ? 1 : 0.6) : 1) * 20) * 5; }
function computeEffs(type) { const m = new Map(); for (const t of TILES) if (t.t !== 'sea' && !CI.canPlace(st, type, t.q, t.r)) m.set(CI.key(t.q, t.r), effOf(type, t.q, t.r)); return m; }
const LEGEND = {
  mill: [[125, 'River bonus'], [100, 'Normal'], [60, 'Outside warehouse reach']],
  farm: [[120, 'Rich soil'], [100, 'Good soil'], [80, 'Poor soil'], [60, 'Outside reach or very poor soil']],
  woodcutter: [[120, 'Dense forest'], [100, 'Forest'], [75, 'Thin forest'], [60, 'Outside reach']],
  fishing: [[100, 'Own fishing waters'], [75, 'Shared with nearby huts'], [60, 'Crowded or outside reach']],
  bakery: [[100, 'Normal'], [60, 'Outside warehouse reach']], sawmill: [[100, 'Normal'], [60, 'Outside warehouse reach']],
};
const bucket = e => e >= 115 ? 0 : e >= 95 ? 1 : e >= 70 ? 2 : 3;
let effs = new Map();
function enterPlace(type) {
  if (!running) return;
  if (!CI.canAfford(st, type)) { note(`Not enough for a ${BNAME(type).toLowerCase()}: it costs ${Object.entries(CI.BUILDINGS[type].cost).map(([k, v]) => v + ' ' + k).join(' and ')}.`, 'warn'); const el = document.querySelector(`.card[data-type="${type}"]`); el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 280 }); return; }
  placing = type; lockK = null; hoverK = null; lastBuiltK = null; select(null);
  effs = computeEffs(type); world.setPlacement(type, effs);
  document.body.classList.add('placing'); $('tray').classList.add('raised'); $('top').classList.add('dim'); $('goods').classList.add('dim'); $('right').classList.add('hidden');
  $('trayLab').textContent = 'Placing a ' + BNAME(type).toLowerCase();
  const present = new Set([...effs.values()].map(bucket));
  const rows = (LEGEND[type] || [[100, 'You can build here']]).filter(([e]) => present.has(bucket(e)));
  $('legend').innerHTML = `<div class="lab">Placing a ${BNAME(type).toLowerCase()}</div>` + rows.map(([e, txt]) => `<div class="it"><span class="badge" style="background:${world.effColor(e)}">${e}%</span>${txt}</div>`).join('') + (effs.size ? '' : '<div class="it" style="color:var(--bad)">No free spot fits this building.</div>');
  $('legend').classList.remove('hidden');
  renderTray(); renderPlaceCard();
}
function exitPlace() {
  placing = null; lockK = null; world.clearPlacement();
  document.body.classList.remove('placing'); $('tray').classList.remove('raised'); $('top').classList.remove('dim'); $('goods').classList.remove('dim'); $('right').classList.remove('hidden');
  $('legend').classList.add('hidden'); $('placeCard').classList.add('hidden'); renderTray();
}
function placeInfo(type, k) {
  const t = st.tiles[k], def = CI.BUILDINGS[type]; const why = CI.canPlace(st, type, t.q, t.r);
  const rows = []; const tEff = why ? 1 : CI.terrainEff(st, type, t.q, t.r); const reach = CI.inReach(st, t.q, t.r);
  if (type === 'mill') rows.push([tEff > 1 ? 'Next to the river' : 'No river nearby', `×${tEff.toFixed(2)}`, tEff > 1 ? 'var(--good)' : '']);
  if (type === 'farm') rows.push(['Soil quality', `×${t.fert.toFixed(2)}`, t.fert >= 1 ? 'var(--good)' : 'var(--warn)']);
  if (type === 'woodcutter') rows.push(['Forest around', `×${tEff.toFixed(2)}`, tEff >= 1 ? 'var(--good)' : 'var(--warn)']);
  if (type === 'fishing') { const n = st.buildings.filter(b => b.type === 'fishing' && CI.hexDist(b, t) <= 2).length; rows.push([n ? `Shares the fish with ${n} hut${n > 1 ? 's' : ''}` : 'Fishing waters to itself', `×${tEff.toFixed(2)}`, n ? 'var(--warn)' : 'var(--good)']); }
  if (needsReach(type)) rows.push(['Warehouse reach', reach ? 'In reach' : 'Outside · ×0.60', reach ? 'var(--good)' : 'var(--bad)']);
  if (type === 'mill') { const farms = st.buildings.filter(b => b.type === 'farm' && CI.hexDist(b, t) <= 3).length; rows.push(['Wheat farms nearby', `${farms} within 3 hexes`, '']); }
  if (type === 'house') rows.push(['Room for', '5 Sprigs', '']);
  if (type === 'warehouse') { const n = st.buildings.filter(b => needsReach(b.type) && !CI.inReach(st, b.q, b.r) && CI.hexDist(b, t) <= def.reach).length; rows.push(['Storage', `+${def.storage} each good`, '']); rows.push(['Brings into reach', `${n} workplace${n === 1 ? '' : 's'}`, n ? 'var(--good)' : '']); }
  if (type === 'dock') rows.push(['Comes with', `a ship · ${CI.SHIP_CAPACITY} cargo`, '']);
  const g = def.out ? Object.keys(def.out)[0] : null; const eff = why ? 0 : effOf(type, t.q, t.r);
  if (g) rows.push(['Output at full staff', `${img(g, 18)} ${fmt1(def.out[g] * eff / 100)} / day`, 'mut']);
  if (def.workers) rows.push(['Jobs', `${def.workers} Sprigs`, 'mut']);
  return { why, eff, rows, g };
}
function renderPlaceCard(contentOnly) {
  const card = $('placeCard'); const k = lockK || hoverK;
  if (!placing || !k) { card.classList.add('hidden'); return; }
  const info = placeInfo(placing, k); const afford = CI.canAfford(st, placing); const touch = !!lockK;
  const html = `<div class="hd"><h3>${BNAME(placing)} here</h3>${!info.why && info.g ? `<span class="badge" style="height:28px;font-size:15px;padding:0 12px;background:${world.effColor(info.eff)}">${info.eff}%</span>` : ''}</div>
    ${info.why ? `<div class="why">${esc(info.why)}</div>` : `<div class="rows">${info.rows.map(([a, b, cl]) => `<div class="${cl === 'mut' ? 'mut' : ''}"><span>${a}</span><span style="display:inline-flex;align-items:center;gap:4px;${cl && cl !== 'mut' ? 'color:' + cl : ''}">${b}</span></div>`).join('')}</div>`}
    ${touch ? `<div style="display:flex;gap:8px"><button type="button" class="btn" id="pcPlace" style="flex:1" ${info.why || !afford ? 'disabled' : ''}>Place · ${costHtml(placing, 16)}</button><button type="button" class="btn ghost" id="pcCancel">Cancel</button></div>`
      : `<div class="foot"><span style="display:inline-flex;gap:6px;align-items:center">${costHtml(placing, 16)}</span><span>${info.why ? '' : afford ? 'Click to place' : '<span style="color:var(--bad)">Not enough materials</span>'}</span></div>`}`;
  if (card._h !== html) { card.innerHTML = html; card._h = html;
    if (touch) { $('pcPlace').onclick = () => doBuild(lockK); $('pcCancel').onclick = () => { lockK = null; world.setGhost(null); renderPlaceCard(); }; } }
  card.classList.toggle('locked', touch); card.classList.remove('hidden');
  if (!contentOnly) positionPlaceCard();
}
function positionPlaceCard() {
  const k = lockK || hoverK, card = $('placeCard'); if (!placing || !k || card.classList.contains('hidden')) return;
  const t = st.tiles[k], p = world.project(t.q, t.r, 0.9); const w = 300, h = card.offsetHeight || 220;
  let x = p.x + 60, y = p.y - h / 2 - 40;
  if (x + w > innerWidth - 16) x = p.x - 60 - w;
  y = clamp(y, 140, innerHeight - h - 150);
  if (innerWidth - x - w < 270 && y < 300) y = 300; // keep clear of the legend
  card.style.left = x + 'px'; card.style.top = y + 'px';
}
function doBuild(k) {
  if (!placing || !k) return;
  const t = st.tiles[k]; const type = placing; const r = CI.build(st, type, t.q, t.r);
  if (!r.ok) { note(r.why, 'warn'); return; }
  const b = bById(r.id); if (b) b.builtAt = { day: st.day, season: st.season, year: st.year };
  lastBuiltK = k; lockK = null; hoverK = null; world.setGhost(null);
  if (CI.canAfford(st, type)) { effs = computeEffs(type); world.setPlacement(type, effs); renderPlaceCard(); }
  else { exitPlace(); note(`${BNAME(type)} placed. Not enough materials for another one.`); }
  refresh();
}

// ------------------------------------------------------------------ input on the 3D world
const canvas = world.canvas; let down = null, moveQueued = null;
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, b: e.button, type: e.pointerType }; hideTip(); });
canvas.addEventListener('pointerup', e => {
  if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6; const d = down; down = null;
  if (moved || !running || modalOpen) return;
  if (d.b === 2) { if (placing) exitPlace(); else select(null); return; }
  if (d.b !== 0) return;
  const hit = world.pick(e.clientX, e.clientY);
  if (placing) {
    if (!hit) return; const k = hit.k; const valid = effs.has(k) && CI.canAfford(st, placing);
    if (d.type === 'mouse') { if (valid) doBuild(k); else { hoverK = k; renderPlaceCard(); const c = $('placeCard'); c.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 }); } }
    else { lockK = k; hoverK = k; world.setGhost(k, valid); renderPlaceCard(); }
    return;
  }
  if (hit && hit.bid != null) select(hit.bid); else select(null);
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; moveQueued = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerleave', () => { moveQueued = null; if (placing && !lockK) { hoverK = null; world.setGhost(null); renderPlaceCard(); } world.setHover(null); canvas.style.cursor = ''; });
function handleHover() {
  if (!moveQueued || !running || modalOpen) return; const m = moveQueued; moveQueued = null;
  if (down && Math.hypot(m.x - down.x, m.y - down.y) > 6) return; // dragging the camera
  const hit = world.pick(m.x, m.y); const k = hit ? hit.k : null;
  if (placing) {
    if (lockK) return;
    if (k === lastBuiltK) return; lastBuiltK = null;
    if (k !== hoverK) { hoverK = k; world.setGhost(k, !!k && effs.has(k) && CI.canAfford(st, placing)); renderPlaceCard(); }
    canvas.style.cursor = k && effs.has(k) ? 'pointer' : '';
    return;
  }
  const bk = hit && hit.bid != null ? hit.k : null; world.setHover(bk); canvas.style.cursor = bk ? 'pointer' : '';
}

// ------------------------------------------------------------------ notes, hints, tooltips
function note(text, cls = '') {
  const el = document.createElement('div'); el.className = 'note glass ' + cls; el.innerHTML = `<span class="dot"></span><span>${esc(text)}</span>`;
  const box = $('notes'); box.prepend(el); while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 420); }, 5200);
}
const hintQ = []; let hintT = 0, hintShown = false;
function showNextHint() {
  if (hintShown || !hintQ.length || modalOpen) return; const h = hintQ.shift(); hintShown = true; hintT = 16;
  const i = h.text.indexOf(':'); const title = i > 0 && i < 34 ? h.text.slice(0, i) : 'Tip', body0 = i > 0 && i < 34 ? h.text.slice(i + 1).trim() : h.text, body = body0.charAt(0).toUpperCase() + body0.slice(1);
  const el = $('hint'); el.innerHTML = `<span class="bulb">${line('bulb', 20, '#9a6512')}</span><div class="tx"><b>${esc(title)}</b><br>${esc(body)}</div><button type="button" class="hx" aria-label="Dismiss">${line('close', 14)}</button>`;
  el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  el.querySelector('.hx').onclick = closeHint;
}
function closeHint() { $('hint').classList.add('hidden'); hintShown = false; hintT = 1.2; }
const tip = $('tip'); let tipEl = null;
document.addEventListener('pointerover', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el === tipEl) return; tipEl = el; if (!el || e.pointerType !== 'mouse') { hideTip(); return; } showTip(el); });
function hideTip() { tip.classList.add('hidden'); tipEl = null; }
function showTip(el) {
  const html = tipHtml(el.dataset.tip); if (!html) { tip.classList.add('hidden'); return; }
  tip.innerHTML = html; tip.classList.remove('hidden');
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  let x = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8), y = r.bottom + 10; if (y + h > innerHeight - 8) y = r.top - h - 10;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
const R = (a, b, cl = '') => `<div class="r"><span>${a}</span><span class="${cl}">${b}</span></div>`;
function tipHtml(key) {
  if (!st) return '';
  const y = st.yesterday;
  if (key.startsWith('k:')) return esc(key.slice(2));
  if (key === 'glim') { if (!y) return '<b>Glim</b><br>Your treasury. Taxes come in every evening; wages and upkeep go out.';
    const net = y.tax - y.wages - y.upkeep;
    return `<b>Glim · yesterday</b>${R('Taxes', '+' + fmt1(y.tax), 'pos')}${R('Wages', '−' + fmt1(y.wages), 'neg')}${R('Upkeep', '−' + fmt1(y.upkeep), 'neg')}<hr>${R('Net', sign(net), net >= 0 ? 'pos' : 'neg')}${st.loan ? R('Loan', fmt(st.loan) + ' (5%/season)', 'mut') : ''}`; }
  if (key === 'sprigs') { const lab = CI.labour(st), emp = y ? y.employed : 0;
    return `<b>Sprigs</b>${R('Living here', Math.floor(st.pop))}${R('Homes for', CI.housing(st))}${R('Can work (60%)', lab)}${R('Employed', emp)}${R('Without a job', Math.max(0, lab - emp), lab - emp > 0 ? 'neg' : '')}<hr><span class="mut">Sprigs move in when happiness is 60+, there is food for 2 days and a free home.</span>`; }
  if (key === 'happy') { const p = st.happyParts; if (!p) return '<b>Happiness</b><br>Food, bread, jobs, taxes, wages and homes all count.';
    const names = { food: 'Hunger', bread: 'Bread on the table', jobs: 'Unemployment', tax: 'Taxes', wages: 'Wages', housing: 'Crowded homes', unpaid: 'Unpaid wages', winter: 'Winter' };
    return `<b>Happiness ${Math.round(st.happy)} → ${Math.round(p.target)}</b>${R('Base', '55')}${Object.keys(names).filter(k => Math.abs(p[k]) >= 0.5).map(k => R(names[k], sign(p[k]), p[k] > 0 ? 'pos' : 'neg')).join('')}<hr><span class="mut">Above 60 the village grows. Below 42 Sprigs start to leave.</span>`; }
  if (key === 'food') { const need = st.pop * 0.5; const made = y ? (y.produced.fish || 0) + 2 * (y.produced.bread || 0) : 0;
    return `<b>Food</b>${R('Eaten per day', fmt1(need))}${R('Made yesterday', fmt1(made), made >= need ? 'pos' : 'neg')}${R('Fish in store', fmt(st.stock.fish) + ' (1 meal each)')}${R('Bread in store', fmt(st.stock.bread) + ' (2 meals each)')}<hr><span class="mut">Bread feeds twice as many Sprigs as fish and makes them happier.</span>`; }
  if (key === 'season') { const left = CI.DAYS_PER_SEASON - ((st.day - 1) % CI.DAYS_PER_SEASON);
    return `<b>${CI.SEASONS[st.season]}, year ${st.year}</b><br>${left} day${left > 1 ? 's' : ''} until ${CI.SEASONS[(st.season + 1) % 4].toLowerCase()}.${st.season === 2 ? '<hr><span class="neg">Winter is next: farms −40%, fishing −30%. Store food now.</span>' : st.season === 3 ? '<hr><span class="neg">Winter: farms −40%, fishing −30%.</span>' : ''}`; }
  if (key.startsWith('good:')) { const g = key.slice(5); const cap = CI.storageCap(st);
    return `<b>${CI.GOODS[g].name}</b>${R('In store', `${fmt(st.stock[g])} / ${fmt(cap)}`, st.stock[g] >= cap - 0.5 ? 'neg' : '')}${y ? R('Made yesterday', fmt1(y.produced[g] || 0)) + R('Used yesterday', fmt1(y.consumed[g] || 0)) : ''}${st.stock[g] >= cap - 0.5 ? '<hr><span class="neg">Storage is full: production of this good stops. Build a warehouse or sell some.</span>' : ''}`; }
  if (key.startsWith('card:')) { const t = key.slice(5), d = CI.BUILDINGS[t];
    return `<b>${d.name}</b><br>${esc(d.desc)}<hr>${R('Cost', Object.entries(d.cost).map(([k, v]) => v + ' ' + k).join(' + '))}${d.workers ? R('Jobs', d.workers) : ''}${R('Upkeep', d.upkeep + ' Glim / day')}`; }
  return '';
}

// ------------------------------------------------------------------ season report
function lessonTitle(s) {
  const t = s.toLowerCase();
  if (t.includes('supply and demand')) return 'Supply and demand.'; if (t.includes('hungry')) return 'Food comes first.'; if (t.includes('interest')) return 'Interest.';
  if (t.includes('job')) return 'Unemployment.'; if (t.includes('chain')) return 'Value chain.'; if (t.includes('tax')) return 'The tax trade-off.'; if (t.includes('profit')) return 'Profit.'; return 'Investing.';
}
function showReport(r) {
  openModal();
  const good = r.net > 0, building = !good && (r.expenseParts.construction || 0) >= -r.net;
  const title = good ? 'A good season, Keeper' : building ? 'A season of building, Keeper' : 'A lean season, Keeper';
  const inc = [['Taxes', r.incomeParts.tax, 'var(--grass)'], ['Trade', r.incomeParts.trade, 'var(--sea)'], ['Contract', r.incomeParts.contract, 'var(--glim)']].filter(x => x[1] > 0.5 || x[0] === 'Taxes');
  const exp = [['Wages', r.expenseParts.wages], ['Upkeep', r.expenseParts.upkeep], ['Building', r.expenseParts.construction], ['Interest', r.expenseParts.interest], ['Buying', r.expenseParts.trade], ['Fees', r.expenseParts.fees]].filter(x => x[1] > 0.5);
  const mx = Math.max(1, ...inc.map(x => x[1]), ...exp.map(x => x[1]));
  const bar = (l, v, col, s) => `<div class="hbar"><span>${l}</span><div class="tr"><i data-w="${v / mx * 100}" style="background:${col}"></i></div><span>${s}${fmt(v)}</span></div>`;
  const goods = CI.GOOD_KEYS.filter(g => (r.produced[g] || 0) + (r.consumed[g] || 0) + (r.sold[g] || 0) > 0.5);
  const priceRow = g => `<div class="r" style="grid-template-columns:34px 1fr 78px 78px">${img(g, 30)}<span>${CI.GOODS[g].name}</span>${['reed', 'herons'].map(c => { const p = r.prices[c] && r.prices[c][g]; if (!p) return '<span>—</span>'; const v = Math.round((p.to / p.from - 1) * 100); const col = v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--soft)';
    return `<span style="display:inline-flex;justify-content:flex-end;align-items:center;gap:2px;color:${col}">${v ? line(v > 0 ? 'up' : 'down', 14, v > 0 ? '#26804e' : '#c2453b') : ''}${v > 0 ? '+' : ''}${v}%</span>`; }).join('')}</div>`;
  const dPop = Math.round(r.popTo - r.popFrom);
  $('modal').innerHTML = `<section class="sheet" role="dialog" aria-label="Season report">
    <div class="rep-head ${good ? '' : 'lean'}"><div><div class="lab" style="color:#6a4a1c">${r.season} · Year ${r.year} · Season report</div><h1>${title}</h1></div>
      <div style="text-align:right"><div class="big" style="color:${good ? '#1e6b41' : '#8a3f2f'}">${img('glim', 52)}<span id="repNet">${r.net >= 0 ? '+' : '−'}0</span></div><div style="font-size:13px;font-weight:800;color:#6a4a1c">${good ? 'profit' : 'loss'} this season · treasury ${fmt(r.glimEnd)}</div></div></div>
    <div class="rep-body">
      <div class="stats4"><div>${img('sprig', 40)}<div><div class="v">${Math.round(r.popFrom)} → ${Math.round(r.popTo)}</div><div class="l">Sprigs · ${dPop >= 0 ? '+' : '−'}${Math.abs(dPop)} this season</div></div></div>
        <div>${line('happy', 34, '#c98a1e')}<div><div class="v">${Math.round(r.happyAvg)}</div><div class="l">Average happiness</div></div></div>
        <div>${img('bread', 40)}<div><div class="v">${r.shortageDays ? r.shortageDays + ' hungry day' + (r.shortageDays > 1 ? 's' : '') : 'Never hungry'}</div><div class="l">Food</div></div></div>
        <div>${img('glim', 40)}<div><div class="v">${fmt(r.glimEnd)}</div><div class="l">Treasury${r.loan ? ' · loan ' + fmt(r.loan) : ''}</div></div></div></div>
      <div class="cols3">
        <div style="display:flex;flex-direction:column;gap:9px"><div class="lab">Income</div>${inc.map(x => bar(x[0], x[1], x[2], '+')).join('')}<div class="lab" style="margin-top:8px">Spending</div>${exp.map(x => bar(x[0], x[1], '#d9a28a', '−')).join('')}</div>
        <div class="tbl"><div class="lab" style="margin-bottom:4px">Goods</div><div class="r h" style="grid-template-columns:34px 1fr 60px 60px 60px"><span></span><span></span><span>Made</span><span>Used</span><span>Sold</span></div>
          ${goods.map(g => `<div class="r" style="grid-template-columns:34px 1fr 60px 60px 60px">${img(g, 30)}<span>${CI.GOODS[g].name}</span><span>${fmt(r.produced[g] || 0)}</span><span>${fmt(r.consumed[g] || 0)}</span><span>${fmt(r.sold[g] || 0)}</span></div>`).join('') || '<div class="r" style="grid-template-columns:1fr"><span style="text-align:left;color:var(--soft)">Nothing made yet.</span></div>'}</div>
        <div class="tbl"><div class="lab" style="margin-bottom:4px">Clan prices this season</div><div class="r h" style="grid-template-columns:34px 1fr 78px 78px"><span></span><span></span><span>Reed</span><span>Herons</span></div>${['bread', 'flour', 'fish', 'planks'].map(priceRow).join('')}
          <div class="bneck">Bottleneck: ${esc(r.bottleneck)}</div></div>
      </div>
      <div class="lesson"><span class="bulb">${line('bulb', 30, '#9a6512')}</span><div class="tx"><b>${lessonTitle(r.insight)}</b> ${esc(r.insight)}</div><button type="button" class="btn" id="repGo" style="height:48px;padding:0 26px;font-size:17px">Continue</button></div>
    </div></section>`;
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const i of $('modal').querySelectorAll('[data-w]')) i.style.width = i.dataset.w + '%'; }));
  const target = Math.abs(r.net), t0 = performance.now(); const el = $('repNet');
  (function count(now) { const k = Math.min(1, (now - t0) / 1100), e = 1 - Math.pow(1 - k, 3); el.textContent = (r.net >= 0 ? '+' : '−') + fmt(target * e); if (k < 1 && document.body.contains(el)) requestAnimationFrame(count); })(t0);
  $('repGo').onclick = closeModal; $('repGo').focus();
}
function openModal() { modalOpen = true; hideTip(); $('modal').classList.remove('hidden'); world.controls.enabled = false; }
function closeModal() { modalOpen = false; $('modal').classList.add('hidden'); $('modal').innerHTML = ''; world.controls.enabled = true; renderTop(); }

// ------------------------------------------------------------------ menu
function openMenu() {
  if (!running) return; openModal();
  $('modal').innerHTML = `<section class="sheet menu" role="dialog" aria-label="Menu"><h2>Paused</h2>
    <button type="button" class="btn" id="mResume">Resume</button>
    <div class="row"><button type="button" class="btn ghost" id="mSave">Save now</button><button type="button" class="btn ghost" id="mQual">Graphics: ${(prefs.quality || (coarse ? 'low' : 'high')) === 'high' ? 'High' : 'Low'}</button></div>
    <div class="help"><b style="color:var(--ink)">Controls</b><br>Drag to turn the island · right-drag or WASD to move · scroll to zoom · Q / E to rotate<br>Click a building to inspect it · Space to pause · 1, 2, 3 for speed · Esc to cancel<br>Your island saves itself every morning.</div>
    <button type="button" class="btn ghost danger" id="mNew">Start a new island</button></section>`;
  $('mResume').onclick = closeModal;
  $('mSave').onclick = () => { $('mSave').textContent = save() ? 'Saved ✓' : 'Saving is not available here'; };
  $('mQual').onclick = () => { prefs.quality = (prefs.quality || (coarse ? 'low' : 'high')) === 'high' ? 'low' : 'high'; savePrefs(); world.setQuality(prefs.quality); $('mQual').textContent = 'Graphics: ' + (prefs.quality === 'high' ? 'High' : 'Low'); };
  let armed = false; $('mNew').onclick = () => { if (!armed) { armed = true; $('mNew').textContent = 'Tap again: this island will be replaced'; $('mNew').classList.add('arm'); return; } closeModal(); newGame(); };
  $('mResume').focus();
}

// ------------------------------------------------------------------ economy helpers (same formulas as sim.js)
const HEAD_TAX = 0.6, INCOME_TAX = 1.2;
const CLAN_IDS = ['reed', 'herons'];
function sellEst(clan, g, q) {
  const m = st.clans[clan].market[g], c = CI.CLANS[clan];
  if (q <= 0) return { rev: 0, after: m.price * c.bidMul };
  const p1 = clamp(m.price * Math.pow(m.stock / (m.stock + q), c.k * 0.6), m.base * 0.4, m.base * 2.5);
  return { rev: q * c.bidMul * (m.price + p1) / 2, after: p1 * c.bidMul };
}
function buyEst(clan, g, q) {
  const m = st.clans[clan].market[g], c = CI.CLANS[clan]; q = Math.min(q, Math.floor(m.stock * 0.5));
  if (q <= 0) return { q: 0, cost: 0, after: m.price * c.askMul };
  const p1 = clamp(m.price * Math.pow(m.stock / (m.stock - q), c.k * 0.6), m.base * 0.4, m.base * 2.5);
  return { q, cost: q * c.askMul * (m.price + p1) / 2, after: p1 * c.askMul };
}
function mood(clan, g) { const m = st.clans[clan].market[g], r = m.price / m.base;
  return r >= 1.25 ? ['Shortage', 'rgba(38,128,78,0.14)', 'var(--good)'] : r <= 0.8 ? ['Glut', 'rgba(194,69,59,0.12)', 'var(--bad)'] : r <= 0.94 ? ['Plenty', 'rgba(42,46,58,0.07)', 'var(--soft)'] : r >= 1.08 ? ['Wanted', 'rgba(53,114,192,0.12)', 'var(--accent)'] : ['Normal', 'rgba(42,46,58,0.07)', 'var(--soft)']; }
const seasonKey = () => st.year * 4 + st.season;
const dayIn = () => ((st.day - 1) % CI.DAYS_PER_SEASON) + 1;
function U() { if (!st.ui) st.ui = {}; const u = st.ui; u.prices = u.prices || {}; u.days = u.days || []; return u; }
function recordPrices() { const u = U(); for (const c of CLAN_IDS) { u.prices[c] = u.prices[c] || {}; for (const g of CI.GOOD_KEYS) { const a = u.prices[c][g] = u.prices[c][g] || []; a.push(Math.round(CI.bid(st, c, g) * 100) / 100); while (a.length > 14) a.shift(); } } }
function ensureHistory() { const u = U(); if (!u.prices.reed) { recordPrices(); for (const c of CLAN_IDS) for (const g of CI.GOOD_KEYS) { const a = u.prices[c][g]; while (a.length < 7) a.unshift(a[0]); } } if (!u.snap) u.snap = { key: seasonKey(), day: dayIn(), t: opTot(st.stats) }; }
function opTot(S) { return { inc: S.income.tax + S.income.trade + S.income.contract, exp: S.expense.wages + S.expense.upkeep + S.expense.interest + S.expense.trade + S.expense.fees, trade: S.income.trade + S.income.contract }; }
function recordDay() { // called once at the start of every new day
  const u = U(); const now = opTot(st.stats); const sn = u.snap;
  if (sn) { let d;
    if (sn.key === seasonKey()) d = { inc: now.inc - sn.t.inc, exp: now.exp - sn.t.exp, trade: now.trade - sn.t.trade };
    else { const r = st.lastReport, I = r.incomeParts, E = r.expenseParts; d = { inc: I.tax + I.trade + I.contract - sn.t.inc + now.inc, exp: E.wages + E.upkeep + E.interest + E.trade + E.fees - sn.t.exp + now.exp, trade: I.trade + I.contract - sn.t.trade + now.trade }; }
    u.days.push({ key: sn.key, day: sn.day, net: Math.round(d.inc - d.exp), trade: Math.round(d.trade) }); while (u.days.length > 30) u.days.shift(); }
  u.snap = { key: seasonKey(), day: dayIn(), t: now };
  recordPrices();
}
function spark(vals, col, w = 92, h = 28) {
  if (!vals || vals.length < 2) return '';
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length; const rng = Math.max(Math.max(...vals) - Math.min(...vals), 0.5 * mean); const lo = (Math.max(...vals) + Math.min(...vals)) / 2 - rng / 2;
  const pts = vals.map((v, i) => `${(2 + i * (w - 4) / (vals.length - 1)).toFixed(1)},${(h - 4 - (v - lo) / rng * (h - 8)).toFixed(1)}`); const [lx, ly] = pts[pts.length - 1].split(',');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block"><polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${lx}" cy="${ly}" r="3" fill="${col}"/></svg>`;
}
const hist = (c, g, n = 7) => { const a = (U().prices[c] || {})[g] || []; return a.slice(-n); };
const pctVs = (c, g) => { const a = hist(c, g, 7); if (a.length < 2) return 0; return Math.round((a[a.length - 1] / a[0] - 1) * 100); };
const stepBtns = (k, v, max, step = 5) => `<div class="step"><button type="button" data-st="${k}" data-d="${-step}" ${v <= 0 ? 'disabled' : ''} aria-label="Less">−</button><span>${v}</span><button type="button" data-st="${k}" data-d="${step}" ${v >= max ? 'disabled' : ''} aria-label="More">+</button></div>`;

// ------------------------------------------------------------------ trade map + ship planner
let mapOn = false, plan = null, screenOn = null, screenArg = null;
function newPlan(clan) { return { clan, sell: {}, buy: {}, contract: 0, deal: 0, tab: 'sell' }; }
function openMap(clan, good) {
  if (!running) return; closeScreen(); if (placing) exitPlace(); select(null);
  if (!plan) plan = newPlan(clan || 'reed'); if (clan && plan.clan !== clan) { plan = newPlan(clan); }
  if (good) { const room = SHIP_ROOM(); plan.tab = 'sell'; plan.sell[good] = Math.min(Math.floor(st.stock[good]), Math.max(plan.sell[good] || 0, 10), (plan.sell[good] || 0) + room); }
  if (!mapOn) { mapOn = true; world.mapView(true); document.body.classList.add('map'); $('mapUI').classList.remove('hidden'); }
  renderNav(); renderMap(true);
}
function closeMap() { if (!mapOn) return; mapOn = false; world.mapView(false); document.body.classList.remove('map'); $('mapUI').classList.add('hidden'); $('mapUI').innerHTML = ''; $('mapUI')._b = null; renderNav(); }
const loaded = () => Object.values(plan.sell).reduce((a, b) => a + b, 0) + plan.contract + plan.deal;
const SHIP_ROOM = () => plan ? CI.SHIP_CAPACITY - loaded() : CI.SHIP_CAPACITY;
function planSummary() {
  const c = plan.clan; let earn = 0, cost = 0, buyQ = 0; const lines = [];
  for (const g in plan.sell) if (plan.sell[g] > 0) earn += sellEst(c, g, plan.sell[g]).rev;
  if (plan.contract && st.contract) earn += plan.contract * st.contract.price;
  if (plan.deal && st.deal) earn += plan.deal * st.deal.price;
  for (const g in plan.buy) if (plan.buy[g] > 0) { const b = buyEst(c, g, plan.buy[g]); cost += b.cost; buyQ += b.q; }
  return { earn, cost, net: earn - cost, buyQ, lines };
}
function clanCard(c) {
  const cl = st.clans[c], C2 = CI.CLANS[c];
  const best = CI.GOOD_KEYS.map(g => ({ g, r: st.clans[c].market[g].price / st.clans[c].market[g].base })).sort((a, b) => b.r - a.r).slice(0, 3);
  const col = c === 'reed' ? 'var(--good)' : 'var(--accent)';
  return `<div class="ccard glass" data-clan="${c}" role="button" tabindex="0" aria-label="Open the ${C2.name} market">
    <div class="top"><b>${C2.name}</b><span style="width:12px;height:12px;border-radius:999px;background:${col};box-shadow:0 0 0 4px rgba(255,255,255,0.8)"></span></div>
    <div class="chips"><span class="chip" style="background:rgba(42,46,58,0.07)">${C2.style.replace(' trader', '').replace(' partner', ' partner')}</span><span class="chip" style="background:rgba(42,46,58,0.07);color:var(--soft)">${line('ship', 14, '#5f6573')}${C2.travelDays} day${C2.travelDays === 1 ? '' : 's'}</span></div>
    <div class="lab">They pay most for</div>
    ${best.map(({ g }) => { const v = pctVs(c, g); return `<div class="g">${img(g, 22)}<span style="flex:1">${CI.GOODS[g].name}</span><span class="num" style="font-size:15px">${fmt1(CI.bid(st, c, g))}</span><span style="width:46px;text-align:right;font-size:12px;font-weight:800;color:${v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--soft)'}">${v > 0 ? '+' : ''}${v}%</span></div>`; }).join('')}
    <div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;color:var(--soft)"><span>Friendship</span><div class="pb" style="flex:1;height:6px"><i style="width:${cl.friendship}%;background:${col}"></i></div><span>${Math.round(cl.friendship)}</span></div></div>`;
}
function renderMap(full) {
  if (!mapOn) return; const box = $('mapUI');
  if (full || !box._b) {
    box.innerHTML = `<svg id="mapStems" width="100%" height="100%" style="position:absolute;inset:0"></svg><div id="mapCards"></div><div id="mapShips"></div><span class="htag" id="homeTag">Your island</span><section id="planner" class="glass" aria-label="Send a ship"></section>`;
    box._b = true; box.addEventListener('click', mapClick);
  }
  $('mapCards').innerHTML = CLAN_IDS.map(clanCard).join('');
  renderPlanner(); positionMap();
}
function renderPlanner() {
  const el = $('planner'); if (!el) return;
  const ship = CI.idleShip(st), dock = st.buildings.find(b => b.type === 'dock');
  if (!ship) {
    const out = st.ships.find(s => s.state !== 'home' && s.trip);
    const msg = !dock ? `Build a <b>dock</b> on the coast to trade. It comes with a ship that carries ${CI.SHIP_CAPACITY} goods.` : !dock.done ? 'Your dock is still being built. The ship arrives when it is finished.'
      : out ? `Your ship is ${out.state === 'out' ? 'sailing to the ' + CI.CLANS[out.trip.clan].name : 'on its way home'}. You can plan the next trip when it is back.` : 'The ship is not ready.';
    el.innerHTML = `<div style="display:flex;align-items:center;gap:14px;flex:1"><span style="width:48px;height:48px;flex:none;border-radius:16px;background:rgba(95,207,214,0.3);display:flex;align-items:center;justify-content:center">${line('ship', 26, '#1f6f8a')}</span><div style="font-size:15px;font-weight:700;line-height:1.45">${msg}</div></div><button type="button" class="btn ghost" data-act="close">Back to the island</button>`;
    return;
  }
  const c = plan.clan, room = SHIP_ROOM(), sum = planSummary();
  const tiles = [];
  if (plan.tab === 'sell') {
    if (c === 'reed' && st.contract) {
      const k = st.contract; if (k.accepted) { const left = Math.max(0, k.qty - k.delivered); const max = Math.min(left, Math.floor(st.stock[k.good]) - (plan.sell[k.good] || 0), plan.contract + room);
        tiles.push(`<div class="cargo spec"><div class="t">${img(k.good, 26)}Contract<small>${k.delivered}/${k.qty}</small></div>${stepBtns('contract', plan.contract, max)}<div class="f">Fixed ${fmt1(k.price)} each · ${left} still due</div></div>`); }
      else tiles.push(`<div class="cargo spec" style="justify-content:center"><div class="t">${img(k.good, 26)}Contract offer</div><div class="f" style="white-space:normal">${k.qty} ${k.good} a season at ${fmt1(k.price)}</div><button type="button" class="mini" data-act="review">Review</button></div>`);
    }
    if (st.deal && st.deal.clan === c && !st.deal.done) { const d = st.deal, left = d.qty - d.delivered; const max = Math.min(left, Math.floor(st.stock[d.good]) - (plan.sell[d.good] || 0), plan.deal + room);
      tiles.push(`<div class="cargo spec"><div class="t">${img(d.good, 26)}Deal<small>${d.delivered}/${d.qty}</small></div>${stepBtns('deal', plan.deal, Math.max(0, max))}<div class="f">${fmt1(d.price)} each · until day ${((d.untilDay - 1) % CI.DAYS_PER_SEASON) + 1}</div></div>`); }
    for (const g of CI.GOOD_KEYS) { const v = plan.sell[g] || 0; const reserved = (g === (st.contract && st.contract.good) ? plan.contract : 0) + (st.deal && g === st.deal.good ? plan.deal : 0);
      const max = Math.max(0, Math.min(Math.floor(st.stock[g]) - reserved, v + room)); const e = sellEst(c, g, v);
      tiles.push(`<div class="cargo"><div class="t">${img(g, 26)}${CI.GOODS[g].name}<small>${fmt(st.stock[g])}</small></div>${stepBtns('s:' + g, v, max)}<div class="f">${v ? `pays ${fmt1(CI.bid(st, c, g))} → <b style="color:var(--warn)">${fmt1(e.after)}</b>` : `pays ${fmt1(CI.bid(st, c, g))} each`}</div></div>`); }
  } else {
    const bq = Object.values(plan.buy).reduce((a, b) => a + b, 0);
    for (const g of CI.GOOD_KEYS) { const v = plan.buy[g] || 0; const max = Math.min(Math.floor(st.clans[c].market[g].stock * 0.5), v + CI.SHIP_CAPACITY - bq); const e = buyEst(c, g, v);
      tiles.push(`<div class="cargo"><div class="t">${img(g, 26)}${CI.GOODS[g].name}<small>${fmt(st.stock[g])}</small></div>${stepBtns('b:' + g, v, max)}<div class="f">${v ? `costs ${fmt1(CI.ask(st, c, g))} → <b style="color:var(--warn)">${fmt1(e.after)}</b>` : `costs ${fmt1(CI.ask(st, c, g))} each`}</div></div>`); }
  }
  const sendable = loaded() > 0 || sum.buyQ > 0; const afford = sum.cost <= st.glim + sum.earn;
  el.innerHTML = `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:12px">
      <div class="plan-top" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span style="font-family:var(--fd);font-size:20px;font-weight:600">Send the ship</span>
        <div class="tabs glass" role="tablist">${CLAN_IDS.map(id => `<button type="button" role="tab" data-clan-tab="${id}" class="${id === c ? 'on' : ''}" aria-selected="${id === c}">${CI.CLANS[id].name} · ${CI.CLANS[id].travelDays} day${CI.CLANS[id].travelDays === 1 ? '' : 's'}</button>`).join('')}</div>
        <div class="tabs" style="background:var(--sunk)" role="tablist">${['sell', 'buy'].map(t => `<button type="button" role="tab" data-ptab="${t}" class="${plan.tab === t ? 'on' : ''}">${t === 'sell' ? 'Sell' : 'Buy & bring home'}</button>`).join('')}</div>
        <span style="margin-left:auto;font-size:12px;font-weight:800;color:var(--soft)">${loaded()} / ${CI.SHIP_CAPACITY} cargo</span><div class="pb" style="width:90px"><i style="width:${loaded() / CI.SHIP_CAPACITY * 100}%;background:var(--sea)"></i></div></div>
      <div class="tiles" style="display:flex;gap:8px">${tiles.join('')}</div></div>
    <div class="sum"><div class="lab">${sum.cost > 0 ? 'Net result about' : 'You earn about'}</div><div style="display:flex;align-items:center;gap:8px;font-family:var(--fd);font-size:34px;line-height:36px;font-weight:600;color:${sum.net < 0 ? 'var(--bad)' : 'var(--ink)'}">${img('glim', 32)}${sum.net < 0 ? '−' : ''}${fmt(Math.abs(sum.net))}</div>
      <div style="font-size:12px;font-weight:700;color:var(--soft);line-height:1.4">${sum.cost > 0 ? `Sell for ${fmt(sum.earn)}, buy ${sum.buyQ} goods for ${fmt(sum.cost)}. ` : ''}Prices are set when the ship arrives, and they move a little each day.</div>
      <div style="display:flex;gap:8px;margin-top:auto"><button type="button" class="btn ghost" data-act="close" style="padding:0 14px">Back</button><button type="button" class="btn" data-act="send" style="flex:1" ${sendable && afford ? '' : 'disabled'}>Send ship</button></div></div>`;
}
function mapClick(e) {
  const t = e.target.closest('button,[data-clan]'); if (!t) return;
  if (t.dataset.st) { const k = t.dataset.st, d = +t.dataset.d;
    if (k === 'contract') plan.contract = Math.max(0, plan.contract + d); else if (k === 'deal') plan.deal = Math.max(0, plan.deal + d);
    else { const [m, g] = k.split(':'); const o = m === 's' ? plan.sell : plan.buy; o[g] = Math.max(0, (o[g] || 0) + d); }
    clampPlan(); renderPlanner(); return; }
  if (t.dataset.clanTab) { plan = newPlan(t.dataset.clanTab); renderPlanner(); return; }
  if (t.dataset.ptab) { plan.tab = t.dataset.ptab; renderPlanner(); return; }
  if (t.dataset.act === 'close') { closeMap(); return; }
  if (t.dataset.act === 'review') { closeMap(); openScreen('market', 'reed'); return; }
  if (t.dataset.act === 'send') { sendPlan(); return; }
  if (t.dataset.clan && t.classList.contains('ccard')) { closeMap(); openScreen('market', t.dataset.clan); }
}
function clampPlan() {
  for (const g in plan.sell) plan.sell[g] = Math.max(0, Math.min(plan.sell[g], Math.floor(st.stock[g])));
  let over = loaded() - CI.SHIP_CAPACITY; if (over > 0) for (const g of Object.keys(plan.sell).reverse()) { const cut = Math.min(over, plan.sell[g]); plan.sell[g] -= cut; over -= cut; if (over <= 0) break; }
  if (over > 0) plan.deal = Math.max(0, plan.deal - over);
}
function sendPlan() {
  const sum = planSummary(); const clan = plan.clan;
  const order = { clan, sell: { ...plan.sell }, buy: { ...plan.buy }, contract: plan.contract, deal: plan.deal };
  const r = CI.sendShip(st, order);
  if (!r.ok) { note(r.why, 'warn'); return; }
  const sh = st.ships.find(s => s.state === 'out' && s.trip && s.trip.clan === clan && !s.trip.est); if (sh) sh.trip.est = Math.round(sum.net);
  taskEvent('ship', 1); plan = newPlan(clan); uiDirty = true; renderMap(); afterTick();
}
function positionMap() {
  if (!mapOn) return; const svg = $('mapStems'); if (!svg) return;
  const parts = []; const PW = Math.min(1040, innerWidth - 24); const plannerTop = innerHeight - 22 - ($('planner') ? $('planner').offsetHeight : 200);
  for (const el of document.querySelectorAll('.ccard')) {
    const c = el.dataset.clan, a = world.anchor(c); if (!a) continue; const w = el.offsetWidth || 272, h = el.offsetHeight || 230;
    let x = c === 'reed' ? a.x + 90 : a.x - 90 - w, y = a.y - h - 30; x = clamp(x, 16, innerWidth - w - 16); y = clamp(y, 84, plannerTop - h - 16);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    const ex = c === 'reed' ? x : x + w, ey = y + 70; const col = c === 'reed' ? '#26804e' : '#3572c0';
    parts.push(`<path d="M${ex},${ey} Q${(ex + a.x) / 2},${ey + 6} ${a.x},${a.y}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="${a.x}" cy="${a.y}" r="6" fill="#fff"/><circle cx="${a.x}" cy="${a.y}" r="3" fill="${col}"/>`);
  }
  svg.innerHTML = parts.join('');
  const h = world.anchor('home'), ht = $('homeTag'); if (h && ht) { ht.style.left = h.x + 'px'; ht.style.top = h.y + 'px'; }
  const tags = []; st.ships.forEach((s, i) => { if (s.state === 'home' || !s.trip) return; const a = world.anchor(i); if (!a) return; const tr = s.trip; const left = (s.state === 'out' ? tr.arriveAt : tr.returnAt) - (st.tick + acc); const hrs = Math.max(1, Math.round(left / CI.TICKS_PER_DAY * 24));
    tags.push(`<div class="tag glass" style="left:${clamp(a.x + 26, 8, innerWidth - 260)}px;top:${clamp(a.y - 20, 84, innerHeight - 60)}px"><span style="width:32px;height:32px;border-radius:999px;background:rgba(95,207,214,0.3);display:flex;align-items:center;justify-content:center">${line('ship', 18, '#1f6f8a')}</span><div style="line-height:1.2"><div style="font-size:13px;font-weight:800">${s.state === 'out' ? 'To the ' + CI.CLANS[tr.clan].name : 'Coming home'}</div><div style="font-size:12px;font-weight:700;color:var(--soft)">${s.state === 'out' ? 'arrives' : 'home'} in ${hrs} h${tr.est != null && s.state === 'out' ? ' · about +' + fmt(tr.est) : ''}</div></div></div>`); });
  const sh = tags.join(''); if ($('mapShips')._h !== sh) { $('mapShips').innerHTML = sh; $('mapShips')._h = sh; }
}

// ------------------------------------------------------------------ screens: markets, treasury, goals
function renderNav() { for (const b of document.querySelectorAll('[data-scr]')) { const on = b.dataset.scr === 'map' ? mapOn : screenOn === b.dataset.scr; b.classList.toggle('on', on);
  const pip = b.dataset.scr === 'market' && st.contract && !st.contract.accepted; let p = b.querySelector('.pip'); if (pip && !p) { p = document.createElement('i'); p.className = 'pip'; b.appendChild(p); } else if (!pip && p) p.remove(); } }
for (const b of document.querySelectorAll('[data-scr]')) b.addEventListener('click', () => { const k = b.dataset.scr; if (k === 'map') { mapOn ? closeMap() : openMap(); return; } screenOn === k ? closeScreen() : openScreen(k); });
function openScreen(kind, arg) {
  if (!running) return; if (mapOn) closeMap(); if (placing) exitPlace(); select(null);
  screenOn = kind; screenArg = arg || screenArg || (kind === 'market' ? 'reed' : kind === 'goals' ? 'goals' : null);
  if (kind === 'market' && arg) screenArg = arg; if (kind === 'goals' && !['goals', 'log'].includes(screenArg)) screenArg = 'goals'; if (kind === 'market' && !CLAN_IDS.includes(screenArg)) screenArg = 'reed';
  $('screen').classList.remove('hidden'); renderScreen(true); renderNav();
}
function closeScreen() { if (!screenOn) return; screenOn = null; $('screen').classList.add('hidden'); $('screen').innerHTML = ''; renderNav(); }
$('screen').addEventListener('pointerdown', e => { if (e.target === $('screen')) closeScreen(); });
function renderScreen(full) {
  if (!screenOn) return; const el = $('screen'); const scroll = el.querySelector('.scr-body') ? el.querySelector('.scr-body').scrollTop : 0;
  const keepSlider = document.activeElement && document.activeElement.classList.contains('slider');
  if (keepSlider && !full) return;
  el.innerHTML = screenOn === 'market' ? marketHtml(screenArg) : screenOn === 'treasury' ? treasuryHtml() : goalsHtml();
  const b = el.querySelector('.scr-body'); if (b) b.scrollTop = scroll;
  if (!full) el.querySelector('.scr').style.animation = 'none';
  bindScreen();
}
const closeBtn = () => `<button type="button" class="xbtn glass" data-x aria-label="Close">${line('close', 18)}</button>`;
const sheetHead = (lab, title, right = '') => `<div class="scr-head"><div><div class="lab">${lab}</div><h1>${title}</h1></div><div style="display:flex;align-items:center;gap:14px">${right}${closeBtn()}</div></div>`;
const tabsHtml = (items, on, attr) => `<div class="tabs glass" role="tablist">${items.map(([k, n]) => `<button type="button" role="tab" ${attr}="${k}" class="${k === on ? 'on' : ''}" aria-selected="${k === on}">${n}</button>`).join('')}</div>`;

function marketHtml(c) {
  const C2 = CI.CLANS[c], cl = st.clans[c], col = c === 'reed' ? 'var(--good)' : 'var(--accent)';
  let alert = '';
  if (cl.shockGood) { const g = cl.shockGood, up = cl.shockMul > 1;
    alert = `<div style="display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:16px;background:${up ? 'rgba(38,128,78,0.12)' : 'rgba(194,69,59,0.10)'}">${img(g, 34)}<div style="font-size:14px;font-weight:700;line-height:1.35;color:${up ? '#1d5e3a' : '#8a3f2f'}"><b style="font-family:var(--fd);font-size:16px;font-weight:600">${CI.GOODS[g].name} ${up ? 'are scarce' : 'are piling up'} on the ${C2.name}' island this season.</b><br>${up ? `They want much more than usual, so the price climbs. You have ${fmt(st.stock[g])}.` : 'They have more than they need, so the price falls. A good time to buy, not to sell.'}</div></div>`; }
  const rows = CI.GOOD_KEYS.map(g => { const md = mood(c, g), tr = hist(c, g, 7), sc = tr.length > 1 ? (tr[tr.length - 1] > tr[0] * 1.03 ? '#26804e' : tr[tr.length - 1] < tr[0] * 0.97 ? '#c2453b' : '#5f6573') : '#5f6573';
    const bg = md[0] === 'Shortage' ? 'background:rgba(38,128,78,0.08)' : md[0] === 'Glut' ? 'background:rgba(194,69,59,0.06)' : '';
    return `<div class="mrow" style="${bg}">${img(g, 30)}<span style="font-weight:800">${CI.GOODS[g].name}</span><span class="n">${fmt1(CI.bid(st, c, g))}</span><span class="n" style="color:var(--soft)">${fmt1(CI.ask(st, c, g))}</span><span style="display:flex;justify-content:center">${spark(tr, sc)}</span><span style="display:flex;justify-content:center"><span class="chip" style="background:${md[1]};color:${md[2]}">${md[0]}</span></span><span style="text-align:right;font-variant-numeric:tabular-nums">${fmt(st.stock[g])}</span><span style="display:flex;justify-content:flex-end"><button type="button" class="mini" data-trade="${g}">Trade</button></span></div>`; }).join('');
  // side: deal or contract
  let side = '';
  if (c === 'herons' && st.deal && !st.deal.done) { const d = st.deal; const usual = st.clans.herons.market[d.good].base;
    side = `<div class="panel"><div style="display:flex;align-items:center;justify-content:space-between"><span class="lab">Herons deal</span><span class="chip" style="background:rgba(169,102,26,0.12);color:var(--warn)">Until day ${((d.untilDay - 1) % CI.DAYS_PER_SEASON) + 1}</span></div>
      <div style="display:flex;align-items:center;gap:12px">${img(d.good, 46)}<div><div style="font-family:var(--fd);font-size:22px;font-weight:600">${d.qty} ${d.good} at ${fmt1(d.price)}</div><div style="font-size:13px;font-weight:700;color:var(--soft)">${fmt1(d.price / usual)}× the usual price · ${fmt(d.qty * d.price)} Glim</div></div></div>
      <div style="display:flex;align-items:center;gap:10px;font-size:12px;font-weight:800;color:var(--soft)"><div class="pb" style="flex:1"><i style="width:${d.delivered / d.qty * 100}%;background:var(--glim)"></i></div><span>${d.delivered} / ${d.qty}</span></div>
      <button type="button" class="btn" data-loaddeal>Load ${d.good} on the ship</button></div>`; }
  else if (c === 'reed' && st.contract) { const k = st.contract;
    side = k.accepted ? `<div class="panel"><div style="display:flex;align-items:center;justify-content:space-between"><span class="lab">Reed contract</span><span class="chip" style="background:rgba(38,128,78,0.12);color:var(--good)">${k.seasonsLeft} season${k.seasonsLeft > 1 ? 's' : ''} left</span></div>
        <div style="display:flex;align-items:center;gap:12px">${img(k.good, 46)}<div><div style="font-family:var(--fd);font-size:22px;font-weight:600">${k.qty} ${k.good} a season</div><div style="font-size:13px;font-weight:700;color:var(--soft)">Fixed price ${fmt1(k.price)} · market pays ${fmt1(CI.bid(st, 'reed', k.good))} now</div></div></div>
        <div style="display:flex;align-items:center;gap:10px;font-size:12px;font-weight:800;color:var(--soft)"><div class="pb" style="flex:1"><i style="width:${Math.min(1, k.delivered / k.qty) * 100}%;background:var(--good)"></i></div><span>${k.delivered} / ${k.qty}</span></div>
        <div style="font-size:12.5px;font-weight:700;color:var(--soft)">Missing planks at the end of the season cost a fee of 3 Glim each.</div><button type="button" class="btn" data-loadcontract>Load ${k.good} on the ship</button></div>`
      : `<div class="panel" style="background:rgba(246,186,72,0.2)"><div class="lab">Contract offer</div>
        <div style="display:flex;align-items:center;gap:12px">${img(k.good, 46)}<div><div style="font-family:var(--fd);font-size:22px;font-weight:600">${k.qty} ${k.good} a season</div><div style="font-size:13px;font-weight:700;color:var(--soft)">for ${k.seasonsLeft} seasons at a fixed ${fmt1(k.price)} each</div></div></div>
        <div style="font-size:13px;font-weight:700;line-height:1.45">Today the market pays <b>${fmt1(CI.bid(st, 'reed', k.good))}</b>. A fixed price protects you if prices fall, but you miss out if they rise. Missing deliveries cost 3 Glim per plank.</div>
        <div style="display:flex;gap:8px"><button type="button" class="btn" data-accept style="flex:1">Sign the contract</button><button type="button" class="btn ghost" data-decline>Decline</button></div></div>`; }
  else side = `<div class="panel"><div class="lab">${c === 'reed' ? 'Contracts' : 'Deals'}</div><div style="font-size:13px;font-weight:700;color:var(--soft);line-height:1.45">${c === 'reed' ? 'The Reed Weavers offer long contracts with fixed prices once you have a ship. New offers come at the start of a season.' : 'The Cloud Herons offer one special deal each season, often at almost twice the usual price.'}</div></div>`;
  // why big loads earn less, for the good they want most
  const g0 = CI.GOOD_KEYS.slice().sort((a, b) => st.clans[c].market[b].price / st.clans[c].market[b].base - st.clans[c].market[a].price / st.clans[c].market[a].base)[0];
  const W = 300, H = 170, p0 = CI.bid(st, c, g0); const pts = []; for (let q = 0; q <= 60; q += 3) pts.push([q, sellEst(c, g0, q).after]);
  const lo = Math.min(...pts.map(p => p[1])) * 0.9, hi = p0 * 1.05; const px = q => 34 + q / 60 * (W - 46), py = v => 10 + (hi - v) / (hi - lo) * (H - 40);
  const path = 'M' + pts.map(([q, v]) => `${px(q).toFixed(1)},${py(v).toFixed(1)}`).join(' L'); const a20 = sellEst(c, g0, 20).after;
  const gain = Math.round((3 * sellEst(c, g0, 20).rev / Math.max(1, sellEst(c, g0, 60).rev) - 1) * 100);
  const ticks = [hi, (hi + lo) / 2, lo].map(v => Math.round(v * 10) / 10);
  const chart = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The price falls as one load gets bigger" style="display:block;max-width:100%">${ticks.map(v => `<line x1="34" x2="${W - 12}" y1="${py(v)}" y2="${py(v)}" stroke="#e4ddcf"/><text x="28" y="${py(v) + 4}" text-anchor="end" font-size="11" font-weight="700" fill="#5f6573" font-family="Nunito">${v}</text>`).join('')}
    <path d="${path} L${px(60)},${py(lo)} L${px(0)},${py(lo)} Z" fill="rgba(53,114,192,0.10)"/><path d="${path}" fill="none" stroke="#3572c0" stroke-width="3" stroke-linecap="round"/>
    <line x1="${px(20)}" x2="${px(20)}" y1="${py(hi)}" y2="${py(lo)}" stroke="#2a2e3a" stroke-width="1.5" stroke-dasharray="4 4"/><circle cx="${px(20)}" cy="${py(a20)}" r="6" fill="#fff" stroke="#3572c0" stroke-width="3"/>
    <text x="${px(20) + 10}" y="${py(a20) - 10}" font-size="12" font-weight="800" fill="#2a2e3a" font-family="Nunito">After 20: ${fmt1(a20)}</text>${[0, 20, 40, 60].map(q => `<text x="${px(q)}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="#5f6573" font-family="Nunito">${q}</text>`).join('')}</svg>`;
  const soldHere = Object.values(cl.sold || {}).reduce((a, b) => a + b, 0);
  return `<section class="scr" role="dialog" aria-label="${C2.name} market">
    <div style="position:relative;height:196px;flex:none;background:linear-gradient(180deg,#cfe9f5,#f6e7cf)"><img src="${world.snapshot(c)}" alt="The ${C2.name} island" style="width:100%;height:196px;object-fit:cover;display:block">
      <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(255,253,248,0.97) 0%,rgba(255,253,248,0.85) 36%,rgba(255,253,248,0) 64%)"></div>
      <div class="mk-title" style="position:absolute;left:28px;top:24px;display:flex;flex-direction:column;gap:8px"><div class="lab">Clan market</div><h1 style="margin:0;font-family:var(--fd);font-size:40px;line-height:42px;font-weight:600">${C2.name}</h1>
        <div class="chips"><span class="chip" style="background:${c === 'reed' ? 'rgba(38,128,78,0.12)' : 'rgba(53,114,192,0.12)'};color:${col}">${C2.style}</span><span class="chip" style="background:rgba(42,46,58,0.07);color:var(--soft)">${line('ship', 14, '#5f6573')}${C2.travelDays} day${C2.travelDays === 1 ? '' : 's'} away</span></div>
        <div style="display:flex;align-items:center;gap:8px;width:250px;font-size:12px;font-weight:800;color:var(--soft)"><span>Friendship</span><div class="pb" style="flex:1;height:6px"><i style="width:${cl.friendship}%;background:${col}"></i></div><span>${Math.round(cl.friendship)}</span></div></div>
      <div class="mk-tabs" style="position:absolute;right:18px;top:18px;display:flex;gap:10px;align-items:center">${tabsHtml(CLAN_IDS.map(id => [id, CI.CLANS[id].name]), c, 'data-mclan')}${closeBtn()}</div></div>
    <div class="scr-body" style="display:flex;gap:22px">
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">${alert}
        <div class="mrow h"><span></span><span>Good</span><span style="text-align:right">They pay</span><span style="text-align:right">They sell</span><span style="text-align:center">7 days</span><span style="text-align:center">Their market</span><span style="text-align:right">You have</span><span></span></div>${rows}
        <div class="bottom-stats" style="margin-top:auto;padding-top:12px;display:flex;gap:10px">${[['Sold here this season', img('bread', 26), fmt(soldHere) + ' goods'], ['Price style', line('ship', 24, '#1f6f8a'), c === 'reed' ? 'Steady' : 'Jumpy'], ['Friendship', line('happy', 24, c === 'reed' ? '#26804e' : '#3572c0'), Math.round(cl.friendship) + ' / 100']].map(([l, ic, v]) => `<div style="flex:1;padding:12px 14px;border-radius:16px;background:var(--sunk)"><div class="lab">${l}</div><div style="margin-top:4px;display:flex;align-items:center;gap:8px;font-family:var(--fd);font-size:20px;font-weight:600">${ic}${v}</div></div>`).join('')}</div></div>
      <div style="flex:0 0 340px;display:flex;flex-direction:column;gap:14px">${side}
        <div class="panel" style="flex:1"><div class="lab">Why big loads earn less</div>${chart}<div style="font-size:13px;font-weight:700;line-height:1.4">Every ${CI.GOODS[g0].name.toLowerCase().replace(/s$/, '')} you sell lowers their price. <b>Three loads of 20</b> earn about <b style="color:var(--good)">${Math.max(0, gain)}% more</b> than one load of 60, because prices recover between trips.</div></div></div></div></section>`;
}

function treasuryHtml() {
  const y = st.yesterday || { tax: 0, wages: 0, upkeep: 0 };
  const net = y.tax - y.wages - y.upkeep;
  const flow = (n, v, col) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);font-size:14px;font-weight:700"><span style="width:10px;height:10px;border-radius:3px;background:${col}"></span><span style="flex:1">${n}</span><span class="num" style="font-size:17px;color:${v > 0 ? 'var(--good)' : 'var(--ink)'}">${v > 0 ? '+' : '−'}${fmt1(Math.abs(v))}</span></div>`;
  const ship = st.ships.find(s => s.state === 'out' && s.trip);
  const today = `<div class="panel"><div style="display:flex;align-items:baseline;justify-content:space-between"><span class="lab">Yesterday, per day</span><span class="num" style="font-size:22px;color:${net >= 0 ? 'var(--good)' : 'var(--bad)'}">${net >= 0 ? '+' : '−'}${fmt1(Math.abs(net))} net</span></div>
    <div>${flow('Taxes', y.tax, 'var(--grass)')}${flow('Wages', -y.wages, '#d9a28a')}${flow('Upkeep', -y.upkeep, '#c98a6a')}
    <div style="display:flex;align-items:center;gap:10px;padding:8px 0 0;font-size:13px;font-weight:700;color:var(--soft)"><span style="width:10px;height:10px;border-radius:3px;background:var(--sea)"></span><span style="flex:1">Trade comes in when a ship arrives</span><span>${ship ? `Ship · in ${Math.max(1, Math.round((ship.trip.arriveAt - st.tick - acc) / CI.TICKS_PER_DAY * 24))} h` : 'No ship at sea'}</span></div></div></div>`;
  // season chart
  const key = seasonKey(), done = U().days.filter(d => d.key === key), cur = dayIn();
  const nowT = opTot(st.stats), sn = U().snap; const todayNet = sn && sn.key === key ? Math.round(nowT.inc - nowT.exp - (sn.t.inc - sn.t.exp)) : 0;
  const shipDay = ship ? cur + Math.floor((ship.trip.arriveAt - st.tick) / CI.TICKS_PER_DAY + ((st.tick % CI.TICKS_PER_DAY) / CI.TICKS_PER_DAY)) : null;
  const bars = []; for (let d = 1; d <= CI.DAYS_PER_SEASON; d++) { const rec = done.find(x => x.day === d);
    if (rec) bars.push({ d, v: rec.net, kind: 'done', ship: rec.trade > 0 }); else if (d === cur) bars.push({ d, v: todayNet, kind: 'today' }); else if (d > cur) bars.push({ d, v: Math.round(net + (d === shipDay && ship.trip.est ? ship.trip.est : 0)), kind: 'fc', ship: d === shipDay }); else bars.push({ d, v: 0, kind: 'none' }); }
  const CW = 636, CH = 290, base = CH - 30; const mx = Math.max(60, ...bars.map(b => Math.abs(b.v))), mn = Math.min(0, ...bars.map(b => b.v));
  const range = mx - mn; const sy = v => (CH - 56) * v / range; const zero = base + sy(mn);
  const gridVals = [0, Math.round(mx / 2 / 10) * 10, Math.round(mx / 10) * 10].filter((v, i, a) => a.indexOf(v) === i);
  let svg = gridVals.map(v => `<line x1="34" x2="${CW - 6}" y1="${zero - sy(v)}" y2="${zero - sy(v)}" stroke="#e4ddcf"/><text x="28" y="${zero - sy(v) + 4}" text-anchor="end" font-size="11" font-weight="700" fill="#5f6573" font-family="Nunito">${v}</text>`).join('');
  const bw = 34; bars.forEach((b, i) => { const x = 40 + i * ((CW - 50) / 12); const h = Math.abs(sy(b.v)); const y0 = b.v >= 0 ? zero - h : zero;
    const style = b.kind === 'done' ? `fill="${b.v >= 0 ? '#67b350' : '#d9a28a'}"` : b.kind === 'today' ? 'fill="#f6ba48"' : b.kind === 'fc' ? 'fill="rgba(103,179,80,0.18)" stroke="#67b350" stroke-width="1.5" stroke-dasharray="4 3"' : 'fill="transparent"';
    if (b.kind !== 'none') svg += `<rect x="${x}" y="${y0}" width="${bw}" height="${Math.max(2, h)}" rx="6" ${style}/>`;
    svg += `<text x="${x + bw / 2}" y="${CH - 10}" text-anchor="middle" font-size="11" font-weight="${b.kind === 'today' ? 800 : 700}" fill="${b.kind === 'today' ? '#2a2e3a' : '#5f6573'}" font-family="Nunito">${b.d}</text>`;
    if (b.ship) svg += `<text x="${x + bw / 2}" y="${y0 - 8}" text-anchor="middle" font-size="11" font-weight="800" fill="${b.kind === 'fc' ? '#5f6573' : '#2a2e3a'}" font-family="Nunito">${b.kind === 'fc' ? 'ship?' : 'ship'}</text>`; });
  const season = `<div class="panel" style="flex:1"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap"><span class="lab">Net Glim per day · ${CI.SEASONS[st.season].toLowerCase()}</span>
    <span style="display:flex;gap:14px;font-size:12px;font-weight:800;color:var(--soft)"><span style="display:inline-flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:var(--grass)"></span>Done</span><span style="display:inline-flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:var(--glim)"></span>Today so far</span><span style="display:inline-flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;border:1.5px dashed var(--grass)"></span>Forecast</span></span></div>
    <svg width="100%" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Net Glim per day this season" style="display:block">${svg}</svg>
    <div style="margin-top:auto;font-size:13px;font-weight:700;color:var(--soft)">Building costs are not counted here: they are investments, shown in the season report.</div></div>`;
  // policy
  const pop = st.pop, emp = y.employed || 0, hm = 0.7 + 0.5 * st.happy / 100;
  const effTax = l => l * (1 - 0.3 * Math.max(0, l - 1) ** 2);
  const taxAt = l => effTax(l) * (HEAD_TAX * pop + INCOME_TAX * emp) * hm;
  const t = st.taxLevel, w = st.wageLevel;
  const dT = taxAt(t) - taxAt(1), dH = -35 * (t - 1);
  const slider = (id, lab, val, min, max, ticks, prev) => `<div style="display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:baseline;justify-content:space-between"><span style="font-size:15px;font-weight:800">${lab}</span><span class="num" style="font-size:22px">${val.toFixed(1)}×</span></div>
    <input type="range" class="slider" id="${id}" min="${min}" max="${max}" step="0.1" value="${val}" style="--f:${(val - min) / (max - min) * 100}%" aria-label="${lab}">
    <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;color:var(--soft)">${ticks.map(x => `<span>${x}</span>`).join('')}</div>
    <div style="padding:10px 12px;border-radius:14px;background:#fff;font-size:13px;font-weight:700;line-height:1.4">${prev}</div></div>`;
  const taxPrev = Math.abs(t - 1) < 0.05 ? '<span style="color:var(--soft)">The normal rate. Taxes bring in about ' + fmt(taxAt(1)) + ' Glim a day.</span>'
    : `<b style="color:${dT >= 0 ? 'var(--good)' : 'var(--bad)'}">${dT >= 0 ? '+' : '−'}${fmt(Math.abs(dT))} Glim a day</b> · <b style="color:${dH >= 0 ? 'var(--good)' : 'var(--bad)'}">happiness ${dH >= 0 ? '+' : '−'}${fmt(Math.abs(dH))}</b><br><span style="color:var(--soft)">than the normal 1.0×. ${t > 1 ? 'Unhappy Sprigs grow slower and pay less later.' : 'Happier Sprigs grow faster.'}</span>`;
  const dW = emp * WAGE * (w - 1), dWH = 15 * (w - 1);
  const wagePrev = Math.abs(w - 1) < 0.05 ? `<span style="color:var(--soft)">Normal wages: ${fmt(emp * WAGE)} Glim a day for ${emp} workers. Each 0.1× costs about ${fmt1(emp * 0.1)} Glim a day and adds 1.5 happiness.</span>`
    : `<b style="color:${dW <= 0 ? 'var(--good)' : 'var(--bad)'}">${dW > 0 ? '−' : '+'}${fmt(Math.abs(dW))} Glim a day</b> · <b style="color:${dWH >= 0 ? 'var(--good)' : 'var(--bad)'}">happiness ${dWH >= 0 ? '+' : '−'}${fmt1(Math.abs(dWH))}</b>`;
  const policy = `<div class="panel"><span class="lab">Island policy</span>${slider('sTax', 'Taxes', t, 0.5, 2, ['0.5×', '1.0×', '1.5×', '2.0×'], taxPrev)}${slider('sWage', 'Wages', w, 0.8, 1.5, ['0.8×', '1.0×', '1.5×'], wagePrev)}</div>`;
  const loan = `<div class="panel"><div style="display:flex;align-items:center;justify-content:space-between"><span class="lab">Clan Bank loan</span><span class="chip" style="background:rgba(169,102,26,0.12);color:var(--warn)">5% per season</span></div>
    <div style="display:flex;align-items:center;gap:12px">${img('glim', 40)}<div><div class="num" style="font-size:24px">${st.loan ? fmt(st.loan) + ' borrowed' : 'No loan'}</div><div style="font-size:13px;font-weight:700;color:var(--soft)">${st.loan ? fmt1(st.loan * CI.LOAN_RATE) + ' Glim interest at the end of ' + CI.SEASONS[st.season].toLowerCase() : 'You can borrow up to ' + CI.LOAN_MAX + ' Glim'}</div></div></div>
    <div style="display:flex;gap:8px">${st.loan ? `<button type="button" class="btn" data-repay style="flex:1" ${st.glim < 1 ? 'disabled' : ''}>Repay ${fmt(Math.min(st.loan, st.glim))}</button>` : ''}<button type="button" class="btn ${st.loan ? 'ghost' : ''}" data-borrow style="flex:1" ${st.loan >= CI.LOAN_MAX ? 'disabled' : ''}>Borrow 100</button></div></div>`;
  const lesson = `<div style="margin-top:auto;display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:18px;background:rgba(255,231,168,0.55)"><span style="width:40px;height:40px;flex:none;border-radius:14px;background:#fff;display:flex;align-items:center;justify-content:center">${line('bulb', 24, '#9a6512')}</span><div style="font-size:13px;font-weight:700;line-height:1.4"><b style="font-family:var(--fd);font-size:15px;font-weight:600">Tax avoidance.</b> Above 1.0× some Sprigs dodge taxes. At 2.0× you collect only 1.4× as much.</div></div>`;
  const bal = `<div style="display:flex;align-items:center;gap:10px">${img('glim', 44)}<div><div class="num" style="font-size:34px;line-height:36px">${fmt(st.glim)}</div><div style="font-size:12px;font-weight:800;color:var(--soft)">in the treasury</div></div></div>`;
  return `<section class="scr" role="dialog" aria-label="Treasury">${sheetHead(`Treasury · ${CI.SEASONS[st.season].toLowerCase()}, day ${cur}`, 'Money in, money out', bal)}
    <div class="scr-body" style="display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:20px"><div style="display:flex;flex-direction:column;gap:16px">${today}${season}</div><div style="display:flex;flex-direction:column;gap:16px">${policy}${loan}${lesson}</div></div></section>`;
}

// daily tasks: three small goals per calendar day, with a streak
const TASKS = [
  { id: 'bread', text: 'Bake {n} bread', n: 20, reward: 25, need: 'bakery', icon: 'bread' }, { id: 'fish', text: 'Catch {n} fish', n: 30, reward: 15, icon: 'fish' },
  { id: 'wheat', text: 'Harvest {n} wheat', n: 40, reward: 15, need: 'farm', icon: 'wheat' }, { id: 'planks', text: 'Cut {n} planks', n: 15, reward: 20, need: 'sawmill', icon: 'planks' },
  { id: 'build', text: 'Build {n} new buildings', n: 2, reward: 20, icon: 'planks' }, { id: 'ship', text: 'Send a ship to a clan', n: 1, reward: 20, need: 'dock', icon: 'ship' },
  { id: 'sell', text: 'Sell {n} goods to the clans', n: 30, reward: 30, need: 'dock', icon: 'glim' }, { id: 'happy', text: 'End {n} days with happiness above 60', n: 2, reward: 20, icon: 'happy' },
];
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dayBefore = s => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
function daily() {
  const u = U(), dt = today();
  if (!u.daily || u.daily.date !== dt) {
    const has = t => st.buildings.some(b => b.type === t);
    const pool = TASKS.filter(t => !t.need || has(t.need)); let h = 0; for (const ch of dt) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const pick = []; const p = pool.slice(); while (pick.length < 3 && p.length) pick.push(p.splice(h % p.length, 1)[0]), h = (h * 1103515245 + 12345) >>> 0;
    u.daily = { date: dt, tasks: pick.map(t => ({ id: t.id, n: t.n, prog: 0, done: false })), streak: u.daily ? u.daily.streak || 0 : 0, lastAll: u.daily ? u.daily.lastAll : null, rewarded: false };
    if (u.daily.lastAll && u.daily.lastAll !== dayBefore(dt) && u.daily.lastAll !== dt) u.daily.streak = 0;
  }
  return u.daily;
}
function taskEvent(id, n) {
  const d = daily(); let changed = false;
  for (const t of d.tasks) if (t.id === id && !t.done) { t.prog = Math.min(t.n, t.prog + n); changed = true;
    if (t.prog >= t.n) { t.done = true; const T = TASKS.find(x => x.id === id); st.glim += T.reward; note(`Daily task done: ${T.text.replace('{n}', t.n)} · +${T.reward} Glim`, 'good'); } }
  if (changed && !d.rewarded && d.tasks.every(t => t.done)) { d.rewarded = true; d.streak = (d.lastAll === dayBefore(d.date) ? d.streak : 0) + 1; d.lastAll = d.date; note(`All of today's tasks are done · ${d.streak}-day streak!`, 'good'); }
  if (changed && screenOn === 'goals') renderScreen();
}
let lastProd = null, lastSold = null, lastBuilds = null;
function trackTasks() { // feed the daily tasks from what happened in the simulation
  const P = st.stats.produced, S = st.stats.sold;
  if (lastProd) for (const g of ['bread', 'fish', 'wheat', 'planks']) { const d = (P[g] || 0) - (lastProd[g] || 0); if (d > 0) taskEvent(g, d); }
  if (lastSold) { const d = Object.values(S).reduce((a, b) => a + b, 0) - Object.values(lastSold).reduce((a, b) => a + b, 0); if (d > 0) taskEvent('sell', d); }
  lastProd = { ...P }; lastSold = { ...S };
  const nb = st.buildings.length; if (lastBuilds != null && nb > lastBuilds) taskEvent('build', nb - lastBuilds); lastBuilds = nb;
}
function goalsHtml() {
  const tab = screenArg === 'log' ? 'log' : 'goals';
  const G = st.goals, streak = (st.foodDaysLog || []).reduce((a, b) => a + b, 0);
  const goal = (icon, text, cur, mx, done, unit = '') => `<div class="goal"><span style="width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center">${icon}</span><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:800"><span>${text}</span><span style="color:var(--soft);font-variant-numeric:tabular-nums">${Math.min(cur, mx)} / ${mx}${unit}</span></div><div class="pb"><i style="width:${Math.min(1, cur / mx) * 100}%;background:${done ? 'var(--good)' : 'var(--glim)'}"></i></div></div><span class="ck ${done ? 'on' : ''}">${done ? '✓' : ''}</span></div>`;
  const nDone = [G.food, G.pop50, G.profit].filter(Boolean).length;
  const ring = `<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" style="flex:none"><circle cx="32" cy="32" r="26" fill="none" stroke="rgba(42,46,58,0.1)" stroke-width="8"/><circle cx="32" cy="32" r="26" fill="none" stroke="#f6ba48" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(2 * Math.PI * 26 * nDone / 3).toFixed(1)} 200" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle" font-size="16" font-weight="700" fill="#2a2e3a" font-family="Outfit">${nDone}/3</text></svg>`;
  const chapter = `<div class="panel" style="gap:9px"><div style="display:flex;align-items:center;gap:16px;margin-bottom:2px">${ring}<div><div class="lab">Chapter 1</div><div style="font-family:var(--fd);font-size:26px;line-height:30px;font-weight:600">A harbour of our own</div><div style="font-size:13px;font-weight:700;color:var(--soft)">Grow a village that feeds itself and trades with the clans.</div></div></div>
    ${goal(img('bread', 30), 'Make enough food for 3 days in a row', G.food ? 3 : streak, 3, G.food, ' days')}${goal(img('sprig', 30), 'Reach 50 Sprigs', Math.floor(st.pop), 50, G.pop50)}${goal(line('ship', 28, '#1f6f8a'), 'Make a profit from a trade trip', G.profit ? 1 : 0, 1, G.profit)}
    <div style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:14px;border:1.5px dashed var(--line);font-size:13px;font-weight:800"><span style="color:var(--soft)">Reward</span>${img('glim', 22)}<span>300 Glim</span><span style="color:var(--soft)">·</span><span>Chapter 2 and a new clan are coming in a later update</span></div></div>`;
  const d = daily(); const doneN = d.tasks.filter(t => t.done).length;
  const msLeft = (() => { const n = new Date(), m = new Date(n); m.setHours(24, 0, 0, 0); return m - n; })(); const hl = Math.floor(msLeft / 3600000), ml = Math.floor(msLeft / 60000) % 60;
  const tasks = `<div class="panel" style="flex:1"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span class="lab">Today's tasks · ${doneN} of 3</span><span style="display:flex;align-items:center;gap:10px"><span class="chip" style="background:rgba(246,186,72,0.22);color:#8a5a10">${img('sun', 16)}${d.streak}-day streak</span><span style="font-size:12px;font-weight:800;color:var(--soft)">New tasks in ${hl} h ${ml} min</span></span></div>
    <div class="tasks-row" style="display:flex;gap:10px">${d.tasks.map(t => { const T = TASKS.find(x => x.id === t.id); const ic = T.icon === 'ship' ? line('ship', 30, '#1f6f8a') : T.icon === 'happy' ? line('happy', 28, '#c98a1e') : img(T.icon, 32);
      return `<div class="task ${t.done ? 'done' : ''}"><div style="display:flex;align-items:center;justify-content:space-between"><span style="width:34px;height:34px;display:flex;align-items:center;justify-content:center">${ic}</span>${t.done ? '<span class="chip" style="background:rgba(38,128,78,0.16);color:var(--good)">✓ Done</span>' : `<span class="chip" style="background:rgba(42,46,58,0.07);color:var(--soft)">${Math.floor(t.prog)} / ${t.n}</span>`}</div><div style="font-size:14px;font-weight:800;line-height:1.35">${T.text.replace('{n}', t.n)}</div><div style="margin-top:auto;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:var(--soft)">${img('glim', 16)}${T.reward} Glim</div></div>`; }).join('')}</div>
    <div style="font-size:12px;font-weight:700;color:var(--soft)">Finish all three on a day to grow your streak. Tasks change every real day at midnight.</div></div>`;
  const filt = window.__logFilter || 'all';
  const isTrade = m => /ship|clan|contract|deal|sold|Weavers|Herons/i.test(m.msg);
  const items = st.log.filter(m => filt === 'all' || (filt === 'trade' ? isTrade(m) : !isTrade(m))).slice(0, 60);
  const groups = []; for (const m of items) { const k = m.y + '-' + m.s + '-' + m.d; let gr = groups[groups.length - 1]; if (!gr || gr.k !== k) { gr = { k, m, items: [] }; groups.push(gr); } gr.items.push(m); }
  const iconFor = m => /ship|Ship/.test(m.msg) ? line('ship', 22, '#1f6f8a') : /Sprig/.test(m.msg) ? img('sprig', 28) : /plank|contract/i.test(m.msg) ? img('planks', 28) : /food|fish|hungry|Winter/i.test(m.msg) ? img('fish', 28) : /Glim|fee|loan|interest|treasury/i.test(m.msg) ? img('glim', 26) : img('logs', 26);
  const dotC = m => m.cls === 'good' ? 'var(--good)' : m.cls === 'warn' ? 'var(--warn)' : 'var(--accent)';
  const logList = groups.map(gr => `<div style="display:flex;flex-direction:column;gap:12px"><div style="font-size:12px;font-weight:800;color:var(--soft);padding-top:4px">${gr.m.d === st.day ? 'Today' : `${CI.SEASONS[gr.m.s]} day ${((gr.m.d - 1) % CI.DAYS_PER_SEASON) + 1}, year ${gr.m.y}`}</div>${gr.items.map(m => `<div class="logi"><div class="ic">${iconFor(m)}<i style="background:${dotC(m)}"></i></div><div style="flex:1;min-width:0;padding-top:2px;font-size:14px;font-weight:700;line-height:1.35">${esc(m.msg)}</div></div>`).join('')}</div>`).join('') || '<div style="font-size:14px;font-weight:700;color:var(--soft)">Nothing has happened yet.</div>';
  const logPanel = (h) => `<div class="panel" style="${h}gap:14px"><div style="display:flex;align-items:center;justify-content:space-between"><span class="lab">Island log</span><div style="display:flex;gap:4px">${[['all', 'All'], ['trade', 'Trade'], ['village', 'Village']].map(([k, n]) => `<button type="button" class="chip" data-lf="${k}" style="border:none;cursor:pointer;background:${filt === k ? 'var(--ink)' : 'rgba(42,46,58,0.07)'};color:${filt === k ? '#fff' : 'var(--soft)'}">${n}</button>`).join('')}</div></div><div style="display:flex;flex-direction:column;gap:14px;overflow:auto;min-height:0">${logList}</div></div>`;
  const body = tab === 'goals' ? `<div class="scr-body" style="display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:20px"><div style="display:flex;flex-direction:column;gap:16px">${chapter}${tasks}</div>${logPanel('height:100%;box-sizing:border-box;')}</div>`
    : `<div class="scr-body">${logPanel('')}</div>`;
  return `<section class="scr" role="dialog" aria-label="Goals and log">${sheetHead(`Campaign · year ${st.year}`, 'Goals and island log', tabsHtml([['goals', 'Goals'], ['log', 'Full log']], tab, 'data-gtab'))}${body}</section>`;
}
function bindScreen() {
  const el = $('screen');
  for (const x of el.querySelectorAll('[data-x]')) x.onclick = closeScreen;
  for (const b of el.querySelectorAll('[data-mclan]')) b.onclick = () => { screenArg = b.dataset.mclan; renderScreen(true); };
  for (const b of el.querySelectorAll('[data-trade]')) b.onclick = () => openMap(screenArg, b.dataset.trade);
  const ld = el.querySelector('[data-loaddeal]'); if (ld) ld.onclick = () => { const d = st.deal; openMap('herons'); plan.deal = Math.min(d.qty - d.delivered, Math.floor(st.stock[d.good]), CI.SHIP_CAPACITY); clampPlan(); renderPlanner(); };
  const lc = el.querySelector('[data-loadcontract]'); if (lc) lc.onclick = () => { const k = st.contract; openMap('reed'); plan.contract = Math.max(0, Math.min(k.qty - k.delivered, Math.floor(st.stock[k.good]), CI.SHIP_CAPACITY)); renderPlanner(); };
  const ac = el.querySelector('[data-accept]'); if (ac) ac.onclick = () => { CI.acceptContract(st); afterTick(); renderScreen(); renderNav(); };
  const dc = el.querySelector('[data-decline]'); if (dc) dc.onclick = () => { CI.declineContract(st); afterTick(); renderScreen(); renderNav(); };
  const tx = $('sTax'); if (tx) { tx.oninput = () => { tx.style.setProperty('--f', (tx.value - 0.5) / 1.5 * 100 + '%'); CI.setTax(st, +tx.value); renderScreen(true); $('sTax') && $('sTax').focus(); }; }
  const wg = $('sWage'); if (wg) { wg.oninput = () => { wg.style.setProperty('--f', (wg.value - 0.8) / 0.7 * 100 + '%'); CI.setWage(st, +wg.value); renderScreen(true); $('sWage') && $('sWage').focus(); }; }
  const br = el.querySelector('[data-borrow]'); if (br) br.onclick = () => { const r = CI.borrow(st, 100); if (!r.ok) note(r.why, 'warn'); afterTick(); renderScreen(); };
  const rp = el.querySelector('[data-repay]'); if (rp) rp.onclick = () => { CI.repay(st, st.loan); afterTick(); renderScreen(); };
  for (const b of el.querySelectorAll('[data-gtab]')) b.onclick = () => { screenArg = b.dataset.gtab; renderScreen(true); };
  for (const b of el.querySelectorAll('[data-lf]')) b.onclick = () => { window.__logFilter = b.dataset.lf; renderScreen(true); };
}

// ------------------------------------------------------------------ flow
function setSpeed(v) { if (!running) return; if (v > 0) lastSpeed = v; speed = v; renderTop(); }
function begin(isNew) {
  $('title').classList.add('out'); setTimeout(() => $('title').classList.add('hidden'), 800);
  world.controls.autoRotate = false; $('ui').classList.remove('off');
  running = true; speed = 0; acc = 0;
  seen = { day: st.day, season: st.season, report: st.lastReport, log: st.log[0] };
  world.setSeason(SEASON_NAMES[st.season], true);
  if (isNew) { world.intro(); setTimeout(() => { if (running && speed === 0 && !modalOpen) setSpeed(1); }, 2200); }
  else { world.flyHome(); setTimeout(() => { if (running && speed === 0 && !modalOpen) setSpeed(1); }, 900); }
  for (const h of st.hintQueue.splice(0)) hintQ.push(h); hintT = isNew ? 3 : 1.5;
  ensureHistory(); daily(); lastProd = null; lastSold = null; lastBuilds = null; trackTasks(); plan = null;
  refresh(); save();
}
function newGame() {
  if (placing) exitPlace(); select(null); closeMap(); closeScreen();
  st = CI.newGame('mistward-' + Date.now()); acc = 0; shownGlim = st.glim; hintQ.length = 0; closeHint();
  world.reset(); world.update(st, 0, 0, 0); begin(true);
}
function afterTick() {
  trackTasks();
  if (st.day !== seen.day) {
    seen.day = st.day; recordDay(); if (st.happy >= 60) taskEvent('happy', 1);
    const y = st.yesterday, wh = st.buildings.find(b => b.type === 'warehouse' && b.done);
    if (y && wh && y.tax > 0.5) { world.floatAt(wh.q, wh.r, 'glim', '+' + Math.round(y.tax), '#1e6b41'); const k = document.querySelector('[data-tip="glim"]'); k.classList.remove('flash'); void k.offsetWidth; k.classList.add('flash'); }
    save();
  }
  if (st.season !== seen.season) { seen.season = st.season; world.setSeason(SEASON_NAMES[st.season]); }
  if (st.log[0] !== seen.log) {
    const fresh = []; for (const m of st.log) { if (m === seen.log) break; fresh.push(m); } seen.log = st.log[0];
    for (const m of fresh.reverse()) if (!/^Started building/.test(m.msg)) note(m.msg, m.cls);
  }
  if (st.hintQueue.length) for (const h of st.hintQueue.splice(0)) hintQ.push(h);
  if (st.goalDone && !U().chapterPaid) { U().chapterPaid = true; st.glim += 300; note('Chapter 1 complete! The clans send 300 Glim as thanks.', 'good'); }
  if (st.lastReport !== seen.report) { seen.report = st.lastReport; if (placing) exitPlace(); if (mapOn) closeMap(); closeScreen(); showReport(st.lastReport); }
  uiDirty = true;
}
let uiDirty = true;
world.onBuilt = b => { const k = document.querySelector(`[data-tip="sprigs"]`); if (b.type === 'house') { k.classList.remove('bump'); void k.offsetWidth; k.classList.add('bump'); } if (selectedId === b.id) renderInspector(); };

addEventListener('keydown', e => {
  if (!running) return;
  if (e.key === 'Escape') { if (modalOpen) { if ($('repGo')) return; closeModal(); } else if (mapOn) closeMap(); else if (screenOn) closeScreen(); else if (placing) exitPlace(); else if (selectedId != null) select(null); else openMenu(); return; }
  if (modalOpen) return;
  if (e.key === ' ') { e.preventDefault(); setSpeed(speed ? 0 : lastSpeed); }
  const k = e.key.toLowerCase(); if (k === 't') mapOn ? closeMap() : openMap(); if (k === 'm') screenOn === 'market' ? closeScreen() : openScreen('market'); if (k === 'f') screenOn === 'treasury' ? closeScreen() : openScreen('treasury'); if (k === 'g') screenOn === 'goals' ? closeScreen() : openScreen('goals');
  if (e.key === '1') setSpeed(1); if (e.key === '2') setSpeed(2); if (e.key === '3') setSpeed(4);
});
addEventListener('beforeunload', () => save());
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ------------------------------------------------------------------ loop
let lastT = performance.now(), clockT = 0;
function frame(now) {
  const rawDt = Math.min(0.5, (now - lastT) / 1000), dt = Math.min(0.1, rawDt); lastT = now;
  if (running && speed > 0 && !modalOpen) {
    acc += dt * speed * CI.TICKS_PER_DAY / DAY_SECONDS;
    let n = 0; while (acc >= 1 && n < 8) { CI.tick(st); acc -= 1; n++; afterTick(); if (modalOpen) { acc = Math.min(acc, 0.999); break; } }
  }
  handleHover();
  const dayF = ((st.tick % CI.TICKS_PER_DAY) + acc) / CI.TICKS_PER_DAY;
  world.update(st, acc, running ? (modalOpen ? 0 : speed) : 1, dayF);
  if (uiDirty) { uiDirty = false; refresh(); }
  // Glim counts up smoothly
  const d = st.glim - shownGlim; if (Math.abs(d) > 0.5) { shownGlim += d * Math.min(1, rawDt * 5); } else shownGlim = st.glim; $('vGlim').textContent = fmt(shownGlim);
  clockT += rawDt; if (clockT > 0.5) { clockT = 0; if (running) { renderClock(); renderStatus(); } }
  if (placing) positionPlaceCard();
  if (mapOn) positionMap();
  if (hintT > 0) { hintT -= rawDt; if (hintT <= 0) { if (hintShown) closeHint(); else showNextHint(); } }
  else if (!hintShown && hintQ.length) showNextHint();
  requestAnimationFrame(frame);
}

// title screen
refresh();
$('btnContinue').classList.toggle('hidden', !loadSave());
$('btnContinue').onclick = () => begin(false);
let newArmed = false;
$('btnNew').onclick = () => {
  if (loadSave() && !newArmed) { newArmed = true; $('btnNew').textContent = 'Tap again to start over'; return; }
  st = CI.newGame('mistward-' + Date.now()); shownGlim = st.glim; world.reset(); begin(true);
};
world.update(st, 0, 1, 0.3);
world.titleView(); world.controls.autoRotate = true; world.controls.autoRotateSpeed = 0.35;
if (!loadSave()) $('btnNew').classList.remove('ghost');
$('title').classList.remove('hidden');
$('loading').classList.add('out'); setTimeout(() => $('loading').remove(), 700);
window.__game = { openMap, closeMap, openScreen, closeScreen, get plan() { return plan; }, get st() { return st; }, world, setSpeed, enterPlace, exitPlace, doBuild, select, get speed() { return speed; }, effs: () => effs, tickN: n => { for (let i = 0; i < n; i++) { CI.tick(st); afterTick(); } }, begin, closeModal };
requestAnimationFrame(frame);

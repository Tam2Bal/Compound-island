/* Compound Island — Milestone 1 economic simulation.
   Pure logic, no DOM. Works in the browser (window.CI) and in Node (module.exports).
   All state is plain JSON so it can be saved and restored exactly. */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ constants
  const TICKS_PER_DAY = 48;          // 1 tick = 2.5 real seconds at 1x (1 day = 2 minutes)
  const DAYS_PER_SEASON = 12;
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
  const MAP_RADIUS = 7;
  const MAP_SEED = 'mistward-1';

  const GOODS = {
    fish:   { name: 'Fish',   food: 1 },
    wheat:  { name: 'Wheat' },
    flour:  { name: 'Flour' },
    bread:  { name: 'Bread',  food: 2 },
    logs:   { name: 'Logs' },
    planks: { name: 'Planks' },
  };
  const GOOD_KEYS = Object.keys(GOODS);

  // Starting values: tuned by the balance bots (see tests/).
  const BUILDINGS = {
    house:     { name: 'House', workers: 0, cost: { glim: 40, planks: 4 }, upkeep: 0, terrain: ['grass'], housing: 5,
                 desc: 'Room for 5 Sprigs. Needed for the village to grow.' },
    fishing:   { name: 'Fishing hut', workers: 3, cost: { glim: 60, planks: 2 }, upkeep: 1, terrain: ['grass', 'forest'], coast: true,
                 out: { fish: 6 }, desc: '6 fish a day. Coast only. Huts close together share the fish (overfishing). Winter −30%.' },
    farm:      { name: 'Wheat farm', workers: 4, cost: { glim: 50 }, upkeep: 1, terrain: ['grass'],
                 out: { wheat: 10 }, desc: '10 wheat a day × soil quality (0.7–1.2). Winter −40%.' },
    mill:      { name: 'Mill', workers: 2, cost: { glim: 80, planks: 6 }, upkeep: 2, terrain: ['grass'],
                 inp: { wheat: 10 }, out: { flour: 10 }, desc: 'Turns 10 wheat into 10 flour a day. Next to the river: ×1.25.' },
    bakery:    { name: 'Bakery', workers: 3, cost: { glim: 90, planks: 6 }, upkeep: 2, terrain: ['grass'],
                 inp: { flour: 10 }, out: { bread: 10 }, desc: 'Turns 10 flour into 10 bread a day. Bread feeds 2 and makes Sprigs happier.' },
    woodcutter:{ name: 'Woodcutter', workers: 2, cost: { glim: 40 }, upkeep: 1, terrain: ['forest'],
                 out: { logs: 6 }, desc: '6 logs a day. Must stand in forest; more forest around = faster.' },
    sawmill:   { name: 'Sawmill', workers: 2, cost: { glim: 70, logs: 4 }, upkeep: 1, terrain: ['grass'],
                 inp: { logs: 6 }, out: { planks: 6 }, desc: 'Turns 6 logs into 6 planks a day. Planks are needed for most buildings.' },
    warehouse: { name: 'Warehouse', workers: 1, cost: { glim: 60, planks: 6 }, upkeep: 1, terrain: ['grass'], storage: 100, reach: 4,
                 desc: '+100 storage for every good. Buildings within 4 hexes work at full speed; outside reach only 60%.' },
    dock:      { name: 'Dock', workers: 2, cost: { glim: 100, planks: 10 }, upkeep: 2, terrain: ['grass', 'forest'], coast: true, ship: true,
                 desc: 'Comes with one trade ship (carries 60 goods). Needed to trade with the clans.' },
  };
  const BUILD_ORDER = ['house', 'fishing', 'farm', 'mill', 'bakery', 'woodcutter', 'sawmill', 'warehouse', 'dock'];

  const BASE_STORAGE = 50;
  const LABOUR_SHARE = 0.6;          // share of Sprigs who can work
  const FOOD_PER_SPRIG = 0.5;        // food units per Sprig per day
  const SHIP_CAPACITY = 60;
  const LOAN_MAX = 400, LOAN_RATE = 0.05;   // per season
  const HEAD_TAX = 0.6, INCOME_TAX = 1.2;   // Glim per Sprig / per employed Sprig per day at tax level 1.0
  const WAGE = 1.0;                         // Glim per worker per day at wage level 1.0
  const OUT_OF_REACH = 0.6;
  const PRICE_MIN = 0.4, PRICE_MAX = 2.5;

  // Clan personalities are pure data. bid = what they pay you, ask = what they charge you.
  const CLANS = {
    reed: {
      name: 'Reed Weavers', style: 'Reliable partner', travelDays: 1,
      alpha: 0.12, k: 0.5, bidMul: 0.89, askMul: 1.12, regen: 0.10, noise: 0, shock: 0,
      goods: { fish: [3, 200], wheat: [2, 200], flour: [4.5, 180], bread: [7, 140], logs: [2, 200], planks: [9, 160] },
      blurb: 'Stable prices and long contracts. Rewards reliable deliveries.',
    },
    herons: {
      name: 'Cloud Herons', style: 'Opportunistic trader', travelDays: 1.5,
      alpha: 0.45, k: 1.0, bidMul: 0.89, askMul: 1.12, regen: 0.18, noise: 0.08, shock: 0.6,
      goods: { fish: [3.5, 70], wheat: [2.2, 80], flour: [5, 60], bread: [9, 50], logs: [2.5, 80], planks: [10, 60] },
      blurb: 'Prices jump with shortages and gluts. Occasional high-value deals.',
    },
  };

  const HINTS = {
    shortage: 'Shortage: your Sprigs need more food than the island makes. Unhappy Sprigs grow slower and some may leave.',
    supply: 'Supply and demand: the more you sell to one clan, the lower its price falls. Spreading sales out earns more.',
    valueChain: 'Value chain: wheat is cheap, flour is worth more, bread most of all. Each step adds value — and needs workers.',
    unemployment: 'Unemployment: Sprigs without a job pay less tax and are unhappy. New buildings create jobs.',
    interest: 'Interest: a loan lets you build now, but every season it costs 5% extra until you repay it.',
    contract: 'Fixed price vs market: a contract guarantees your price even if the market falls — but also if it rises.',
    overfishing: 'Shared resource: fishing huts close together compete for the same fish, so each one catches less.',
    storage: 'Storage full: production stops when there is nowhere to put the goods. Sell, use, or build a warehouse.',
    tax: 'Tax trade-off: higher taxes bring more Glim now, but unhappy Sprigs grow slower and pay less later.',
  };

  // ------------------------------------------------------------------ utils
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rand(st) { // mulberry32 with state stored in the game state (so save/load stays deterministic)
    let t = (st.rng = (st.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function gauss(st) { const u = Math.max(1e-9, rand(st)), v = rand(st); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const key = (q, r) => q + ',' + r;
  const hexDist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;

  // ------------------------------------------------------------------ map
  function genMap() {
    const st = { rng: hashStr(MAP_SEED) | 0 };
    // value noise on a coarse lattice
    const lattice = {};
    const lat = (i, j) => { const k = i + ':' + j; if (!(k in lattice)) lattice[k] = rand(st); return lattice[k]; };
    const noise = (x, y, s) => {
      const fx = x / s, fy = y / s, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
      const sm = t => t * t * (3 - 2 * t);
      const a = lat(i, j), b = lat(i + 1, j), c = lat(i, j + 1), d = lat(i + 1, j + 1);
      return (a + (b - a) * sm(tx)) + ((c + (d - c) * sm(tx)) - (a + (b - a) * sm(tx))) * sm(ty);
    };
    const tiles = {};
    for (let q = -MAP_RADIUS; q <= MAP_RADIUS; q++) for (let r = -MAP_RADIUS; r <= MAP_RADIUS; r++) {
      if (Math.abs(q + r) > MAP_RADIUS) continue;
      const x = Math.sqrt(3) * (q + r / 2), y = 1.5 * r;
      const d = hexDist({ q, r }, { q: 0, r: 0 }) / MAP_RADIUS;
      const n = noise(x + 20, y + 20, 4.5);
      const land = d * 0.95 - (n - 0.5) * 0.45 < 0.86;
      tiles[key(q, r)] = { q, r, t: land ? 'grass' : 'sea', fert: 1 };
    }
    // forest: noise patches, biased to the north-east
    for (const k in tiles) { const h = tiles[k]; if (h.t !== 'grass') continue;
      const x = Math.sqrt(3) * (h.q + h.r / 2), y = 1.5 * h.r;
      const f = noise(x + 70, y + 5, 3) + (x - y) * 0.035;
      if (f > 0.66 && hexDist(h, { q: 0, r: 0 }) > 1) h.t = 'forest';
      h.fert = Math.round((0.7 + 0.5 * noise(x + 140, y + 90, 2.5)) * 100) / 100;
    }
    // river: walk from near the centre towards the south-west coast
    let cur = { q: 1, r: 1 };
    for (let i = 0; i < 12; i++) {
      const h = tiles[key(cur.q, cur.r)]; if (!h || h.t === 'sea') break;
      if (hexDist(cur, { q: 0, r: 0 }) >= 1) h.t = 'river';
      const opts = [[-1, 1], [0, 1], [-1, 0]];
      const o = opts[Math.floor(rand(st) * opts.length)];
      cur = { q: cur.q + o[0], r: cur.r + o[1] };
    }
    // village centre stays grass
    for (const k in tiles) { const h = tiles[k]; if (hexDist(h, { q: 0, r: 0 }) <= 1 && h.t !== 'river') { h.t = 'grass'; h.fert = Math.max(h.fert, 0.9); } }
    // coast flag
    for (const k in tiles) { const h = tiles[k]; if (h.t === 'sea' || h.t === 'river') continue;
      h.coast = DIRS.some(([dq, dr]) => { const n = tiles[key(h.q + dq, h.r + dr)]; return !n || n.t === 'sea'; }); }
    return tiles;
  }

  // ------------------------------------------------------------------ new game
  function newGame(seed) {
    const tiles = genMap();
    const st = {
      v: 1, seed: seed || 'm1', rng: hashStr(seed || 'm1') | 0,
      tick: 0, day: 1, season: 0, year: 1,
      tiles, buildings: [], nextId: 1,
      stock: { fish: 80, wheat: 0, flour: 0, bread: 0, logs: 10, planks: 20 },
      glim: 500, pop: 40, happy: 62, taxLevel: 1.0, wageLevel: 1.0,
      loan: 0, ships: [], clans: {}, contract: null, deal: null,
      stats: null, seasonStats: [], reports: [], lastReport: null,
      hintsSeen: {}, hintQueue: [], log: [], foodDaysLog: [],
      goals: { food: false, pop50: false, profit: false }, goalDone: false,
      today: null, unpaid: 0, lastShortage: 0,
    };
    for (const id in CLANS) {
      const c = CLANS[id], m = {};
      for (const g in c.goods) m[g] = { base: c.goods[g][0], desired: c.goods[g][1], stock: c.goods[g][1], price: c.goods[g][0], target: c.goods[g][0] };
      st.clans[id] = { market: m, friendship: 50, shockGood: null, shockMul: 1, sold: {}, startPrices: {} };
    }
    // starting village: 8 houses around the centre, a warehouse at the centre, a farm and a fishing hut
    const free = t => t && t.t === 'grass' && !occupied(st, t.q, t.r);
    placeFree(st, 'warehouse', 0, 0);
    const ring = Object.values(tiles).filter(t => t.t === 'grass' && hexDist(t, { q: 0, r: 0 }) <= 2 && !(t.q === 0 && t.r === 0))
      .sort((a, b) => hexDist(a, { q: 0, r: 0 }) - hexDist(b, { q: 0, r: 0 }) || a.q - b.q || a.r - b.r);
    let houses = 0; for (const t of ring) { if (houses >= 8) break; if (free(t)) { placeFree(st, 'house', t.q, t.r); houses++; } }
    const farmSpot = bestSpot(st, 'farm'); if (farmSpot) placeFree(st, 'farm', farmSpot.q, farmSpot.r);
    const fishSpot = bestSpot(st, 'fishing'); if (fishSpot) placeFree(st, 'fishing', fishSpot.q, fishSpot.r);
    beginSeasonStats(st);
    beginDay(st);
    logMsg(st, 'Your Sprigs arrive on the island. Food is running low: 40 Sprigs eat 20 a day, the fishing hut catches 6.', 'warn');
    hint(st, 'shortage');
    return st;
  }

  function logMsg(st, msg, cls) { st.log.unshift({ d: st.day, s: st.season, y: st.year, msg, cls: cls || '' }); if (st.log.length > 120) st.log.length = 120; }
  function hint(st, id) { if (st.hintsSeen[id]) return; st.hintsSeen[id] = true; st.hintQueue.push({ id, text: HINTS[id] }); }

  // ------------------------------------------------------------------ helpers
  function occupied(st, q, r) { return st.buildings.some(b => b.q === q && b.r === r); }
  function tileAt(st, q, r) { return st.tiles[key(q, r)]; }
  function neighbours(st, h) { return DIRS.map(([dq, dr]) => st.tiles[key(h.q + dq, h.r + dr)]).filter(Boolean); }
  function storageCap(st) { return BASE_STORAGE + st.buildings.filter(b => b.type === 'warehouse' && b.done).length * BUILDINGS.warehouse.storage; }
  function housing(st) { return st.buildings.filter(b => b.type === 'house' && b.done).length * BUILDINGS.house.housing; }
  function labour(st) { return Math.floor(st.pop * LABOUR_SHARE); }
  function seasonName(st) { return SEASONS[st.season]; }
  function isWinter(st) { return st.season === 3; }

  function canPlace(st, type, q, r) {
    const def = BUILDINGS[type], t = tileAt(st, q, r);
    if (!t) return 'Off the map';
    if (occupied(st, q, r)) return 'Already built here';
    if (!def.terrain.includes(t.t)) return type === 'woodcutter' ? 'Woodcutters must stand in forest' : 'Needs ' + def.terrain.join(' or ') + ' ground';
    if (def.coast && !t.coast) return 'Must be on the coast';
    return null;
  }
  function canAfford(st, type) {
    const c = BUILDINGS[type].cost;
    for (const k in c) { if (k === 'glim') { if (st.glim < c[k]) return false; } else if ((st.stock[k] || 0) < c[k]) return false; }
    return true;
  }
  function placeFree(st, type, q, r) { // used for the starting village
    st.buildings.push({ id: st.nextId++, type, q, r, done: true, buildLeft: 0, assigned: 0, paused: false, prio: 1, acc: {}, eff: 1, why: [] });
    if (BUILDINGS[type].ship) st.ships.push({ dock: st.nextId - 1, state: 'home', trip: null });
  }

  // terrain efficiency for a building at a hex
  function terrainEff(st, type, q, r, excludeId) {
    const t = tileAt(st, q, r); if (!t) return 0;
    if (type === 'farm') return t.fert;
    if (type === 'mill') return neighbours(st, t).some(n => n.t === 'river') ? 1.25 : 1;
    if (type === 'woodcutter') {
      const n = neighbours(st, t).filter(n => n.t === 'forest' && !st.buildings.some(b => b.q === n.q && b.r === n.r)).length;
      return Math.min(1.2, 0.6 + 0.15 * n);
    }
    if (type === 'fishing') {
      const near = st.buildings.filter(b => b.type === 'fishing' && b.id !== excludeId && !(b.q === q && b.r === r) && hexDist(b, t) <= 2).length;
      return 1 / (1 + 0.3 * near);
    }
    return 1;
  }
  function inReach(st, q, r) {
    return st.buildings.some(b => b.type === 'warehouse' && b.done && hexDist(b, { q, r }) <= BUILDINGS.warehouse.reach);
  }
  function bestSpot(st, type) { // simple placement helper for the bots and the starting village
    let best = null, bestScore = -1;
    for (const k in st.tiles) {
      const t = st.tiles[k];
      if (canPlace(st, type, t.q, t.r)) continue;
      let s = terrainEff(st, type, t.q, t.r) * (inReach(st, t.q, t.r) ? 1 : OUT_OF_REACH);
      if (type === 'house') s = 1 / (1 + hexDist(t, { q: 0, r: 0 }));
      if (type === 'warehouse') { // prefer spots that bring unreached buildings into reach
        s = st.buildings.filter(b => !inReach(st, b.q, b.r) && hexDist(b, t) <= 4).length + 0.01 / (1 + hexDist(t, { q: 0, r: 0 }));
      }
      s -= hexDist(t, { q: 0, r: 0 }) * 0.001; // tie-break: closer to village
      if (s > bestScore) { bestScore = s; best = t; }
    }
    return best;
  }

  // ------------------------------------------------------------------ player actions
  function build(st, type, q, r) {
    const why = canPlace(st, type, q, r); if (why) return { ok: false, why };
    if (!canAfford(st, type)) return { ok: false, why: 'Not enough Glim or materials' };
    const c = BUILDINGS[type].cost;
    for (const k in c) { if (k === 'glim') { st.glim -= c[k]; st.stats.expense.construction += c[k]; } else st.stock[k] -= c[k]; }
    st.buildings.push({ id: st.nextId++, type, q, r, done: false, buildLeft: TICKS_PER_DAY, assigned: 0, paused: false, prio: 1, acc: {}, eff: 0, why: [] });
    logMsg(st, 'Started building a ' + BUILDINGS[type].name + '.');
    if (type === 'fishing' && terrainEff(st, 'fishing', q, r, st.nextId - 1) < 1) hint(st, 'overfishing');
    if (type === 'mill' || type === 'bakery') hint(st, 'valueChain');
    return { ok: true, id: st.nextId - 1 };
  }
  function demolish(st, id) {
    const i = st.buildings.findIndex(b => b.id === id); if (i < 0) return { ok: false };
    const b = st.buildings[i];
    if (b.type === 'dock' && st.ships.some(s => s.dock === id && s.state !== 'home')) return { ok: false, why: 'The ship is still at sea' };
    const refund = Math.round((BUILDINGS[b.type].cost.glim || 0) * 0.25);
    st.glim += refund; st.buildings.splice(i, 1);
    st.ships = st.ships.filter(s => s.dock !== id);
    logMsg(st, 'Demolished ' + BUILDINGS[b.type].name + ' (+' + refund + ' Glim back).');
    return { ok: true };
  }
  function setPaused(st, id, p) { const b = st.buildings.find(b => b.id === id); if (b) b.paused = !!p; }
  function setPrio(st, id, p) { const b = st.buildings.find(b => b.id === id); if (b) b.prio = clamp(p, 0, 2); }
  function setTax(st, v) { st.taxLevel = clamp(Math.round(v * 10) / 10, 0.5, 2); if (st.taxLevel > 1.2) hint(st, 'tax'); }
  function setWage(st, v) { st.wageLevel = clamp(Math.round(v * 10) / 10, 0.8, 1.5); }
  function borrow(st, amt) {
    amt = Math.floor(Math.min(amt, LOAN_MAX - st.loan)); if (amt <= 0) return { ok: false, why: 'Loan limit reached' };
    st.loan += amt; st.glim += amt; logMsg(st, 'Borrowed ' + amt + ' Glim from the Clan Bank (5% interest per season).'); hint(st, 'interest');
    return { ok: true };
  }
  function repay(st, amt) {
    amt = Math.floor(Math.min(amt, st.loan, st.glim)); if (amt <= 0) return { ok: false };
    st.loan -= amt; st.glim -= amt; logMsg(st, 'Repaid ' + amt + ' Glim of the loan.', 'good'); return { ok: true };
  }

  // market quotes
  function clanPrice(st, clan, g) { return st.clans[clan].market[g].price; }
  function bid(st, clan, g) { return clanPrice(st, clan, g) * CLANS[clan].bidMul; }
  function ask(st, clan, g) { return clanPrice(st, clan, g) * CLANS[clan].askMul; }
  // execute a sale of q units with instant price impact; returns revenue
  function execSell(st, clan, g, q) {
    if (q <= 0) return 0;
    const m = st.clans[clan].market[g], c = CLANS[clan];
    const p0 = m.price; m.stock += q;
    const p1 = clamp(p0 * Math.pow((m.stock - q) / m.stock, c.k * 0.6), m.base * PRICE_MIN, m.base * PRICE_MAX);
    m.price = p1;
    return q * c.bidMul * (p0 + p1) / 2;
  }
  function execBuy(st, clan, g, q, budget) {
    const m = st.clans[clan].market[g], c = CLANS[clan];
    q = Math.min(q, Math.floor(m.stock * 0.5));
    // shrink q until affordable
    for (; q > 0; q--) {
      const p0 = m.price, p1 = clamp(p0 * Math.pow(m.stock / (m.stock - q), c.k * 0.6), m.base * PRICE_MIN, m.base * PRICE_MAX);
      const cost = q * c.askMul * (p0 + p1) / 2;
      if (cost <= budget) { m.stock -= q; m.price = p1; return { q, cost }; }
    }
    return { q: 0, cost: 0 };
  }

  function idleShip(st) { return st.ships.find(s => s.state === 'home' && st.buildings.some(b => b.id === s.dock && b.done)); }
  // order = { clan, sell: {g:q}, buy: {g:q}, contract: q, deal: q }
  function sendShip(st, order) {
    const ship = idleShip(st); if (!ship) return { ok: false, why: 'No ship in port (build a dock)' };
    const clan = order.clan; if (!CLANS[clan]) return { ok: false, why: 'Unknown clan' };
    const load = {}; let total = 0;
    const add = (g, q) => { q = Math.floor(Math.max(0, q || 0)); if (!q) return; const have = Math.floor(st.stock[g] - (load[g] || 0)); q = Math.min(q, have, SHIP_CAPACITY - total); if (q <= 0) return 0; load[g] = (load[g] || 0) + q; total += q; return q; };
    const sell = {}; for (const g in (order.sell || {})) { const q = add(g, order.sell[g]); if (q) sell[g] = q; }
    let contract = 0, deal = 0;
    if (order.contract && st.contract && clan === 'reed') contract = add(st.contract.good, order.contract) || 0;
    if (order.deal && st.deal && st.deal.clan === clan) deal = add(st.deal.good, order.deal) || 0;
    const buyTotal = Object.values(order.buy || {}).reduce((a, b) => a + (b || 0), 0);
    if (total === 0 && buyTotal === 0) return { ok: false, why: 'Nothing to sell or buy' };
    for (const g in load) st.stock[g] -= load[g];
    const buy = {}; let room = SHIP_CAPACITY; for (const g in (order.buy || {})) { const q = Math.min(Math.floor(order.buy[g] || 0), room); if (q > 0) { buy[g] = q; room -= q; } }
    const travel = Math.round(CLANS[clan].travelDays * TICKS_PER_DAY);
    ship.state = 'out'; ship.trip = { clan, sell, buy, contract, deal, arriveAt: st.tick + travel, returnAt: st.tick + 2 * travel, cargoBack: {}, result: null };
    logMsg(st, 'Ship sailed to the ' + CLANS[clan].name + ' with ' + total + ' goods.');
    return { ok: true };
  }

  function acceptContract(st) { if (st.contract && !st.contract.accepted) { st.contract.accepted = true; logMsg(st, 'Contract signed with the Reed Weavers.', 'good'); hint(st, 'contract'); } }
  function declineContract(st) { if (st.contract && !st.contract.accepted) { st.contract = null; logMsg(st, 'Declined the Reed Weavers contract.'); } }

  // ------------------------------------------------------------------ simulation step
  function beginDay(st) {
    st.today = { produced: {}, consumed: {}, food: 0, foodNeed: 0 };
  }
  function beginSeasonStats(st) {
    st.stats = {
      income: { tax: 0, trade: 0, contract: 0, loan: 0 },
      expense: { wages: 0, upkeep: 0, construction: 0, interest: 0, trade: 0, fees: 0 },
      produced: {}, consumed: {}, popStart: st.pop, glimStart: st.glim, shortageDays: 0, unemployedSum: 0, days: 0,
      sold: {}, bought: {}, startPrices: {}, happySum: 0,
    };
    for (const id in st.clans) { st.stats.startPrices[id] = {}; for (const g in st.clans[id].market) st.stats.startPrices[id][g] = st.clans[id].market[g].price; }
  }

  function assignWorkers(st) {
    let free = labour(st);
    // buildings whose every output is already at the storage limit go last: their workers would only stand around
    const cap = storageCap(st);
    const blocked = b => { const o = BUILDINGS[b.type].out; return o && Object.keys(o).every(g => st.stock[g] >= cap - 0.01); };
    const active = st.buildings.filter(b => b.done && BUILDINGS[b.type].workers > 0 && !b.paused)
      .sort((a, b) => (blocked(a) - blocked(b)) || b.prio - a.prio || a.id - b.id);
    for (const b of st.buildings) b.assigned = 0;
    for (const b of active) { const n = Math.min(free, BUILDINGS[b.type].workers); b.assigned = n; free -= n; }
    return labour(st) - free;
  }

  function tick(st) {
    // construction
    for (const b of st.buildings) if (!b.done) { b.buildLeft--; if (b.buildLeft <= 0) { b.done = true; logMsg(st, BUILDINGS[b.type].name + ' finished.', 'good');
      if (BUILDINGS[b.type].ship) st.ships.push({ dock: b.id, state: 'home', trip: null }); } }

    const employed = assignWorkers(st);
    const cap = storageCap(st);
    const winter = isWinter(st);
    const pay = 1 - st.unpaid; // share of yesterday's bills actually paid

    // production, in a stable order so upstream goods are available downstream within the tick
    const order = ['farm', 'fishing', 'woodcutter', 'mill', 'sawmill', 'bakery'];
    const prodBs = st.buildings.filter(b => b.done && BUILDINGS[b.type].out).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.id - b.id);
    for (const b of prodBs) {
      const def = BUILDINGS[b.type]; const why = [];
      if (b.paused) { b.eff = 0; b.why = ['Paused']; continue; }
      const eW = b.assigned / def.workers; if (eW < 1) why.push('Understaffed: ' + b.assigned + '/' + def.workers + ' workers');
      const eT = terrainEff(st, b.type, b.q, b.r, b.id);
      const eR = inReach(st, b.q, b.r) ? 1 : OUT_OF_REACH; if (eR < 1) why.push('Outside warehouse reach (60%)');
      let eS = 1; if (winter && b.type === 'fishing') eS = 0.7; if (winter && b.type === 'farm') eS = 0.6;
      let f = eW * eT * eR * eS * pay; if (pay < 1) why.push('Wages not fully paid');
      // inputs
      let eI = 1;
      if (def.inp) for (const g in def.inp) { const need = def.inp[g] / TICKS_PER_DAY * f; if (need > 0) eI = Math.min(eI, st.stock[g] / need); }
      eI = clamp(eI, 0, 1);
      if (eI < 1) for (const g in def.inp) if (st.stock[g] < def.inp[g] / TICKS_PER_DAY * f) why.push('Short of ' + GOODS[g].name.toLowerCase());
      // output storage
      let eO = 1;
      for (const g in def.out) { const room = cap - st.stock[g]; const make = def.out[g] / TICKS_PER_DAY * f * eI; if (make > 0) eO = Math.min(eO, Math.max(0, room) / make); }
      eO = clamp(eO, 0, 1); if (eO < 1) { why.push('Storage full'); hint(st, 'storage'); }
      const run = f * eI * eO;
      if (def.inp) for (const g in def.inp) { const used = def.inp[g] / TICKS_PER_DAY * run; st.stock[g] = Math.max(0, st.stock[g] - used); add(st.today.consumed, g, used); add(st.stats.consumed, g, used); }
      for (const g in def.out) { const made = def.out[g] / TICKS_PER_DAY * run; st.stock[g] += made; add(st.today.produced, g, made); add(st.stats.produced, g, made); }
      b.eff = eT * eR * eS * eW * eI * eO * pay; // relative to base capacity
      b.limit = eI * eO * eW; b.why = why;
    }

    // eating: bread covers up to 60% of the need, then fish, then more bread
    const need = st.pop * FOOD_PER_SPRIG / TICKS_PER_DAY; let left = need;
    const eat = (g, maxFood) => { const per = GOODS[g].food; const units = Math.min(st.stock[g], maxFood / per); st.stock[g] -= units; add(st.today.consumed, g, units); add(st.stats.consumed, g, units); return units * per; };
    let breadFood = eat('bread', left * 0.6); left -= breadFood;
    left -= eat('fish', left);
    const extra = eat('bread', left); left -= extra; breadFood += extra;
    st.today.food += need - left; st.today.foodNeed += need; st.today.breadFood = (st.today.breadFood || 0) + breadFood;

    // ships
    for (const s of st.ships) if (s.state !== 'home') shipStep(st, s);

    st.tick++;
    if (st.tick % TICKS_PER_DAY === 0) endDay(st, employed);
  }
  function add(o, k, v) { o[k] = (o[k] || 0) + v; }

  function shipStep(st, s) {
    const t = s.trip;
    if (s.state === 'out' && st.tick >= t.arriveAt) {
      let rev = 0; const res = { sold: {}, bought: {}, revenue: 0, cost: 0, contractPaid: 0, dealPaid: 0 };
      for (const g in t.sell) { const r = execSell(st, t.clan, g, t.sell[g]); rev += r; res.sold[g] = { q: t.sell[g], glim: r }; add(st.stats.sold, g, t.sell[g]); add(st.clans[t.clan].sold, g, t.sell[g]); }
      if (t.contract && st.contract) { const pay = t.contract * st.contract.price; res.contractPaid = pay; st.contract.delivered += t.contract; st.glim += pay; st.stats.income.contract += pay; }
      if (t.deal && st.deal) { const q = Math.min(t.deal, st.deal.qty - st.deal.delivered); const pay = q * st.deal.price; res.dealPaid = pay; st.deal.delivered += q; st.glim += pay; st.stats.income.trade += pay;
        if (st.deal.delivered >= st.deal.qty) { logMsg(st, 'Deal completed with the Cloud Herons: +' + Math.round(pay) + ' Glim.', 'good'); st.deal.done = true; }
        if (t.deal > q) execSell(st, t.clan, st.deal.good, t.deal - q); }
      st.glim += rev; st.stats.income.trade += rev; res.revenue = rev;
      for (const g in t.buy) { const r = execBuy(st, t.clan, g, t.buy[g], st.glim); if (r.q) { st.glim -= r.cost; st.stats.expense.trade += r.cost; t.cargoBack[g] = r.q; res.bought[g] = r; add(st.stats.bought, g, r.q); res.cost += r.cost; } }
      t.result = res; s.state = 'back';
      const priceDrop = Object.keys(t.sell).some(g => st.clans[t.clan].market[g].price < st.stats.startPrices[t.clan][g] * 0.85);
      if (priceDrop) hint(st, 'supply');
      logMsg(st, 'Ship reached the ' + CLANS[t.clan].name + ': sold for ' + Math.round(rev + res.contractPaid + res.dealPaid) + ' Glim' + (res.cost ? ', bought for ' + Math.round(res.cost) : '') + '.', 'good');
      if (rev + res.contractPaid + res.dealPaid > 0) st.goals.profit = st.goals.profit || (rev + res.contractPaid + res.dealPaid - res.cost > 0);
    } else if (s.state === 'back' && st.tick >= t.returnAt) {
      const cap = storageCap(st); let lost = 0;
      for (const g in t.cargoBack) { const room = Math.max(0, cap - st.stock[g]); const q = Math.min(room, t.cargoBack[g]); st.stock[g] += q; lost += t.cargoBack[g] - q; }
      if (lost > 0) logMsg(st, 'Ship returned, but ' + Math.round(lost) + ' goods did not fit in storage and were lost.', 'warn');
      else logMsg(st, 'Ship is back in port.');
      s.lastTrip = t; s.state = 'home'; s.trip = null;
    }
  }

  function endDay(st, employed) {
    const S = st.stats;
    // money: taxes in, wages and upkeep out
    const lab = labour(st), unemployed = Math.max(0, lab - employed);
    const happyMul = 0.7 + 0.5 * st.happy / 100;
    // high taxes are partly avoided: the effective rate grows slower than the slider
    const effTax = st.taxLevel * (1 - 0.3 * Math.max(0, st.taxLevel - 1) ** 2);
    const tax = effTax * (HEAD_TAX * st.pop + INCOME_TAX * employed) * happyMul;
    const wages = employed * WAGE * st.wageLevel;
    const upkeep = st.buildings.filter(b => b.done).reduce((a, b) => a + BUILDINGS[b.type].upkeep, 0);
    st.glim += tax; S.income.tax += tax;
    const bills = wages + upkeep;
    const paid = Math.min(bills, Math.max(0, st.glim));
    st.glim -= paid; st.unpaid = bills > 0 ? 1 - paid / bills : 0;
    S.expense.wages += wages * (paid / (bills || 1)); S.expense.upkeep += upkeep * (paid / (bills || 1));
    if (st.unpaid > 0.01) logMsg(st, 'The treasury could not pay all wages and upkeep. Buildings slow down and Sprigs are unhappy.', 'warn');

    // happiness target
    const T = st.today;
    const shortage = T.foodNeed > 0 ? clamp(1 - T.food / T.foodNeed, 0, 1) : 0;
    const breadShare = T.food > 0 ? (T.breadFood || 0) / T.food : 0;
    const uRate = lab > 0 ? unemployed / lab : 0;
    const crowd = st.pop > housing(st) ? 1 : 0;
    let target = 55 - 55 * shortage + 15 * Math.min(1, breadShare / 0.4) - 25 * uRate - 35 * (st.taxLevel - 1) + 15 * (st.wageLevel - 1) - 20 * crowd - 30 * st.unpaid - (isWinter(st) ? 3 : 0);
    target = clamp(target, 0, 100);
    st.happy = clamp(st.happy + (target - st.happy) * 0.25, 0, 100);
    st.happyParts = { base: 55, food: -55 * shortage, bread: 15 * Math.min(1, breadShare / 0.4), jobs: -25 * uRate, tax: -35 * (st.taxLevel - 1), wages: 15 * (st.wageLevel - 1), housing: -20 * crowd, unpaid: -30 * st.unpaid, winter: isWinter(st) ? -3 : 0, target };
    if (shortage > 0.05) { S.shortageDays++; hint(st, 'shortage'); }
    if (uRate > 0.25) hint(st, 'unemployment');
    S.unemployedSum += unemployed; S.days++; S.happySum += st.happy;

    // population
    const foodStock = st.stock.fish * GOODS.fish.food + st.stock.bread * GOODS.bread.food;
    const foodDays = foodStock / Math.max(1, st.pop * FOOD_PER_SPRIG);
    st.foodDays = foodDays;
    const room = housing(st) - st.pop;
    let dPop = 0;
    if (st.happy >= 60 && foodDays >= 2 && room > 0 && shortage < 0.05) dPop = Math.min(room, st.happy >= 80 ? 2 : 1);
    if (st.happy < 42 || shortage > 0.3) dPop = -1;
    if (crowd) dPop = Math.min(dPop, -1);
    if (dPop !== 0) { st.pop = Math.max(5, st.pop + dPop); if (dPop < 0) logMsg(st, 'A Sprig left the island (' + (shortage > 0.3 ? 'not enough food' : 'unhappy') + ').', 'warn'); }
    if (st.pop >= 50) st.goals.pop50 = true;
    assignWorkers(st);

    // food goal: production covered consumption with a margin for 3 days in a row
    const madeFood = (T.produced.fish || 0) + 2 * (T.produced.bread || 0);
    st.foodDaysLog.push(madeFood >= T.foodNeed * 1.0 && shortage < 0.01 ? 1 : 0); if (st.foodDaysLog.length > 3) st.foodDaysLog.shift();
    if (st.foodDaysLog.length === 3 && st.foodDaysLog.every(x => x)) st.goals.food = true;
    if (!st.goalDone && st.goals.food && st.goals.pop50 && st.goals.profit) { st.goalDone = true; logMsg(st, 'Chapter goal complete! Your island feeds itself, has 50 Sprigs and has made its first trade profit.', 'good'); st.hintQueue.push({ id: 'goal', text: 'Goal complete! The Mistward thanks you, Keeper. Keep growing your island — the next chapters come in the vertical slice.' }); }

    st.yesterday = { tax, wages, upkeep, employed, unemployed, shortage, breadShare, foodNeed: T.foodNeed, food: T.food, produced: T.produced, consumed: T.consumed };

    // markets move a little every day
    for (const id in st.clans) marketDay(st, id);

    st.day++;
    if ((st.day - 1) % DAYS_PER_SEASON === 0) endSeason(st);
    beginDay(st);
  }

  function marketDay(st, id) {
    const c = CLANS[id], cl = st.clans[id];
    for (const g in cl.market) {
      const m = cl.market[g];
      const desired = m.desired * (cl.shockGood === g ? cl.shockMul : 1);
      m.stock += (desired - m.stock) * c.regen;  // clans use and make goods themselves
      let target = m.base * Math.pow(desired / Math.max(1, m.stock), c.k);
      if (c.noise) target *= 1 + gauss(st) * c.noise;
      target = clamp(target, m.base * PRICE_MIN, m.base * PRICE_MAX);
      m.target = target;
      m.price = clamp(m.price + c.alpha * (target - m.price), m.base * PRICE_MIN, m.base * PRICE_MAX);
    }
  }

  function endSeason(st) {
    const S = st.stats;
    // loan interest
    if (st.loan > 0) { const i = st.loan * LOAN_RATE; const pay = Math.min(i, Math.max(0, st.glim)); st.glim -= pay; S.expense.interest += pay; if (i - pay > 0.01) { st.loan += i - pay; logMsg(st, 'The treasury could not pay all loan interest: ' + Math.round(i - pay) + ' Glim was added to the loan.', 'warn'); } }
    // contract check
    if (st.contract && st.contract.accepted) {
      const c = st.contract;
      if (c.delivered >= c.qty) { st.clans.reed.friendship = clamp(st.clans.reed.friendship + 10, 0, 100); logMsg(st, 'Contract delivery complete this season. The Reed Weavers trust you more.', 'good'); }
      else { const miss = c.qty - c.delivered; const fee = Math.round(miss * 3); st.glim -= Math.min(fee, st.glim); S.expense.fees += fee; st.clans.reed.friendship = clamp(st.clans.reed.friendship - 10, 0, 100); logMsg(st, 'Missed ' + miss + ' contract planks: fee of ' + fee + ' Glim.', 'warn'); }
      c.seasonsLeft--; c.delivered = 0;
      if (c.seasonsLeft <= 0) { logMsg(st, 'The Reed Weavers contract has ended.'); st.contract = null; }
    }
    if (st.deal && !st.deal.done) logMsg(st, 'The Cloud Herons deal expired.');
    st.deal = null;

    const report = makeReport(st);
    st.reports.push(report); if (st.reports.length > 12) st.reports.shift();
    st.lastReport = report;

    // advance season
    st.season = (st.season + 1) % 4; if (st.season === 0) st.year++;
    if (isWinter(st)) logMsg(st, 'Winter has come: fishing −30%, farms −40%. Plan your food stores.', 'warn');

    // new season: Herons shock and deal, Reed contract offer
    const h = st.clans.herons;
    h.shockGood = null; h.shockMul = 1;
    if (rand(st) < CLANS.herons.shock) { const gs = Object.keys(h.market); h.shockGood = gs[Math.floor(rand(st) * gs.length)]; h.shockMul = rand(st) < 0.5 ? 0.5 : 1.8; }
    const dealGoods = ['bread', 'planks', 'fish', 'flour'];
    const dg = dealGoods[Math.floor(rand(st) * dealGoods.length)];
    const dq = [20, 30, 40][Math.floor(rand(st) * 3)];
    st.deal = { clan: 'herons', good: dg, qty: dq, price: Math.round(h.market[dg].base * (1.5 + rand(st) * 0.4) * 10) / 10, delivered: 0, done: false, untilDay: st.day + DAYS_PER_SEASON - 1 };
    if (!st.contract && st.ships.length && (st.reports.length === 1 || rand(st) < 0.5)) {
      const fr = st.clans.reed.friendship;
      st.contract = { clan: 'reed', good: 'planks', qty: 40, price: Math.round((8 + (fr - 50) / 20) * 10) / 10, seasonsLeft: 3, delivered: 0, accepted: false };
      logMsg(st, 'The Reed Weavers offer a contract: 40 planks a season for 3 seasons at ' + st.contract.price + ' Glim each.');
    }
    beginSeasonStats(st);
  }

  function makeReport(st) {
    const S = st.stats;
    const income = S.income.tax + S.income.trade + S.income.contract;
    const expense = S.expense.wages + S.expense.upkeep + S.expense.construction + S.expense.interest + S.expense.trade + S.expense.fees;
    const prices = {};
    for (const id in st.clans) { prices[id] = {}; for (const g in st.clans[id].market) prices[id][g] = { from: S.startPrices[id][g], to: st.clans[id].market[g].price }; }
    // biggest bottleneck: production building with the lowest limit
    let worst = null;
    for (const b of st.buildings) if (b.done && BUILDINGS[b.type].out && b.why && b.why.length && !b.paused) { if (!worst || (b.limit || 0) < (worst.limit || 0)) worst = b; }
    const r = {
      season: SEASONS[st.season], year: st.year, income, expense, net: income - expense,
      incomeParts: { ...S.income }, expenseParts: { ...S.expense },
      popFrom: S.popStart, popTo: st.pop, happyAvg: S.days ? S.happySum / S.days : st.happy,
      produced: { ...S.produced }, consumed: { ...S.consumed }, sold: { ...S.sold }, bought: { ...S.bought },
      prices, shortageDays: S.shortageDays, unemployedAvg: S.days ? S.unemployedSum / S.days : 0,
      bottleneck: worst ? BUILDINGS[worst.type].name + ': ' + worst.why.join(', ') : 'None — every chain ran at full speed.',
      glimEnd: st.glim, loan: st.loan,
    };
    r.insight = insightFor(st, r);
    return r;
  }

  function insightFor(st, r) {
    // pick the most relevant lesson from this season's numbers
    for (const id in r.prices) for (const g in r.sold) {
      const p = r.prices[id][g]; if (!p || !st.clans[id].sold[g]) continue;
      if (p.to < p.from * 0.8) { const drop = Math.round((1 - p.to / p.from) * 100);
        const msg = 'You sold ' + Math.round(r.sold[g]) + ' ' + GOODS[g].name.toLowerCase() + ' and the ' + CLANS[id].name + "' price fell " + drop + '%. That is supply and demand: the more you offer, the less each unit is worth. Selling smaller amounts more often, or to the other clan, can earn more.';
        for (const k in st.clans) st.clans[k].sold = {};
        return msg; }
    }
    for (const k in st.clans) st.clans[k].sold = {};
    if (r.shortageDays > 0) return 'Your Sprigs went hungry on ' + r.shortageDays + ' day' + (r.shortageDays > 1 ? 's' : '') + '. Food is the base of the whole economy: hungry Sprigs stop growing and pay less tax.';
    if (r.expenseParts.interest > 0) return 'The loan cost ' + Math.round(r.expenseParts.interest) + ' Glim in interest this season. Borrowing is worth it only if what you build earns more than that.';
    if (r.unemployedAvg > 3) return 'On average ' + Math.round(r.unemployedAvg) + ' Sprigs had no job. Unemployed Sprigs pay less tax and are unhappy — new buildings create jobs, but also running costs.';
    const bread = (r.produced.bread || 0), wheatSold = (r.sold.wheat || 0);
    if (bread > 0 && st.clans.reed.market.bread.price > st.clans.reed.market.wheat.price * 2.5) return 'Bread sells for over ' + Math.floor(st.clans.reed.market.bread.price / st.clans.reed.market.wheat.price) + '× the price of wheat. Every step in a production chain adds value — that is why longer chains pay off.';
    if (st.taxLevel > 1.2) return 'Taxes are high. You earn more Glim now, but unhappy Sprigs grow slower and pay less later — a real trade-off for every government.';
    if (r.net > 0) return 'You made a profit of ' + Math.round(r.net) + ' Glim this season. Profit is income minus all costs: wages, upkeep, building and trade.';
    return 'Spending more than you earn is fine while you invest in buildings — as long as they will pay back later.';
  }

  // ------------------------------------------------------------------ queries for UI
  function production(st) { // daily capacity and actual per good, plus diagnosis per chain
    const cap = {}, act = {}, need = {};
    for (const b of st.buildings) { if (!b.done) continue; const d = BUILDINGS[b.type];
      if (d.out) for (const g in d.out) { add(cap, g, d.out[g]); add(act, g, d.out[g] * (b.eff || 0)); }
      if (d.inp) for (const g in d.inp) add(need, g, d.inp[g] * ((b.eff || 0) / (d.out[Object.keys(d.out)[0]] ? 1 : 1))); }
    return { cap, act, need };
  }
  function diagnose(st) {
    const out = [];
    const sumEff = type => st.buildings.filter(b => b.done && b.type === type).reduce((a, b) => a + (BUILDINGS[type].out ? Object.values(BUILDINGS[type].out)[0] * (b.eff || 0) : 0), 0);
    const count = type => st.buildings.filter(b => b.done && b.type === type).length;
    const bakeryCap = count('bakery') * 10, mill = sumEff('mill'), farm = sumEff('farm');
    if (count('bakery') && mill < bakeryCap * 0.95) out.push('Your bakeries could bake ' + bakeryCap + ' bread a day, but the mills only supply ' + mill.toFixed(1) + ' flour. Options: another mill, more wheat, or buy flour from a clan.');
    const millCap = count('mill') * 10;
    if (count('mill') && farm < millCap * 0.95) out.push('Your mills could grind ' + millCap + ' wheat a day, but the farms only grow ' + farm.toFixed(1) + '. Options: another farm on better soil, or buy wheat.');
    const sawCap = count('sawmill') * 6, wood = sumEff('woodcutter');
    if (count('sawmill') && wood < sawCap * 0.95) out.push('Your sawmills could cut ' + sawCap + ' planks a day, but woodcutters only bring ' + wood.toFixed(1) + ' logs.');
    const y = st.yesterday;
    if (y && y.unemployed > 0) out.push(y.unemployed + ' Sprigs have no job. They pay less tax and lower happiness.');
    const short = st.buildings.filter(b => b.done && BUILDINGS[b.type].workers && b.assigned < BUILDINGS[b.type].workers && !b.paused);
    if (short.length) out.push(short.length + ' building' + (short.length > 1 ? 's are' : ' is') + ' understaffed. Raise their priority, or grow the population (houses + food).');
    const far = st.buildings.filter(b => b.done && BUILDINGS[b.type].out && !inReach(st, b.q, b.r));
    if (far.length) out.push(far.length + ' building' + (far.length > 1 ? 's are' : ' is') + ' outside warehouse reach and work at 60%. A warehouse nearby fixes this.');
    if (st.pop >= housing(st)) out.push('Every house is full. Build houses (planks needed) so the village can grow.');
    const cap = storageCap(st); for (const g of GOOD_KEYS) if (st.stock[g] >= cap - 0.5) out.push(GOODS[g].name + ' storage is full (' + cap + '). Sell some or build a warehouse.');
    return out;
  }
  function netFoodPerDay(st) {
    const y = st.yesterday; if (!y) return 0;
    return (y.produced.fish || 0) + 2 * (y.produced.bread || 0) - y.foodNeed;
  }

  const api = {
    TICKS_PER_DAY, DAYS_PER_SEASON, SEASONS, GOODS, GOOD_KEYS, BUILDINGS, BUILD_ORDER, CLANS, SHIP_CAPACITY, LOAN_MAX, LOAN_RATE, MAP_RADIUS,
    newGame, tick, build, demolish, setPaused, setPrio, setTax, setWage, borrow, repay, sendShip, acceptContract, declineContract,
    canPlace, canAfford, terrainEff, inReach, storageCap, housing, labour, seasonName, bid, ask, clanPrice, idleShip, bestSpot,
    production, diagnose, netFoodPerDay, hexDist, key, neighbours, tileAt,
    save: st => JSON.stringify(st), load: s => JSON.parse(s),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CI = api;
})(typeof self !== 'undefined' ? self : this);

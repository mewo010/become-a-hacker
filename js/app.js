/* Become a Hacker - app state, screens, shop, board and overlays */
(function () {
  'use strict';

  var D = window.GAME_DATA;
  var Sfx = window.Sfx;
  var SAVE_KEY = 'become-a-hacker-save-v1';

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmtMoney(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function num(v, dflt, min, max) {
    if (typeof v !== 'number' || !isFinite(v)) { return dflt; }
    return clamp(v, min, max);
  }

  /* ---------- state ---------- */

  function defaultState() {
    return {
      money: 0, upgrades: {}, heat: 0, heatAt: Date.now(), completed: {},
      totalEarned: 0, totalJobs: 0, totalFails: 0, muted: false, won: false
    };
  }

  function sanitize(raw) {
    var s = defaultState();
    if (!raw || typeof raw !== 'object') { return s; }
    s.money = Math.round(num(raw.money, 0, 0, 1e9));
    s.heat = num(raw.heat, 0, 0, 100);
    s.heatAt = num(raw.heatAt, Date.now(), 0, Date.now() + 86400000);
    var src = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
    D.UPGRADE_ORDER.forEach(function (id) {
      s.upgrades[id] = Math.floor(num(src[id], 0, 0, D.UPGRADES[id].max));
    });
    if (raw.completed && typeof raw.completed === 'object') {
      D.TARGETS.forEach(function (t) {
        var c = raw.completed[t.id];
        if (c && typeof c === 'object') {
          s.completed[t.id] = {
            count: Math.floor(num(c.count, 1, 1, 1000000)),
            bestTime: num(c.bestTime, 999, 0.1, 1000000)
          };
        }
      });
    }
    s.totalEarned = Math.round(num(raw.totalEarned, 0, 0, 1e12));
    s.totalJobs = Math.floor(num(raw.totalJobs, 0, 0, 1e9));
    s.totalFails = Math.floor(num(raw.totalFails, 0, 0, 1e9));
    s.muted = raw.muted === true;
    s.won = raw.won === true;
    return s;
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) { return defaultState(); }
      return sanitize(JSON.parse(raw));
    } catch (e) { return defaultState(); }
  }

  function save() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* storage may be blocked */ }
  }

  /* ---------- runtime ---------- */

  var state = defaultState();
  var room = null;
  var engine = null;
  var currentScreen = 'hub';
  var activeTarget = null;
  var jobActive = false;
  var shopTab = 'pc';
  var lastJobId = null;
  var tickCount = 0;
  var hintKey = '';
  var toastTimer = 0;
  var moneyAnim = 0;
  var winCountAnim = 0;

  /* ---------- helpers ---------- */

  function lvl(id) { return state.upgrades[id] || 0; }
  function pcLevels() { var n = 0; D.PC_IDS.forEach(function (id) { n += lvl(id); }); return n; }
  function pcLvl() { return 1 + pcLevels(); }
  function roomTier() { var p = pcLevels(); return p >= 6 ? 2 : p >= 1 ? 1 : 0; }

  function reqLabel(id, n) {
    var u = D.UPGRADES[id];
    if (u.unit === 'Lv') { return u.name + ' Lv ' + n; }
    if (u.unit === 'Tier') { return u.name + ' Tier ' + n; }
    return u.name;
  }

  function reqList(req) {
    if (req.ALL) {
      return D.UPGRADE_ORDER.filter(function (id) { return lvl(id) < D.UPGRADES[id].max; }).length
        ? ['EVERY UPGRADE AT MAX'] : ['EVERY UPGRADE AT MAX'];
    }
    var out = [];
    Object.keys(req).forEach(function (id) { out.push(reqLabel(id, req[id])); });
    return out;
  }

  function isUnlocked(t) {
    if (t.req.ALL) {
      return D.UPGRADE_ORDER.every(function (id) { return lvl(id) >= D.UPGRADES[id].max; });
    }
    return Object.keys(t.req).every(function (id) { return lvl(id) >= t.req[id]; });
  }

  function missingReq(t) {
    if (t.req.ALL) {
      return D.UPGRADE_ORDER.filter(function (id) { return lvl(id) < D.UPGRADES[id].max; }).map(function (id) { return D.UPGRADES[id].name + ' maxed'; });
    }
    var out = [];
    Object.keys(t.req).forEach(function (id) { if (lvl(id) < t.req[id]) { out.push(reqLabel(id, t.req[id])); } });
    return out;
  }

  function fullPay(t) { return Math.round(t.pay * (1 + 0.08 * lvl('cpu'))); }
  function jobPay(t) { var f = fullPay(t); return state.completed[t.id] ? Math.round(f * 0.35) : f; }

  function coolCost() { return Math.round(60 + state.heat * 4); }

  function coolHeat() {
    if (jobActive) { return false; }
    var now = Date.now();
    var elapsed = (now - state.heatAt) / 1000;
    state.heatAt = now;
    if (elapsed <= 0 || state.heat <= 0) { return false; }
    var rate = (1 / 9) * (lvl('ghost') ? 2 : 1);
    var before = state.heat;
    state.heat = Math.max(0, state.heat - elapsed * rate);
    return Math.floor(before) !== Math.floor(state.heat);
  }

  function snapshot() {
    return {
      money: state.money,
      upgrades: state.upgrades,
      heat: state.heat,
      jobsDone: state.totalJobs,
      pcLevels: pcLevels(),
      lastJob: activeTarget ? activeTarget.id : lastJobId,
      liveTrace: engine && jobActive ? engine.trace : 0,
      livePackets: 0
    };
  }

  function nextTargetInfo() {
    var ready = null, locked = null;
    D.TARGETS.forEach(function (t) {
      if (state.completed[t.id]) { return; }
      if (isUnlocked(t)) { if (!ready) { ready = t; } }
      else if (!locked) { locked = t; }
    });
    return { ready: ready, locked: locked };
  }

  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  /* ---------- header + hub ---------- */

  function setMoneyDisplay(value, animate) {
    var chip = $('chipMoney');
    if (moneyAnim) { cancelAnimationFrame(moneyAnim); moneyAnim = 0; }
    if (!animate) { chip.textContent = '$ ' + Math.round(value).toLocaleString('en-US'); return; }
    var from = 0, to = value, t0 = performance.now(), dur = 700;
    function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      chip.textContent = '$ ' + Math.round(from + (to - from) * e).toLocaleString('en-US');
      if (k < 1) { moneyAnim = requestAnimationFrame(step); } else { moneyAnim = 0; }
    }
    moneyAnim = requestAnimationFrame(step);
  }

  function updateHeader(animateMoney) {
    setMoneyDisplay(state.money, !!animateMoney);
    $('chipPc').textContent = 'PC LVL ' + pcLvl();
    var h = Math.round(state.heat);
    var hc = $('chipHeat');
    hc.textContent = 'HEAT ' + h + '%';
    hc.classList.toggle('hot', h >= 50 && h < 80);
    hc.classList.toggle('critical', h >= 80);
    $('btnMute').textContent = state.muted ? 'SOUND OFF' : 'SOUND ON';
    $('btnMute').classList.toggle('muted', state.muted);
  }

  function updateHub() {
    var tier = roomTier();
    var info = D.TIERS[tier];
    $('tierTag').textContent = info.tag;
    $('tierSub').textContent = info.sub;
    $('tierMoney').textContent = fmtMoney(state.money);

    var nt = nextTargetInfo();
    var sub;
    if (nt.ready) {
      sub = 'Next: ' + nt.ready.name + ' · ' + fmtMoney(fullPay(nt.ready));
    } else if (nt.locked) {
      sub = 'Next locked job needs: ' + missingReq(nt.locked).slice(0, 2).join(', ');
    } else {
      sub = 'All ' + D.TARGETS.length + ' jobs cleared. Replay any job for cash.';
    }
    $('hubBoardSub').textContent = sub;

    /* cheapest next upgrade for the shop button */
    var nextUp = null, canBuy = null;
    D.UPGRADE_ORDER.forEach(function (id) {
      var u = D.UPGRADES[id], cur = lvl(id);
      if (cur >= u.max) { return; }
      var cost = u.costs[cur];
      if (!nextUp || cost < nextUp.cost) { nextUp = { id: id, cost: cost, u: u, cur: cur }; }
      if (cost <= state.money && (!canBuy || cost > canBuy.cost)) { canBuy = { id: id, cost: cost, u: u, cur: cur }; }
    });
    if (canBuy) {
      $('hubShopSub').textContent = 'You can buy: ' + canBuy.u.name + (canBuy.u.unit ? ' ' + canBuy.u.unit + ' ' + (canBuy.cur + 1) : '') + ' · ' + fmtMoney(canBuy.cost);
    } else if (nextUp) {
      $('hubShopSub').textContent = 'Next: ' + nextUp.u.name + (nextUp.u.unit ? ' ' + nextUp.u.unit + ' ' : '') + ' · ' + fmtMoney(nextUp.cost);
    } else {
      $('hubShopSub').textContent = 'Everything is maxed. The room is complete.';
    }

    var cool = $('btnCool');
    cool.textContent = 'COOL DOWN · ' + fmtMoney(coolCost()) + '  (-35 heat)';
    cool.disabled = state.heat < 10;

    /* stats strip */
    var stats = $('hubStats');
    stats.textContent = '';
    function stat(label, value, cls) {
      var d = el('div', 'stat' + (cls ? ' ' + cls : ''));
      d.appendChild(el('span', 'stat-label', label));
      d.appendChild(el('b', 'stat-value', value));
      stats.appendChild(d);
    }
    var doneCount = Object.keys(state.completed).length;
    stat('JOBS CLEARED', doneCount + ' / ' + D.TARGETS.length);
    stat('TOTAL EARNED', fmtMoney(state.totalEarned), 'gold');
    stat('PC LEVEL', String(pcLvl()));
    stat('HEAT', Math.round(state.heat) + '%' + (lvl('ghost') ? ' · cools fast' : ' · cools slow'), Math.round(state.heat) >= 50 ? 'bad' : '');
  }

  /* ---------- room ---------- */

  function refreshRoom() {
    if (room && room.ok) {
      room.setState(snapshot());
    }
  }

  function flashRoom(label) {
    if (!room || !room.ok) { return; }
    room.flash(label);
  }

  function showBuyFlash(label) {
    var targets = [$('shopBuyFlash'), $('buyFlash')];
    targets.forEach(function (elx) {
      if (!elx) { return; }
      elx.textContent = label;
      elx.classList.remove('show');
      void elx.offsetWidth;
      elx.classList.add('show');
    });
  }

  /* ---------- screens ---------- */

  function showScreen(name) {
    currentScreen = name;
    ['hub', 'board', 'job', 'shop'].forEach(function (n) {
      var sec = $('screen-' + n);
      sec.classList.toggle('active', n === name);
    });
    document.body.setAttribute('data-screen', name);
    if (name === 'hub' && room && room.ok) {
      room.mount($('hubRoomHost'));
      room.setVisible(true);
    } else if (name === 'shop' && room && room.ok) {
      room.mount($('shopRoomHost'));
      room.setVisible(true);
    } else if (room && room.ok) {
      room.setVisible(false);
    }
    window.scrollTo(0, 0);
    if (name === 'hub') { updateHub(); }
    if (name === 'board') { renderBoard(); }
    if (name === 'shop') { renderShop(); }
    refreshRoom();
  }

  /* ---------- job board ---------- */

  function secPips(sec) {
    var wrap = el('span', 'sec-pips');
    for (var i = 0; i < 5; i++) {
      wrap.appendChild(el('i', i < sec ? 'on' : ''));
    }
    return wrap;
  }

  function renderBoard() {
    var grid = $('boardGrid');
    grid.textContent = '';
    var unlocked = 0, done = 0;
    D.TARGETS.forEach(function (t) { if (isUnlocked(t)) { unlocked++; } if (state.completed[t.id]) { done++; } });
    $('boardSub').textContent = unlocked + ' of ' + D.TARGETS.length + ' jobs unlocked · ' + done + ' cleared. Each job pays full once, then 35% on repeats.';

    D.TARGETS.forEach(function (t) {
      var open = isUnlocked(t);
      var cleared = !!state.completed[t.id];
      var card = el('article', 'job-card' + (open ? '' : ' locked') + (cleared ? ' done' : open ? ' ready' : ''));

      var top = el('div', 'jc-top');
      top.appendChild(el('h3', 'jc-name', t.name));
      top.appendChild(el('span', 'jc-pay', fmtMoney(fullPay(t))));
      card.appendChild(top);

      var meta = el('div', 'jc-meta');
      meta.appendChild(el('span', 'jc-sec', 'SECURITY ' + t.sec));
      meta.appendChild(secPips(t.sec));
      meta.appendChild(el('span', 'jc-dot', '·'));
      meta.appendChild(el('span', '', t.locks.length + ' LOCK' + (t.locks.length > 1 ? 'S' : '')));
      card.appendChild(meta);

      card.appendChild(el('p', 'jc-flavor', t.flavor));

      var locks = el('div', 'jc-locks');
      t.locks.forEach(function (lt) { locks.appendChild(el('span', 'lock-chip', D.LOCK_NAMES[lt])); });
      card.appendChild(locks);

      card.appendChild(el('p', 'jc-report', t.report));

      var req = el('div', 'jc-req');
      if (!open) {
        req.classList.add('is-locked');
        req.textContent = 'LOCKED — NEEDS: ' + missingReq(t).join(' · ');
      } else if (cleared) {
        req.classList.add('is-done');
        req.textContent = 'CLEARED ✓  ·  best time ' + fmtTime(state.completed[t.id].bestTime) + '  ·  repeat pays ' + fmtMoney(Math.round(fullPay(t) * 0.35));
      } else {
        req.classList.add('is-ready');
        req.textContent = 'READY  ·  ' + (reqList(t.req).length ? 'gear: ' + reqList(t.req).join(' · ') : 'no gear needed');
      }
      card.appendChild(req);

      var btn = el('button', 'jc-btn');
      btn.type = 'button';
      if (!open) {
        btn.disabled = true;
        btn.textContent = 'LOCKED';
      } else if (cleared) {
        btn.classList.add('replay');
        btn.textContent = 'REPLAY JOB · +' + fmtMoney(jobPay(t));
        btn.addEventListener('click', function () { Sfx.click(); startJob(t); });
      } else {
        btn.textContent = 'START JOB · +' + fmtMoney(jobPay(t));
        btn.addEventListener('click', function () { Sfx.click(); startJob(t); });
      }
      card.appendChild(btn);
      grid.appendChild(card);
    });
  }

  /* ---------- job screen ---------- */

  function renderJobList(activeId) {
    var list = $('jobList');
    list.textContent = '';
    D.TARGETS.forEach(function (t) {
      var open = isUnlocked(t);
      var cleared = !!state.completed[t.id];
      var item = el('button', 'mini-job' + (t.id === activeId ? ' sel' : '') + (open ? '' : ' locked'));
      item.type = 'button';
      var row = el('div', 'row');
      row.appendChild(el('span', 'jname', t.name));
      row.appendChild(el('span', 'jpay', fmtMoney(fullPay(t))));
      item.appendChild(row);
      var sub = !open ? 'LOCKED — NEEDS ' + missingReq(t)[0].toUpperCase() : ('SECURITY ' + t.sec + ' · ' + t.locks.length + ' LOCKS' + (cleared ? ' · CLEARED' : ''));
      item.appendChild(el('div', 'jsec', sub));
      var dots = el('div', 'lockrow');
      t.locks.forEach(function (lt, i) {
        var d = el('div', 'dot');
        if (!open && !cleared) { d.className = 'dot z'; }
        else if (t.id === activeId && engine && i === engine.cur && !(engine.locks[i] && engine.locks[i].done) && jobActive) { d.className = 'dot w'; }
        else if (t.id === activeId && jobActive && engine && engine.locks[i] && engine.locks[i].done) { d.className = 'dot'; }
        else if (!open && cleared) { d.className = 'dot z'; }
        dots.appendChild(d);
      });
      item.appendChild(dots);
      item.addEventListener('click', function () {
        if (jobActive) {
          if (t.id !== activeId) { toast('Finish or abort this job before you switch.'); Sfx.err(); }
        }
      });
      list.appendChild(item);
    });
  }

  function startJob(target) {
    if (jobActive) { return; }
    if (!isUnlocked(target)) {
      toast('Locked. Needs: ' + missingReq(target).join(', '));
      Sfx.err();
      return;
    }
    coolHeat();
    Sfx.unlock();
    activeTarget = target;
    jobActive = true;
    hideOverlays();

    var first = !state.completed[target.id];
    var pay = first ? fullPay(target) : Math.round(fullPay(target) * 0.35);
    $('jobName').textContent = target.name.toUpperCase();
    $('jobMeta').textContent = 'Security level ' + target.sec + ' · Payout ' + fmtMoney(pay) + (first ? '' : ' (repeat, 35%)') + ' · Client: unknown';
    $('jobReq').textContent = 'Required: ' + (reqList(target.req).join(' · ') || 'no special gear');
    $('ribbon').textContent = target.report;
    $('termPath').textContent = 'root@ghostbox:~ /job/' + target.id;
    $('jobTimer').textContent = '00:00';
    $('jobTimer').classList.remove('low');

    var locks = $('jobLocks');
    locks.textContent = '';
    target.locks.forEach(function (lt, i) {
      locks.appendChild(el('div', 'lock' + (i === 0 ? ' live' : ''), D.LOCK_NAMES[lt]));
    });
    hintKey = '';
    renderJobList(target.id);
    showScreen('job');
    state.heatAt = Date.now();

    engine.start({
      target: target,
      upgrades: Object.assign({}, state.upgrades),
      heat: state.heat,
      money: state.money,
      firstTime: first
    });
    /* on small screens the terminal sits below the target panel: bring it into view */
    if (window.matchMedia && window.matchMedia('(max-width: 1080px)').matches) {
      var tp = document.querySelector('#screen-job .term-panel');
      if (tp && tp.scrollIntoView) {
        try { tp.scrollIntoView({ block: 'start' }); } catch (e) { window.scrollTo(0, tp.offsetTop - 8); }
      }
    }
  }

  function onJobStart(info) {
    updateJobHud(info);
  }

  function onLockStart() {
    if (!engine) { return; }
    var chips = $('jobLocks').children;
    for (var i = 0; i < chips.length; i++) {
      chips[i].className = 'lock' + (i < engine.cur ? ' done' : i === engine.cur ? ' live' : '');
      chips[i].textContent = D.LOCK_NAMES[engine.locks[i].type] + (i < engine.cur ? ' ✓' : '');
    }
    if (engine.locks[engine.cur]) { $('ribbon').textContent = engine.curLock ? engine.curLock.intro : activeTarget.report; }
    updateJobHud(info_now());
    renderJobList(activeTarget ? activeTarget.id : null);
  }

  function info_now() { return engine ? engine.info() : null; }

  function updateJobHud(info) {
    if (!info) { return; }
    var tr = clamp(info.trace, 0, 100);
    var pct = Math.round(tr);
    $('traceFill').style.width = tr.toFixed(1) + '%';
    $('tracePct').textContent = pct + '%';
    var bar = $('traceBar');
    bar.classList.toggle('warn', pct >= 50 && pct < 70);
    bar.classList.toggle('critical', pct >= 70);
    bar.style.setProperty('--speed', (1.5 - tr / 100 * 1.15).toFixed(2) + 's');
    $('termTrace').textContent = 'TRACE ' + pct + '%';
    $('termTime').textContent = 'TIME LEFT ' + fmtTime(info.timeLeft);
    var jt = $('jobTimer');
    jt.textContent = fmtTime(info.timeLeft);
    jt.classList.toggle('low', info.timeLeft < 20);

    var tunnelBtn = $('btnTunnel');
    if (engine && engine.u && engine.u.tunnel) {
      tunnelBtn.hidden = false;
      if (info.tunnelFreeze > 0) {
        tunnelBtn.disabled = true;
        tunnelBtn.textContent = 'TRACE FROZEN · ' + info.tunnelFreeze.toFixed(1) + 's';
      } else if (!info.tunnelReady) {
        tunnelBtn.disabled = true;
        tunnelBtn.textContent = 'TUNNEL USED THIS JOB';
      } else {
        tunnelBtn.disabled = false;
        tunnelBtn.textContent = 'USE TUNNEL [T] · -30% TRACE, 6s FREEZE';
      }
    } else {
      tunnelBtn.hidden = true;
    }

    $('termMode').textContent = (engine && engine.u && engine.u.tunnel) ? 'SECURE TUNNEL ACTIVE' : 'SECURE LINK ACTIVE';

    var lines = [];
    lines.push('Wrong picks add trace and heat.');
    if (engine && engine.u) {
      if (engine.u.encryptor) { lines.push('Encryptor slows the trace by 20%.'); }
      if (engine.u.ghost) { lines.push('Ghost: start trace -8% and heat cools 2x faster.'); }
      if (engine.u.tunnel) {
        lines.push(info.tunnelFreeze > 0 ? 'Tunnel active: trace frozen for ' + info.tunnelFreeze.toFixed(1) + 's.'
          : info.tunnelReady ? 'One tunnel ready — press T to cut the link.' : 'Tunnel used in this job.');
      }
      if (engine.u.autoinject) { lines.push(engine.autoFreeUsed ? 'Auto-Inject shield used.' : 'Auto-Inject shield armed: next mistake is free.'); }
      if (engine.u.scrambler) { lines.push('Signal Scrambler: mistakes add 30% less trace.'); }
      if (engine.u.vpn) { lines.push('VPN active: slower trace, softer mistakes.'); }
      if (engine.u.proxy) { lines.push('Proxy: heat gain -40%.'); }
    }
    if (info.lockType === 'trace') { lines.push('RACE: the trace bar runs fast. Type the phrase and press Enter.'); }
    var key = lines.join('|');
    if (key !== hintKey) {
      hintKey = key;
      var box = $('traceHints');
      box.textContent = '';
      lines.forEach(function (l) { box.appendChild(el('div', '', l)); });
    }

    if (room && room.ok) { room.setLive({ trace: tr, packets: info.packets }); }
  }

  function onJobTick(info) {
    updateJobHud(info);
    if (info.lockType === 'trace') { $('termDot').classList.add('alarm'); } else { $('termDot').classList.remove('alarm'); }
  }

  function onJobDone(res) {
    jobActive = false;
    var t = activeTarget;
    var first = !state.completed[t.id];
    var full = fullPay(t);
    var payout = first ? full : Math.round(full * 0.35);
    var prev = state.completed[t.id] ? state.completed[t.id].bestTime : null;
    var newBest = prev === null || res.timeUsed < prev;

    state.money += payout;
    state.totalEarned += payout;
    state.totalJobs++;
    if (!state.completed[t.id]) { state.completed[t.id] = { count: 0, bestTime: res.timeUsed }; }
    state.completed[t.id].count++;
    if (res.timeUsed < state.completed[t.id].bestTime) { state.completed[t.id].bestTime = res.timeUsed; }
    state.heat = clamp(state.heat + res.heatGain, 0, 100);
    state.heatAt = Date.now();
    var finalWin = t.id === 'grid' && !state.won;
    if (finalWin) { state.won = true; }
    lastJobId = t.id;
    save();
    updateHeader(true);
    refreshRoom();

    /* win overlay */
    $('winKicker').textContent = finalWin ? 'YOU BEAT THE GAME' : first ? 'FIRST CLEAR' : 'REPEAT CLEAR · 35% PAY';
    $('winTitle').textContent = finalWin ? 'GRID OWNED — YOU WIN!' : 'HACK COMPLETE';
    $('winTarget').textContent = t.name;
    $('winNote').textContent = first ? 'First clear pays in full.' : (newBest ? 'New best time! ' : 'Best time: ' + fmtTime(state.completed[t.id].bestTime) + '. ');
    var stats = $('winStats');
    stats.textContent = '';
    [['TIME', fmtTime(res.timeUsed)], ['TRACE LEFT', Math.round(100 - res.trace) + '%'], ['MISTAKES', String(res.mistakes)], ['HEAT', '+' + res.heatGain + '%']].forEach(function (p) {
      var d = el('div', 'ov-stat');
      d.appendChild(el('span', '', p[0]));
      d.appendChild(el('b', '', p[1]));
      stats.appendChild(d);
    });
    var extra = $('winExtra');
    extra.textContent = '';
    if (finalWin) {
      extra.textContent = 'You took down the National Power Grid. Your room is maxed out. Keep playing for fun, or use RESET to start a fresh run.';
    } else if (first) {
      var nt = nextTargetInfo();
      if (nt.ready) {
        extra.textContent = 'NEXT UP: ' + nt.ready.name + ' · ' + fmtMoney(fullPay(nt.ready)) + ' — ready now.';
      } else if (nt.locked) {
        extra.textContent = 'NEXT UP: ' + nt.locked.name + ' — visit the Upgrade Shop. It needs: ' + missingReq(nt.locked).join(', ') + '.';
      } else {
        extra.textContent = 'Every job is cleared. Replay any job for 35% pay, or reset for a new run.';
      }
    } else {
      extra.textContent = 'Money is in the bank. New gear is waiting in the Upgrade Shop.';
    }
    $('winBoard').hidden = false;
    openOverlay('overlayWin');
    animateWinPay(payout);
    Sfx.cash();
  }

  function animateWinPay(total) {
    var node = $('winPay');
    if (winCountAnim) { cancelAnimationFrame(winCountAnim); winCountAnim = 0; }
    var t0 = performance.now(), dur = 900;
    function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      node.textContent = '+' + fmtMoney(total * e);
      if (k < 1) { winCountAnim = requestAnimationFrame(step); } else { winCountAnim = 0; node.textContent = '+' + fmtMoney(total); }
    }
    winCountAnim = requestAnimationFrame(step);
  }

  function onJobFail(res) {
    jobActive = false;
    var t = activeTarget;
    var fine = Math.min(state.money, res.fine);
    state.money -= fine;
    state.heat = clamp(state.heat + res.heat, 0, 100);
    state.heatAt = Date.now();
    state.totalFails++;
    save();
    updateHeader();
    refreshRoom();

    $('failReason').textContent = res.reason === 'trace'
      ? 'The trace hit 100%. The target traced you back and dropped your link.'
      : 'Time ran out. The session closed before you finished the locks.';
    var stats = $('failStats');
    stats.textContent = '';
    [['FINE', '−' + fmtMoney(fine)], ['HEAT', '+' + res.heat + '%'], ['TRACE', Math.round(res.trace) + '%'], ['MISTAKES', String(res.mistakes)]].forEach(function (p) {
      var d = el('div', 'ov-stat');
      d.appendChild(el('span', '', p[0]));
      d.appendChild(el('b', '', p[1]));
      stats.appendChild(d);
    });
    var msg = 'Fine paid: ' + fmtMoney(fine) + '. Heat +' + res.heat + '%.';
    $('winNote').textContent = msg;
    openOverlay('overlayFail');
    flashDanger(true);
    if (fine > 0) { Sfx.fail(); }
  }

  function onJobAbort(res) {
    jobActive = false;
    state.heat = clamp(state.heat + res.heat, 0, 100);
    state.heatAt = Date.now();
    save();
    updateHeader();
    hideOverlays();
    showScreen('board');
    toast('Job aborted. Heat +' + res.heat + '%.');
  }

  /* ---------- overlays ---------- */

  function openOverlay(id) {
    ['overlayWin', 'overlayFail', 'overlayReset'].forEach(function (n) { $(n).hidden = n !== id; });
    document.body.classList.add('overlay-open');
  }

  function hideOverlays() {
    ['overlayWin', 'overlayFail', 'overlayReset'].forEach(function (n) { $(n).hidden = true; });
    document.body.classList.remove('overlay-open');
  }

  function anyOverlayOpen() {
    return !$('overlayWin').hidden || !$('overlayFail').hidden || !$('overlayReset').hidden;
  }

  function flashDanger(big) {
    var f = $('dangerFlash');
    f.classList.remove('flash', 'big');
    void f.offsetWidth;
    f.classList.add('flash');
    if (big) {
      f.classList.add('big');
      var app = $('app');
      app.classList.remove('shake');
      void app.offsetWidth;
      app.classList.add('shake');
      setTimeout(function () { app.classList.remove('shake'); }, 600);
    }
  }

  /* ---------- shop ---------- */

  function renderTabs() {
    var tabs = $('shopTabs');
    tabs.textContent = '';
    D.CATEGORIES.forEach(function (c) {
      var owned = 0, total = 0;
      D.UPGRADE_ORDER.forEach(function (id) {
        var u = D.UPGRADES[id];
        if (u.cat !== c.id) { return; }
        total += u.max; owned += lvl(id);
      });
      var b = el('button', 'tab' + (shopTab === c.id ? ' active' : ''));
      b.type = 'button';
      b.appendChild(el('span', 'tab-name', c.name));
      b.appendChild(el('span', 'tab-count', owned + '/' + total));
      b.addEventListener('click', function () {
        if (shopTab === c.id) { return; }
        shopTab = c.id; Sfx.click(); renderTabs(); renderShopList();
      });
      tabs.appendChild(b);
    });
    var hint = D.CATEGORIES.filter(function (c) { return c.id === shopTab; })[0];
    var h = $('shopHint');
    if (h && hint) { h.textContent = hint.hint; }
  }

  function renderShop() {
    renderTabs();
    renderShopList();
    updateShopRoomInfo();
  }

  function updateShopRoomInfo() {
    var tier = roomTier();
    $('shopTierTag').textContent = D.TIERS[tier].tag;
    $('shopTierSub').textContent = D.TIERS[tier].sub;
    var stats = $('shopStats');
    stats.textContent = '';
    stats.appendChild(el('div', 'shop-stat', 'PC LVL ' + pcLvl() + ' · ' + fmtMoney(state.money) + ' in the bank · HEAT ' + Math.round(state.heat) + '%'));
  }

  function makePips(cur, max) {
    var wrap = el('span', 'up-pips');
    for (var i = 0; i < max; i++) { wrap.appendChild(el('i', i < cur ? 'on' : i === cur ? 'next' : '')); }
    return wrap;
  }

  function renderShopList() {
    var list = $('shopList');
    list.textContent = '';
    var hint = $('shopHint');
    var cat = D.CATEGORIES.filter(function (c) { return c.id === shopTab; })[0];
    if (hint && cat) { hint.textContent = cat.hint; }

    if (shopTab === 'stealth') {
      /* cool down card */
      var cc = el('div', 'up-card cool-card');
      var ch = el('div', 'up-head');
      ch.appendChild(el('span', 'up-name', 'Cool Down'));
      ch.appendChild(el('span', 'up-price', fmtMoney(coolCost())));
      cc.appendChild(ch);
      cc.appendChild(el('p', 'up-blurb', 'Pay to wipe part of your trail. Lowers heat by 35%. Heat also cools on its own while you wait' + (lvl('ghost') ? ' (Ghost: 2x faster).' : '.') + ''));
      var cb = el('button', 'buy-btn');
      cb.type = 'button';
      if (state.heat < 10) { cb.disabled = true; cb.textContent = 'HEAT IS LOW — NO NEED'; }
      else if (state.money < coolCost()) { cb.disabled = true; cb.textContent = 'NEED ' + fmtMoney(coolCost() - state.money) + ' MORE'; }
      else { cb.textContent = 'COOL DOWN · ' + fmtMoney(coolCost()) + '  (HEAT ' + Math.round(state.heat) + '% → ' + Math.max(0, Math.round(state.heat) - 35) + '%)'; }
      cb.addEventListener('click', buyCooldown);
      cc.appendChild(cb);
      var cw = el('div', 'up-effect');
      cw.textContent = 'Current heat: ' + Math.round(state.heat) + '%. Every 10% of heat adds about 3% starting trace to your next job.';
      cc.appendChild(cw);
      list.appendChild(cc);
    }

    D.UPGRADE_ORDER.forEach(function (id) {
      var u = D.UPGRADES[id];
      if (u.cat !== shopTab) { return; }
      var cur = lvl(id);
      var maxed = cur >= u.max;
      var cost = maxed ? 0 : u.costs[cur];
      var card = el('div', 'up-card' + (maxed ? ' maxed' : cur > 0 ? ' owned' : ''));

      var head = el('div', 'up-head');
      var nm = el('span', 'up-name', u.name + ' ');
      nm.appendChild(el('em', 'up-lvl', u.unit ? u.unit + ' ' + cur + ' / ' + u.max : (cur ? 'OWNED' : 'NOT OWNED')));
      head.appendChild(nm);
      head.appendChild(el('span', 'up-price', maxed ? 'MAXED' : fmtMoney(cost)));
      card.appendChild(head);
      card.appendChild(makePips(cur, u.max));
      card.appendChild(el('p', 'up-blurb', u.blurb));

      var eff = el('div', 'up-effect');
      if (cur > 0) {
        eff.appendChild(el('span', 'eff-tag', 'NOW'));
        eff.appendChild(el('span', 'eff-text', u.effect(cur)));
      }
      if (!maxed) {
        eff.appendChild(el('span', 'eff-tag next', 'NEXT'));
        eff.appendChild(el('span', 'eff-text next', u.effect(cur + 1)));
      }
      card.appendChild(eff);

      var btn = el('button', 'buy-btn');
      btn.type = 'button';
      btn.setAttribute('data-buy', id);
      if (maxed) {
        btn.disabled = true;
        btn.textContent = 'MAXED OUT';
      } else if (state.money < cost) {
        btn.disabled = true;
        btn.textContent = 'NEED ' + fmtMoney(cost - state.money) + ' MORE  ·  ' + fmtMoney(cost);
      } else {
        btn.textContent = 'BUY ' + (u.unit ? u.unit + ' ' + (cur + 1) : '') + ' · ' + fmtMoney(cost);
      }
      btn.addEventListener('click', function () { buyUpgrade(id); });
      card.appendChild(btn);
      list.appendChild(card);
    });
  }

  function buyUpgrade(id) {
    var u = D.UPGRADES[id], cur = lvl(id);
    if (cur >= u.max) { return; }
    var cost = u.costs[cur];
    if (state.money < cost) { Sfx.err(); toast('Not enough money. Clear a job or replay an old one.'); return; }
    var tierBefore = roomTier();
    state.money -= cost;
    state.upgrades[id] = cur + 1;
    var tierAfter = roomTier();
    save();
    Sfx.cash();
    updateHeader();
    refreshRoom();
    flashRoom('INSTALLED');
    var label = u.name + (u.unit ? ' ' + u.unit + ' ' + (cur + 1) : '') + ' installed';
    showBuyFlash(tierAfter > tierBefore ? 'ROOM UPGRADED · ' + D.TIERS[tierAfter].tag : 'INSTALLED: ' + u.name);
    renderShop();
    toast(label + '. ' + u.effect(cur + 1) + '.');
  }

  function buyCooldown() {
    if (state.heat < 10) { return; }
    var cost = coolCost();
    if (state.money < cost) { Sfx.err(); toast('Not enough money to cool down.'); return; }
    state.money -= cost;
    state.heat = Math.max(0, state.heat - 35);
    state.heatAt = Date.now();
    save();
    Sfx.cash();
    updateHeader();
    refreshRoom();
    showBuyFlash('COOLED DOWN');
    renderShop();
    updateHub();
    toast('Cooled down. Heat is now ' + Math.round(state.heat) + '%.');
  }

  /* ---------- reset ---------- */

  function askReset() {
    if (jobActive) { toast('Finish or abort the job before you reset.'); return; }
    Sfx.click();
    openOverlay('overlayReset');
  }

  function doReset() {
    state = defaultState();
    activeTarget = null;
    lastJobId = null;
    Sfx.setMuted(false);
    save();
    hideOverlays();
    updateHeader();
    refreshRoom();
    showScreen('hub');
    Sfx.blip();
    toast('Progress reset. Fresh start with $0!');
  }

  /* ---------- init ---------- */

  function bindUI() {
    $('logoBtn').addEventListener('click', function () {
      if (jobActive) { toast('Abort the job first (ESC) to go back to your room.'); return; }
      Sfx.click();
      hideOverlays();
      showScreen('hub');
    });
    $('btnBoard').addEventListener('click', function () { Sfx.click(); showScreen('board'); });
    $('btnShop').addEventListener('click', function () { Sfx.click(); showScreen('shop'); });
    $('btnCool').addEventListener('click', buyCooldown);
    $('boardBack').addEventListener('click', function () { Sfx.click(); showScreen('hub'); });
    $('shopBack').addEventListener('click', function () { Sfx.click(); showScreen('hub'); });
    $('jobAbort').addEventListener('click', function () {
      if (jobActive) { Sfx.click(); engine.abort(); }
    });
    $('btnTunnel').addEventListener('click', function () {
      if (jobActive && engine) { engine.useTunnel(); updateJobHud(engine.info()); engine.focus(); }
    });
    $('btnRun').addEventListener('click', function () {
      if (!jobActive || !engine) { return; }
      Sfx.unlock();
      var input = $('termInput');
      if (engine.pwMode) {
        engine.focus();
        toast('Tap the letter keys or type the code.');
        return;
      }
      if (!input.value.trim()) { input.focus(); toast('Type a command in the terminal line first.'); return; }
      var v = input.value;
      input.value = '';
      engine._syncCursor();
      engine.submit(v);
    });
    $('btnMute').addEventListener('click', function () {
      state.muted = !state.muted;
      Sfx.unlock();
      Sfx.setMuted(state.muted);
      if (!state.muted) { Sfx.click(); }
      save();
      updateHeader();
    });
    $('btnReset').addEventListener('click', askReset);
    $('resetCancel').addEventListener('click', function () { Sfx.click(); hideOverlays(); });
    $('resetConfirm').addEventListener('click', doReset);

    $('winContinue').addEventListener('click', function () {
      Sfx.click();
      hideOverlays();
      showScreen('hub');
    });
    $('winBoard').addEventListener('click', function () {
      Sfx.click();
      hideOverlays();
      showScreen('board');
    });
    $('failRetry').addEventListener('click', function () {
      Sfx.click();
      hideOverlays();
      var t = activeTarget;
      if (t && isUnlocked(t)) { startJob(t); } else { showScreen('hub'); }
    });
    $('failBack').addEventListener('click', function () {
      Sfx.click();
      hideOverlays();
      showScreen('hub');
    });

    /* tapping the terminal body focuses the command line on desktop */
    $('termBody').addEventListener('click', function (e) {
      if (!jobActive || !engine) { return; }
      var tag = e.target && e.target.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'A') { return; }
      var sel = window.getSelection && window.getSelection();
      if (sel && String(sel).length) { return; }
      if (!engine.pwMode) { engine.focus(); }
    });

    document.addEventListener('keydown', function (e) {
      Sfx.unlock();
      if (e.key === 'Escape') {
        if (!$('overlayReset').hidden) { hideOverlays(); return; }
        if (!$('overlayWin').hidden) { $('winContinue').click(); return; }
        if (!$('overlayFail').hidden) { $('failBack').click(); return; }
        if (jobActive && engine && currentScreen === 'job' && document.activeElement !== $('termInput')) {
          engine.abort();
        } else if (jobActive && engine && currentScreen === 'job') {
          engine.abort();
        }
      }
    });
  }

  function boot() {
    state = loadState();
    Sfx.setMuted(state.muted);

    /* 3D room */
    var canvas = document.createElement('canvas');
    canvas.className = 'room-canvas';
    canvas.setAttribute('aria-label', 'Your 3D room');
    try {
      room = new window.Room3D(canvas);
      if (!room.init()) { room = null; }
    } catch (e) { room = null; }
    if (!room) {
      $('roomFallback').hidden = false;
      $('hubRoomHost').style.display = 'none';
      $('shopRoomHost').style.display = 'none';
    }

    engine = new window.JobEngine({
      sfx: Sfx,
      els: { out: $('termOut'), mg: $('mgArea'), input: $('termInput') },
      isDesktop: function () { return !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches); },
      onStart: onJobStart,
      onLock: onLockStart,
      onTick: onJobTick,
      onDone: onJobDone,
      onFail: onJobFail,
      onAbort: onJobAbort,
      danger: flashDanger
    });

    bindUI();
    shopTab = 'pc';
    updateHeader();
    updateHub();
    refreshRoom();
    showScreen('hub');

    setInterval(function () {
      tickCount++;
      var changed = coolHeat();
      if (changed || tickCount % 3 === 0) {
        updateHeader();
        if (!jobActive) { updateHub(); }
        if (currentScreen === 'shop') {
          var cc = $('shopList').querySelector('.cool-card .buy-btn');
          if (cc && changed) { renderShop(); } else { renderTabs(); updateShopRoomInfo(); }
        }
        if (changed) { refreshRoom(); }
      }
      if (tickCount % 10 === 0 && !jobActive) { save(); }
    }, 1000);

    window.addEventListener('beforeunload', function () { if (!jobActive) { save(); } });
    window.addEventListener('pagehide', function () { if (!jobActive) { save(); } });

    /* tiny debug surface for tests and the curious */
    window.__bh = {
      state: function () { return state; },
      roomTier: roomTier,
      roomOk: function () { return !!(room && room.ok); },
      isUnlocked: isUnlocked,
      startJob: startJob,
      screen: function () { return currentScreen; },
      engine: function () { return engine; }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

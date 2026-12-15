/* Become a Hacker - job engine: terminal, commands and the five minigames */
(function (root) {
  'use strict';

  var D = root.GAME_DATA;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rnd(a.length)]; }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = rnd(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) { a.push(i); } return a; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function norm(s) { return String(s).trim().toLowerCase().replace(/\s+/g, ' '); }
  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }

  function JobEngine(host) {
    this.host = host;
    this.sfx = host.sfx;
    this.els = host.els;
    this.active = false;
    this.locks = [];
    this.cur = -1;
    this.curLock = null;
    this.timer = null;
    this.lastTick = 0;
    this.history = [];
    this.histIdx = -1;
    this.draft = '';
    this.builders = {
      port: makePort,
      password: makePassword,
      firewall: makeFirewall,
      trace: makeTrace,
      dump: makeDump
    };
    this._bind();
  }

  /* ---------- terminal output ---------- */

  JobEngine.prototype.clear = function () {
    this.els.out.textContent = '';
  };

  JobEngine.prototype.print = function (text, cls) {
    var out = this.els.out;
    var line = el('div', 'tl' + (cls ? ' ' + cls : ''));
    line.textContent = text;
    out.appendChild(line);
    while (out.children.length > 140) { out.removeChild(out.firstChild); }
    out.scrollTop = out.scrollHeight;
    return line;
  };

  JobEngine.prototype.printParts = function (parts, cls) {
    var out = this.els.out;
    var line = el('div', 'tl' + (cls ? ' ' + cls : ''));
    parts.forEach(function (p) {
      var s = el('span', p[1] || '', p[0]);
      line.appendChild(s);
    });
    out.appendChild(line);
    while (out.children.length > 140) { out.removeChild(out.firstChild); }
    out.scrollTop = out.scrollHeight;
    return line;
  };

  JobEngine.prototype.echo = function (text) {
    this.printParts([['$ ', 'dim'], [text, 'g']]);
  };

  /* ---------- input ---------- */

  JobEngine.prototype._bind = function () {
    var self = this, input = this.els.input;

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (!self.active) { return; }
        if (self.pwMode) {
          input.value = '';
          self.print('Type the code directly. No Enter needed.', 'dim');
          self._syncCursor();
          return;
        }
        var v = input.value;
        input.value = '';
        self._syncCursor();
        self.submit(v);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (!self.active || self.pwMode || !self.history.length) { return; }
        e.preventDefault();
        if (self.histIdx === -1) { self.draft = input.value; self.histIdx = 0; }
        else if (self.histIdx < self.history.length - 1) { self.histIdx++; }
        input.value = self.history[self.histIdx];
        self._syncCursor();
        return;
      }
      if (e.key === 'ArrowDown') {
        if (!self.active || self.pwMode || self.histIdx === -1) { return; }
        e.preventDefault();
        self.histIdx--;
        input.value = self.histIdx < 0 ? self.draft : self.history[self.histIdx];
        self._syncCursor();
        return;
      }
      if (e.key === 'Tab') {
        if (!self.active) { return; }
        e.preventDefault();
        self.autocomplete();
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        self.sfx.key();
        /* quick T for the tunnel when the lock does not use letters */
        if ((e.key === 't' || e.key === 'T') && self.active && input.value === '' && !self.pwMode) {
          var t = self.curLock ? self.curLock.type : null;
          if ((t === 'port' || t === 'firewall' || t === 'dump') && self.tunnelReady) {
            e.preventDefault();
            self.useTunnel();
          }
        }
      }
    });

    input.addEventListener('input', function () {
      self._syncCursor();
      if (self.active && self.curLock && self.curLock.onInput) {
        self.curLock.onInput(input.value, input);
      }
    });

    this.els.mg.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn || !self.active || !self.curLock) { return; }
      if (btn.disabled) { return; }
      var act = btn.getAttribute('data-act');
      var val = btn.getAttribute('data-val') || '';
      if (self.curLock.act) { self.curLock.act(act, val); }
      if (self.host.isDesktop && self.host.isDesktop() && !self.pwMode) {
        try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
      }
    });
  };

  JobEngine.prototype._syncCursor = function () {
    var row = this.els.input.parentNode;
    if (row) { row.classList.toggle('typing', this.els.input.value.length > 0); }
  };

  JobEngine.prototype.focus = function () {
    if (!this.active || this.pwMode) { return; }
    try { this.els.input.focus({ preventScroll: true }); } catch (e) { this.els.input.focus(); }
  };

  JobEngine.prototype.candidates = function () {
    var list = ['help', 'status', 'clear', 'tunnel'];
    var lock = this.curLock;
    if (lock && lock.type === 'port') { list.push('scan'); }
    if (lock && lock.type === 'firewall') { list.push('send'); }
    if (lock && lock.type === 'dump') { list.push('dump', 'skip'); }
    return list;
  };

  JobEngine.prototype.autocomplete = function () {
    var input = this.els.input;
    if (this.pwMode) { return; }
    var val = input.value;
    if (/\s/.test(val.trim())) { return; }
    var part = val.trim().toLowerCase();
    var cands = this.candidates().filter(function (c) { return c.indexOf(part) === 0; });
    if (!cands.length) { this.sfx.err(); return; }
    if (cands.length === 1) {
      input.value = cands[0] + ' ';
      this._syncCursor();
      return;
    }
    /* common prefix */
    var pre = cands[0];
    cands.forEach(function (c) {
      while (pre && c.indexOf(pre) !== 0) { pre = pre.slice(0, -1); }
    });
    if (pre.length > part.length) {
      input.value = pre;
      this._syncCursor();
      this.print('  ' + cands.join('  '), 'dim');
    } else {
      this.print('  ' + cands.join('  '), 'dim');
    }
  };

  /* ---------- job lifecycle ---------- */

  JobEngine.prototype.start = function (job) {
    var self = this;
    var t = job.target, u = job.upgrades, sec = t.sec;
    function lv(id) { return u[id] || 0; }

    this.job = job;
    this.target = t;
    this.u = u;
    this.sec = sec;
    this.startTrace = clamp(4 + sec * 2 + job.heat * 0.30 - (u.ghost ? 8 : 0) - (u.proxy ? 4 : 0), 0, 80);
    this.baseRate = (0.34 + sec * 0.13) * (1 - 0.07 * lv('speed')) * (1 - 0.04 * lv('ram')) * (u.encryptor ? 0.8 : 1) * (u.vpn ? 0.9 : 1);
    this.mistakeBase = (6 + sec * 1.6) * (u.vpn ? 0.88 : 1) * (u.scrambler ? 0.7 : 1);
    this.trace = this.startTrace;
    this.heatGain = 0;
    this.mistakes = 0;
    this.autoFree = !!u.autoinject;
    this.autoFreeUsed = false;
    this.tunnelReady = !!u.tunnel;
    this.tunnelUntil = 0;
    this.timeLeft = 40 + t.locks.length * 50 + 6 * lv('speed');
    this.timeMax = this.timeLeft;
    this.locks = t.locks.map(function (type, i) { return { type: type, done: false, index: i }; });
    this.cur = -1;
    this.curLock = null;
    this.pwMode = false;
    this.active = true;
    this.startedAt = Date.now();
    this.history = []; this.histIdx = -1; this.draft = '';

    this.els.mg.textContent = '';
    this.els.input.value = '';
    this.els.input.readOnly = false;
    this.els.input.placeholder = '';
    this.els.input.disabled = false;
    this._syncCursor();
    this.clear();

    this.printParts([['ghostbox v' + D.VERSION + ' // job session', 'c bold']]);
    this.print('target host: ' + t.host + '   locks: ' + t.locks.length + '   security: ' + sec);
    this.print('starting trace: ' + Math.round(this.startTrace) + '%   heat: ' + Math.round(job.heat) + '%' + (this.tunnelReady ? '   tunnel: READY [T]' : ''), 'dim');
    this.print('connecting', 'a');
    this.sfx.modem();
    this.print('link up. scanner report:', 'dim');
    this.print(t.report, 'a');
    if (this.autoFree) { this.print('Auto-Inject armed: your first mistake this job adds no trace.', 'dim'); }

    this.host.onStart && this.host.onStart(this.info());
    this.startLock(0);
    this.lastTick = performance.now();
    if (this.timer) { clearInterval(this.timer); }
    this.timer = setInterval(function () { self.tick(); }, 100);
    this.focus();
  };

  JobEngine.prototype.startLock = function (i) {
    var type = this.locks[i].type;
    var lock = this.builders[type](this, this.sec);
    lock.index = i;
    lock.done = false;
    this.cur = i;
    this.curLock = lock;
    this.setPwMode(type === 'password');
    this.els.mg.textContent = '';
    this.print('', '');
    this.printParts([['[LOCK ' + (i + 1) + '/' + this.locks.length + '] ', 'a bold'], [D.LOCK_NAMES[type], 'c bold']]);
    this.print(lock.intro, 'dim');
    lock.mount(this.els.mg);
    this.els.input.placeholder = lock.placeholder || '';
    this.els.input.value = '';
    this._syncCursor();
    this.host.onLock && this.host.onLock(lock);
    if (type === 'password') { this.sfx.blip(); } else { this.focus(); }
  };

  JobEngine.prototype.setPwMode = function (on) {
    this.pwMode = !!on;
    var input = this.els.input;
    input.readOnly = false;
    if (on) {
      /* blur so the phone keyboard does not cover the keypad; desktop users can still click the line */
      try { input.blur(); } catch (e) { /* ignore */ }
      input.setAttribute('inputmode', 'none');
    } else {
      input.setAttribute('inputmode', 'text');
    }
  };

  JobEngine.prototype.info = function () {
    var now = performance.now();
    var lock = this.curLock;
    return {
      trace: this.trace,
      timeLeft: this.timeLeft,
      timeMax: this.timeMax,
      tunnelReady: this.tunnelReady,
      tunnelFreeze: Math.max(0, this.tunnelUntil - now) / 1000,
      lockIndex: this.cur,
      lockType: lock ? lock.type : null,
      locks: this.locks,
      packets: lock && lock.packets ? lock.packets() : -1,
      paused: !this.active
    };
  };

  JobEngine.prototype.tick = function () {
    if (!this.active) { return; }
    var now = performance.now();
    var dt = Math.min(0.25, (now - this.lastTick) / 1000);
    this.lastTick = now;

    this.timeLeft -= dt;
    var lock = this.curLock;
    var frozen = this.tunnelUntil > now;
    var rate = this.baseRate * (lock && lock.raceMul ? lock.raceMul : 1);
    if (!frozen) { this.trace = Math.min(100, this.trace + rate * dt); }

    if (lock && lock.tick) { lock.tick(dt); }
    if (!this.active) { return; }
    if (this.trace >= 100) { this.trace = 100; this.fail('trace'); return; }
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.fail('time'); return; }

    this.sfx.setTrace(this.trace / 100);
    if (this.host.onTick) { this.host.onTick(this.info()); }
  };

  JobEngine.prototype.addTrace = function (amount, why) {
    if (!this.active) { return; }
    amount = Math.max(0, amount);
    if (this.autoFree && !this.autoFreeUsed) {
      this.autoFreeUsed = true;
      this.print('>> AUTO-INJECT blocked it: ' + why + ' (trace +0%)', 'c');
      this.sfx.blip();
      return;
    }
    var real = Math.min(amount, 100 - this.trace);
    this.trace = Math.min(100, this.trace + amount);
    this.mistakes++;
    this.heatGain += 2 * (this.u.proxy ? 0.6 : 1);
    this.print('! ' + why + ' — trace +' + Math.round(real) + '%', 'r');
    this.sfx.err();
    if (this.host.danger) { this.host.danger(false); }
  };

  JobEngine.prototype.useTunnel = function () {
    if (!this.active) { return; }
    if (!this.tunnelReady) {
      if (this.u.tunnel) { this.print('The tunnel is already used this job.', 'a'); }
      else { this.print('No tunnel installed. Buy the Tunnel upgrade in the shop.', 'a'); }
      return;
    }
    this.tunnelReady = false;
    this.trace = Math.max(0, this.trace - 30);
    this.tunnelUntil = performance.now() + 6000;
    this.print('>> TUNNEL CUT: trace -30%. The trace is frozen for 6 seconds.', 'c bold');
    this.sfx.ok();
    if (this.curLock && this.curLock.update) { this.curLock.update(); }
  };

  JobEngine.prototype.completeLock = function () {
    var lock = this.curLock;
    if (!lock || lock.done || !this.active) { return; }
    lock.done = true;
    if (this.locks[lock.index]) { this.locks[lock.index].done = true; }
    this.trace = Math.max(0, this.trace - 4);
    this.print('LOCK OPEN: ' + D.LOCK_NAMES[lock.type] + '  (trace -4%)', 'g bold');
    this.sfx.ok();
    this.curLock = null;
    this.pwMode = false;
    this.els.mg.textContent = '';
    this.els.input.value = '';
    this.els.input.setAttribute('inputmode', 'text');
    this._syncCursor();
    if (lock.index + 1 >= this.locks.length) {
      this.succeed();
    } else {
      this.startLock(lock.index + 1);
    }
  };

  JobEngine.prototype.timeUsed = function () {
    return Math.max(0, (Date.now() - this.startedAt) / 1000);
  };

  JobEngine.prototype.stop = function () {
    this.active = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.sfx.stopTrace();
    this.els.mg.textContent = '';
    this.els.input.value = '';
    this.els.input.setAttribute('inputmode', 'text');
    this.pwMode = false;
    this.curLock = null;
    this._syncCursor();
    try { this.els.input.blur(); } catch (e) { /* ignore */ }
  };

  JobEngine.prototype.succeed = function () {
    if (!this.active) { return; }
    var res = {
      timeUsed: this.timeUsed(),
      timeLeft: this.timeLeft,
      trace: this.trace,
      mistakes: this.mistakes,
      heatGain: Math.round(this.heatGain)
    };
    this.stop();
    this.sfx.success();
    this.host.onDone(res);
  };

  JobEngine.prototype.fail = function (reason) {
    if (!this.active) { return; }
    var fine = Math.round(Math.min(this.job.money, 25 + this.sec * 15 + this.target.pay * 0.02));
    var extraHeat = (12 + this.sec * 3) * (this.u.proxy ? 0.6 : 1);
    var res = {
      reason: reason,
      fine: fine,
      heat: Math.round(extraHeat + this.heatGain),
      mistakes: this.mistakes,
      trace: this.trace,
      timeUsed: this.timeUsed()
    };
    this.stop();
    this.sfx.alarm();
    this.host.onFail(res);
  };

  JobEngine.prototype.abort = function () {
    if (!this.active) { return; }
    var heat = Math.round((3 + this.heatGain) * (this.u.proxy ? 0.6 : 1));
    this.stop();
    this.host.onAbort({ heat: heat });
  };

  /* ---------- commands ---------- */

  JobEngine.prototype.submit = function (raw) {
    if (!this.active) { return; }
    var text = String(raw).trim();
    if (!text) { return; }
    this.echo(text);
    if (this.history[0] !== text) { this.history.unshift(text); if (this.history.length > 50) { this.history.pop(); } }
    this.histIdx = -1; this.draft = '';

    var parts = text.split(/\s+/);
    var cmd = parts[0].toLowerCase();
    var args = parts.slice(1);
    var lock = this.curLock;
    var handled = false;

    /* lock-specific command first (trace race accepts any phrase) */
    if (lock && lock.command) {
      handled = lock.command(cmd, args, text);
      if (!this.active) { return; }
    }
    if (handled) {
      if (lock && lock.update) { lock.update(); }
      this.afterAction();
      return;
    }

    if (cmd === 'help' || cmd === '?') {
      this.print('COMMANDS', 'c bold');
      this.print('  help              show this help');
      this.print('  status            show job status');
      this.print('  clear             clear the screen');
      this.print('  tunnel            cut the link: -30 trace, 6s freeze (once per job)');
      if (lock && lock.type === 'port') { this.print('  scan <port>       scan a port number, e.g. scan 443'); }
      if (lock && lock.type === 'firewall') { this.print('  send <node>       send a packet to a node, e.g. send C2'); }
      if (lock && lock.type === 'dump') { this.print('  dump              dump the current file'); this.print('  skip              skip the current file'); }
      if (lock) { this.print('Now: ' + lock.intro, 'a'); }
    } else if (cmd === 'status') {
      var lock = this.curLock;
      this.print('JOB STATUS', 'c bold');
      this.print('  target:  ' + this.target.name + ' (security ' + this.sec + ', ' + this.locks.length + ' locks)');
      this.print('  lock:    ' + (this.cur + 1) + '/' + this.locks.length + (lock ? '  ' + D.LOCK_NAMES[lock.type] : ''));
      this.print('  trace:   ' + Math.round(this.trace) + '%   time left: ' + fmtTime(this.timeLeft));
      this.print('  heat:    +' + Math.round(this.heatGain) + '% this job   mistakes: ' + this.mistakes);
      this.print('  tunnel:  ' + (this.u.tunnel ? (this.tunnelReady ? 'ready [T]' : 'used') : 'not installed'));
      this.print('  shield:  ' + (this.u.autoinject ? (this.autoFreeUsed ? 'used' : 'armed') : 'not installed'));
    } else if (cmd === 'clear') {
      this.clear();
    } else if (cmd === 'tunnel' || cmd === 't') {
      this.useTunnel();
    } else {
      this.print('Unknown command "' + cmd + '". Type help.', 'a');
    }
    this.afterAction();
  };

  JobEngine.prototype.afterAction = function () {
    if (!this.active) { return; }
    if (this.trace >= 100) { this.trace = 100; this.fail('trace'); return; }
    if (this.host.onTick) { this.host.onTick(this.info()); }
  };

  /* =====================================================================
     MINIGAME 1: PORT SCAN
     ===================================================================== */
  function makePort(self, sec) {
    var cfg = ({ 1: { cols: 4, rows: 3, need: 1 }, 2: { cols: 5, rows: 3, need: 2 }, 3: { cols: 6, rows: 4, need: 2 }, 4: { cols: 6, rows: 4, need: 3 }, 5: { cols: 6, rows: 5, need: 3 } })[sec] || { cols: 4, rows: 3, need: 1 };
    var n = cfg.cols * cfg.rows;
    var pool = shuffle(D.PORT_POOL.slice()).slice(0, n);
    var openSet = {};
    shuffle(range(n)).slice(0, Math.min(n, cfg.need + 2)).forEach(function (i) { openSet[i] = true; });
    var cells = pool.map(function (x, i) {
      return { label: String(x.p), svc: x.s, open: !!openSet[i], found: false, bad: false };
    });

    var lock = {
      type: 'port',
      title: 'PORT SCAN',
      cols: cfg.cols,
      need: cfg.need,
      found: 0,
      raceMul: 1,
      placeholder: 'scan <port>  (or tap an open port)',
      intro: 'Find ' + cfg.need + ' open port' + (cfg.need > 1 ? 's' : '') + ' in the grid. Run: scan <port>. Open ports glow green. Closed ports add trace.',
      commands: ['scan'],

      find: function (label) {
        for (var i = 0; i < cells.length; i++) { if (cells[i].label === label) { return cells[i]; } }
        return null;
      },

      mount: function (hostEl) {
        var wrap = el('div', 'mg mg-port');
        this.titleEl = el('div', 'mg-title');
        wrap.appendChild(this.titleEl);
        var grid = el('div', 'ports');
        grid.style.gridTemplateColumns = 'repeat(' + this.cols + ', minmax(0, 1fr))';
        this.btns = {};
        cells.forEach(function (c) {
          var b = el('button', 'port');
          b.type = 'button';
          b.setAttribute('data-act', 'scan');
          b.setAttribute('data-val', c.label);
          var num = el('b', '', c.label);
          var svc = el('small', '', c.open ? c.svc : 'closed');
          b.appendChild(num); b.appendChild(svc);
          grid.appendChild(b);
          c.btn = b; c.svcEl = svc;
        });
        wrap.appendChild(grid);
        hostEl.appendChild(wrap);
        this.refresh();
      },

      refresh: function () {
        var need = this.need, found = this.found;
        this.titleEl.textContent = 'PORT MAP  ·  open ports found: ' + found + '/' + need;
        cells.forEach(function (c) {
          var cls = 'port ' + (c.found ? 'open found' : c.open ? 'open' : c.bad ? 'dead' : 'closed');
          c.btn.className = cls;
          c.svcEl.textContent = c.found ? '✓ ' + c.svc : c.open ? c.svc : 'closed';
        });
      },

      tryScan: function (label, typed) {
        var c = this.find(String(label));
        if (!c) {
          if (typed) { self.print('No port ' + label + ' on this map. Pick a number from the grid.', 'a'); }
          return;
        }
        if (c.found) { self.print('Port ' + c.label + ' is already logged. Pick another open port.', 'dim'); return; }
        if (c.open) {
          c.found = true; this.found++;
          self.print('port ' + c.label + ' — OPEN (' + c.svc + ')  [' + this.found + '/' + this.need + ']', 'g');
          self.sfx.ok();
          this.refresh();
          if (this.found >= this.need) { self.completeLock(); }
        } else {
          c.bad = true;
          self.addTrace(self.mistakeBase * 0.8, 'port ' + c.label + ' is closed');
          this.refresh();
        }
      },

      command: function (cmd, args) {
        if (cmd !== 'scan') { return false; }
        if (!args[0]) { self.print('usage: scan <port>   — open ports glow green.', 'a'); return true; }
        var label = args[0].replace(/[^0-9]/g, '');
        if (!label) { self.print('usage: scan <port>   — for example: scan 443', 'a'); return true; }
        this.tryScan(label, true);
        return true;
      },

      act: function (act, val) {
        if (act === 'scan') { this.tryScan(val, false); }
      },

      tick: function () {},
      update: function () {}
    };
    return lock;
  }

  /* =====================================================================
     MINIGAME 2: PASSWORD CRACK
     ===================================================================== */
  function makePassword(self, sec) {
    var len = ({ 1: 4, 2: 4, 3: 5, 4: 5, 5: 6 })[sec] || 4;
    var gpu = self.u.gpu || 0;
    var letterTime = Math.max(2.2, 4.8 - 0.45 * sec) * (1 + 0.12 * gpu);
    var chars = D.PASSWORD_CHARS;
    var code = [];
    for (var i = 0; i < len; i++) { code.push(chars[rnd(chars.length)]); }
    var prefill = (self.u.autoinject || 0) > 0 ? Math.floor(len / 2) : 0;

    var lock = {
      type: 'password',
      title: 'PASSWORD CRACK',
      raceMul: 1,
      placeholder: 'type the code here, or tap the keys below',
      intro: 'Type the code letter by letter. Each letter has its own timer. Wrong letters or an empty timer add trace.' + (prefill ? ' Auto-Inject pre-filled ' + prefill + ' letters.' : ''),
      commands: [],
      code: code,
      pos: prefill,
      t: letterTime,
      letterTime: letterTime,
      scram: 0,
      pad: [],

      mount: function (hostEl) {
        var self2 = this;
        var wrap = el('div', 'mg mg-pw');
        this.titleEl = el('div', 'mg-title');
        wrap.appendChild(this.titleEl);

        var row = el('div', 'pw-row');
        this.slots = [];
        this.tickers = [];
        for (var i = 0; i < len; i++) {
          var slot = el('div', 'pw-slot');
          var real = el('span', 'pw-char', code[i]);
          var tick = el('span', 'pw-tick', '');
          slot.appendChild(real);
          slot.appendChild(tick);
          row.appendChild(slot);
          this.slots.push(slot); this.tickers.push({ real: real, tick: tick });
        }
        wrap.appendChild(row);

        var tb = el('div', 'pw-timer');
        this.bar = el('i');
        tb.appendChild(this.bar);
        wrap.appendChild(tb);
        this.timerText = el('div', 'pw-timer-text');
        wrap.appendChild(this.timerText);

        var pad = el('div', 'pw-pad');
        var seen = {}, pool = [];
        code.forEach(function (ch) { if (!seen[ch]) { seen[ch] = 1; pool.push(ch); } });
        while (pool.length < Math.min(9, len + 4)) {
          var ch2 = chars[rnd(chars.length)];
          if (!seen[ch2]) { seen[ch2] = 1; pool.push(ch2); }
        }
        shuffle(pool);
        pool.forEach(function (ch) {
          var b = el('button', 'pw-key', ch);
          b.type = 'button';
          b.setAttribute('data-act', 'char');
          b.setAttribute('data-val', ch);
          pad.appendChild(b);
        });
        wrap.appendChild(pad);
        this.noteEl = el('div', 'mg-note', 'Phone: tap the letters. PC: just type.');
        wrap.appendChild(this.noteEl);
        hostEl.appendChild(wrap);
        void self2;
        this.update();
      },

      update: function () {
        var pos = this.pos;
        this.titleEl.textContent = 'CODE LOCK  ·  ' + Math.min(pos, len) + '/' + len + ' letters cracked' + (this.pos < len ? '  ·  next letter is highlighted' : '');
        for (var i = 0; i < len; i++) {
          var s = this.slots[i], tk = this.tickers[i];
          if (i < pos) {
            s.className = 'pw-slot solved';
            tk.real.textContent = code[i];
            tk.tick.textContent = '✓';
          } else if (i === pos) {
            s.className = 'pw-slot current';
            tk.real.textContent = code[i];
            tk.tick.textContent = code[rnd(chars.length)];
          } else {
            s.className = 'pw-slot todo';
            tk.real.textContent = code[i];
            tk.tick.textContent = code[rnd(chars.length)];
          }
        }
        var pct = clamp(this.t / this.letterTime, 0, 1) * 100;
        this.bar.style.width = pct.toFixed(1) + '%';
        this.bar.className = pct < 30 ? 'low' : '';
        this.timerText.textContent = this.pos < len ? 'next letter timer: ' + Math.max(0, this.t).toFixed(1) + 's' : 'code accepted';
      },

      tick: function (dt) {
        if (this.pos >= len) { return; }
        this.t -= dt;
        this.scram += dt;
        if (this.t <= 0) {
          this.t = this.letterTime;
          self.addTrace(self.mistakeBase * 0.65, 'letter timer ran out');
        }
        this.update();
      },

      onInput: function (value, inputEl) {
        var s = String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
        inputEl.value = '';
        for (var i = 0; i < s.length; i++) {
          if (this.pos >= len || !self.active) { break; }
          this.typeChar(s.charAt(i));
        }
      },

      typeChar: function (ch) {
        if (this.pos >= len || !self.active) { return; }
        ch = String(ch).toUpperCase();
        if (ch === code[this.pos]) {
          this.pos++;
          this.t = this.letterTime;
          self.sfx.tone(620 + this.pos * 90, 0.06, 'triangle', 0.1);
          self.print('  ' + code.slice(0, this.pos).join(' ') + (this.pos < len ? '  _'.repeat(1) : '  ✓'), 'g');
          this.update();
          if (this.pos >= len) {
            this.update();
            self.completeLock();
          }
        } else {
          self.addTrace(self.mistakeBase * 0.6, 'wrong letter "' + ch + '"');
          this.t = this.letterTime;
          this.update();
        }
      },

      act: function (act, val) {
        if (act === 'char') { this.typeChar(val); }
      },

      command: function () {
        self.print('Type the highlighted letter directly. On a phone, tap the letter keys.', 'dim');
        return true;
      }
    };
    return lock;
  }

  /* =====================================================================
     MINIGAME 3: FIREWALL BYPASS
     ===================================================================== */
  function makeFirewall(self, sec) {
    var cfg = ({ 1: { cols: 4, rows: 3, need: 2 }, 2: { cols: 4, rows: 4, need: 2 }, 3: { cols: 5, rows: 4, need: 3 }, 4: { cols: 6, rows: 4, need: 3 }, 5: { cols: 6, rows: 5, need: 4 } })[sec] || { cols: 4, rows: 4, need: 2 };
    var ice = (self.u.icebreaker || 0) > 0;
    var gpu = self.u.gpu || 0;
    var n = cfg.cols * cfg.rows;
    var idxs = shuffle(range(n));
    var weak = {};
    idxs.slice(0, cfg.need).forEach(function (i) { weak[i] = true; });
    var cells = [];
    for (var i = 0; i < n; i++) {
      var rowCh = String.fromCharCode(65 + Math.floor(i / cfg.cols));
      var colN = (i % cfg.cols) + 1;
      cells.push({ label: rowCh + colN, weak: !!weak[i], state: '', hint: gpu >= 2 && i === idxs[0] });
    }

    var lock = {
      type: 'firewall',
      title: 'FIREWALL BYPASS',
      cols: cfg.cols,
      need: cfg.need,
      openCount: 0,
      packetsLeft: cfg.need + 2 + (ice ? 1 : 0),
      freeUsed: false,
      ice: ice,
      raceMul: 1,
      placeholder: 'send <node>  (or tap a node)',
      intro: 'Send packets to weak nodes only. You need ' + cfg.need + ' weak nodes. You have ' + (cfg.need + 2 + (ice ? 1 : 0)) + ' packets. Wrong picks add trace.' + (ice ? ' ICE Breaker: first wrong pick is free.' : '') + (gpu >= 2 ? ' GPU overlay marks one weak node.' : ''),
      commands: ['send'],

      packets: function () { return this.packetsLeft; },

      find: function (label) {
        for (var i = 0; i < cells.length; i++) { if (cells[i].label === label) { return cells[i]; } }
        return null;
      },

      mount: function (hostEl) {
        var wrap = el('div', 'mg mg-fw');
        this.titleEl = el('div', 'mg-title');
        wrap.appendChild(this.titleEl);
        var grid = el('div', 'nodes');
        grid.style.gridTemplateColumns = 'repeat(' + this.cols + ', minmax(0, 1fr))';
        cells.forEach(function (c) {
          var b = el('button', 'node', c.label);
          b.type = 'button';
          b.setAttribute('data-act', 'send');
          b.setAttribute('data-val', c.label);
          grid.appendChild(b);
          c.btn = b;
        });
        wrap.appendChild(grid);
        this.footEl = el('div', 'mg-foot');
        wrap.appendChild(this.footEl);
        hostEl.appendChild(wrap);
        this.refresh();
      },

      refresh: function () {
        var opened = this.openCount, need = this.need, left = this.packetsLeft;
        this.titleEl.textContent = 'FIREWALL GRID  ·  weak nodes found: ' + opened + '/' + need;
        cells.forEach(function (c) {
          var cls = 'node';
          if (c.state === 'open') { cls += ' weak'; }
          else if (c.state === 'burned') { cls += ' burned'; }
          else if (c.hint) { cls += ' hint'; }
          c.btn.className = cls;
          c.btn.textContent = c.label + (c.state === 'open' ? ' ✓' : c.state === 'burned' ? ' ✕' : '');
        });
        var pips = '';
        for (var i = 0; i < Math.max(4, left); i++) { pips += i < left ? '▮' : '▯'; }
        this.footEl.textContent = 'packets left: ' + pips + ' (' + left + ')   ·   weak path: ' + opened + '/' + need + (this.ice ? (this.freeUsed ? '   ·   ICE shield used' : '   ·   ICE shield ready') : '');
      },

      trySend: function (label) {
        label = String(label).toUpperCase().replace(/[^A-Z0-9]/g, '');
        var c = this.find(label);
        if (!c) { self.print('No node "' + label + '" on this grid. Use a name like C2.', 'a'); return; }
        if (c.state === 'open') { self.print('Node ' + c.label + ' is already open. Send to another node.', 'dim'); return; }
        if (c.state === 'burned') { self.print('Node ' + c.label + ' is already burned. Send to another node.', 'dim'); return; }
        this.packetsLeft--;
        if (c.weak) {
          c.state = 'open'; this.openCount++;
          self.print('packet -> ' + c.label + '  WEAK NODE. Path open [' + this.openCount + '/' + this.need + ']', 'g');
          self.sfx.ok();
          this.refresh();
          if (this.openCount >= this.need) { self.completeLock(); return; }
        } else {
          c.state = 'burned';
          if (this.ice && !this.freeUsed) {
            this.freeUsed = true;
            self.print('packet -> ' + c.label + '  strong node — ICE Breaker absorbed it (free mistake).', 'c');
            self.sfx.blip();
          } else {
            self.addTrace(self.mistakeBase, 'node ' + c.label + ' is strong');
          }
          this.refresh();
        }
        if (self.active && this.packetsLeft <= 0 && this.openCount < this.need) {
          this.packetsLeft = (this.need - this.openCount) + 2;
          self.print('packets empty — firewall resets the burst. Trace +' + Math.round(self.mistakeBase * 0.8) + '%', 'a');
          self.addTrace(self.mistakeBase * 0.8, 'packet burst jammed');
          this.refresh();
        }
      },

      command: function (cmd, args) {
        if (cmd !== 'send') { return false; }
        if (!args[0]) { self.print('usage: send <node>   — for example: send C2', 'a'); return true; }
        this.trySend(args[0]);
        return true;
      },

      act: function (act, val) {
        if (act === 'send') { this.trySend(val); }
      },

      tick: function () {},
      update: function () { this.refresh(); }
    };
    return lock;
  }

  /* =====================================================================
     MINIGAME 4: TRACE RACE
     ===================================================================== */
  function makeTrace(self, sec) {
    var pool = D.PHRASES.filter(function (p) { return sec >= 5 ? p.split(' ').length >= 4 : p.split(' ').length <= 4; });
    if (!pool.length) { pool = D.PHRASES; }
    var phrase = pick(pool);
    var lock = {
      type: 'trace',
      title: 'TRACE RACE',
      raceMul: 3.2 + 0.25 * sec,
      placeholder: 'type the phrase exactly, then press ENTER',
      intro: 'TRACE RACE! The trace bar is filling fast. Type this phrase exactly and press Enter: "' + phrase + '". A wrong phrase adds trace.',
      commands: [],

      mount: function (hostEl) {
        var wrap = el('div', 'mg mg-trace');
        this.titleEl = el('div', 'mg-title', 'CUT THE LINK  ·  type the phrase, then press ENTER');
        wrap.appendChild(this.titleEl);
        var ph = el('div', 'trace-phrase');
        this.spans = [];
        for (var i = 0; i < phrase.length; i++) {
          var ch = phrase.charAt(i);
          var sp = el('span', ch === ' ' ? 'tspace' : 'tch', ch === ' ' ? '␣' : ch);
          ph.appendChild(sp);
          this.spans.push(sp);
        }
        wrap.appendChild(ph);
        this.statusEl = el('div', 'mg-note', '0 / ' + phrase.length + ' characters  ·  case does not matter');
        wrap.appendChild(this.statusEl);
        var tip = el('div', 'mg-foot', 'Tip: on a phone, tap the input line below to open the keyboard.');
        wrap.appendChild(tip);
        hostEl.appendChild(wrap);
        this.update();
      },

      typed: function () { return norm(self.els.input.value); },

      update: function () {
        var t = this.typed();
        var good = 0;
        for (var i = 0; i < phrase.length; i++) {
          var cls = 'tch';
          if (phrase.charAt(i) === ' ') { cls = 'tspace'; }
          if (i < t.length) {
            cls += phrase.charAt(i) === t.charAt(i) ? ' ok' : ' bad';
            if (phrase.charAt(i) === t.charAt(i)) { good++; }
          }
          this.spans[i].className = cls;
        }
        this.statusEl.textContent = good + ' / ' + phrase.length + ' characters right  ·  case does not matter';
      },

      onInput: function () { this.update(); },

      command: function (cmd, args, raw) {
        if (!norm(raw)) { return true; }
        if (norm(raw) === norm(phrase)) {
          self.print('phrase accepted — link cut cleanly.', 'g');
          self.completeLock();
        } else {
          self.addTrace(self.mistakeBase * 1.1, 'phrase mismatch');
          self.els.input.value = '';
          self._syncCursor();
          this.update();
        }
        return true;
      },

      tick: function () {},
      act: function () {}
    };
    return lock;
  }

  /* =====================================================================
     MINIGAME 5: DATA DUMP
     ===================================================================== */
  function makeDump(self, sec) {
    var need = 3 + Math.floor(sec / 2);
    var ssd = self.u.ssd || 0;
    var fileTime = (4.4 - 0.25 * sec) * (1 + 0.16 * ssd);

    var lock = {
      type: 'dump',
      title: 'DATA DUMP',
      need: need,
      dumped: 0,
      files: [],
      idx: 0,
      t: fileTime,
      fileTime: fileTime,
      raceMul: 1,
      placeholder: 'dump  or  skip',
      intro: 'Files scroll past one by one. Dump LOOT files. Skip JUNK and TRAP files. You need ' + need + ' LOOT dumps. Dumping junk or traps adds trace.' + (ssd ? ' SSD: scroll is ' + (16 * ssd) + '% slower.' : ''),
      commands: ['dump', 'skip'],

      newStream: function () {
        var remaining = need - this.dumped;
        var total = remaining * 2 + 3;
        var lootNames = shuffle(D.FILES.LOOT.slice());
        var junkNames = shuffle(D.FILES.JUNK.slice());
        var trapNames = shuffle(D.FILES.TRAP.slice());
        var arr = [];
        var i;
        for (i = 0; i < remaining + 1; i++) { arr.push({ tag: 'LOOT', name: lootNames[i % lootNames.length] }); }
        var startJunk = Math.random() < 0.5;
        for (i = 0; i < total - (remaining + 1); i++) {
          var isJunk = (i % 2 === 0) === startJunk;
          arr.push(isJunk
            ? { tag: 'JUNK', name: junkNames[(i >> 1) % junkNames.length] }
            : { tag: 'TRAP', name: trapNames[(i >> 1) % trapNames.length] });
        }
        shuffle(arr);
        arr.forEach(function (f) {
          f.size = (0.4 + Math.random() * 96).toFixed(1) + ' MB';
          f.id = Math.random().toString(36).slice(2);
        });
        this.files = arr;
        this.idx = 0;
        this.t = fileTime;
      },

      cur: function () { return this.files[this.idx] || null; },

      mount: function (hostEl) {
        var wrap = el('div', 'mg mg-dump');
        wrap.appendChild(el('div', 'mg-title', 'FILE STREAM  ·  dump LOOT, skip JUNK and TRAP'));
        this.cardEl = el('div', 'dump-card');
        this.badgeEl = el('span', 'dump-badge');
        this.nameEl = el('span', 'dump-name');
        var meta = el('div', 'dump-meta');
        this.sizeEl = el('span', 'dump-size');
        this.countEl = el('span', 'dump-count');
        meta.appendChild(this.sizeEl); meta.appendChild(this.countEl);
        var top = el('div', 'dump-top');
        top.appendChild(this.badgeEl); top.appendChild(this.nameEl);
        this.cardEl.appendChild(top);
        this.cardEl.appendChild(meta);
        var bar = el('div', 'dump-bar'); this.barEl = el('i'); bar.appendChild(this.barEl);
        this.cardEl.appendChild(bar);
        wrap.appendChild(this.cardEl);
        var q = el('div', 'dump-queue');
        this.qEl = el('div', 'dump-queue-lines');
        q.appendChild(el('span', 'dim', 'next in stream:'));
        q.appendChild(this.qEl);
        wrap.appendChild(q);
        var btns = el('div', 'dump-btns');
        var bd = el('button', 'mg-btn dump', 'DUMP  [loot]');
        bd.type = 'button'; bd.setAttribute('data-act', 'dump');
        var bs = el('button', 'mg-btn skip', 'SKIP  [junk]');
        bs.type = 'button'; bs.setAttribute('data-act', 'skip');
        btns.appendChild(bd); btns.appendChild(bs);
        wrap.appendChild(btns);
        hostEl.appendChild(wrap);
        this.newStream();
        this.update();
      },

      update: function () {
        var f = this.cur();
        if (!f) { return; }
        this.cardEl.className = 'dump-card tag-' + f.tag.toLowerCase();
        this.badgeEl.textContent = f.tag;
        this.nameEl.textContent = f.name;
        this.sizeEl.textContent = f.size + '  ·  file ' + (this.idx + 1) + ' of ' + this.files.length;
        this.countEl.textContent = 'loot dumped: ' + this.dumped + '/' + this.need;
        var pct = clamp(this.t / this.fileTime, 0, 1) * 100;
        this.barEl.style.width = pct.toFixed(1) + '%';
        this.barEl.className = pct < 30 ? 'low' : '';
        /* queue preview */
        var q = this.qEl;
        q.textContent = '';
        var self2 = this;
        for (var i = 1; i <= 3; i++) {
          var nf = this.files[this.idx + i];
          if (!nf) { break; }
          q.appendChild(el('div', 'qline', '· ' + nf.name));
        }
        void self2;
      },

      bump: function () {
        /* restart the card enter animation */
        this.cardEl.classList.remove('in');
        void this.cardEl.offsetWidth;
        this.cardEl.classList.add('in');
      },

      advance: function () {
        this.idx++;
        this.t = this.fileTime;
        if (this.idx >= this.files.length) {
          if (this.dumped < this.need) {
            self.print('stream ended before you got the loot — reconnecting to the stream...', 'a');
            self.addTrace(self.mistakeBase * 0.5, 'stream reconnect');
            this.newStream();
          }
        }
        this.bump();
        this.update();
      },

      tick: function (dt) {
        if (!this.cur()) { return; }
        this.t -= dt;
        if (this.t <= 0) {
          var f = this.cur();
          if (f.tag === 'LOOT') { self.print('too slow: LOOT ' + f.name + ' scrolled past', 'dim'); }
          else { self.sfx.blip(); }
          this.advance();
          return;
        }
        var pct = clamp(this.t / this.fileTime, 0, 1) * 100;
        this.barEl.style.width = pct.toFixed(1) + '%';
        this.barEl.className = pct < 30 ? 'low' : '';
      },

      doDump: function () {
        var f = this.cur();
        if (!f || !self.active) { return; }
        if (f.tag === 'LOOT') {
          this.dumped++;
          self.print('dumped LOOT: ' + f.name + '  [' + this.dumped + '/' + this.need + ']', 'g');
          self.sfx.ok();
          if (this.dumped >= this.need) { self.completeLock(); return; }
          this.advance();
        } else {
          var what = f.tag === 'TRAP' ? 'honeypot TRAP file' : 'JUNK file';
          self.addTrace(self.mistakeBase * (f.tag === 'TRAP' ? 1.15 : 0.85), 'dumped ' + what + ' "' + f.name + '"');
          this.advance();
        }
      },

      doSkip: function () {
        var f = this.cur();
        if (!f || !self.active) { return; }
        if (f.tag === 'LOOT') { self.print('skipped LOOT: ' + f.name + ' (no harm, no credit)', 'dim'); }
        else { self.print('skipped ' + f.tag + ': ' + f.name, 'dim'); }
        self.sfx.blip();
        this.advance();
      },

      command: function (cmd) {
        if (cmd === 'dump') { this.doDump(); return true; }
        if (cmd === 'skip') { this.doSkip(); return true; }
        return false;
      },

      act: function (act) {
        if (act === 'dump') { this.doDump(); }
        else if (act === 'skip') { this.doSkip(); }
      }
    };
    return lock;
  }

  root.JobEngine = JobEngine;
  root.JobEngine._helpers = { fmtTime: fmtTime, norm: norm, clamp: clamp };
})(typeof window !== 'undefined' ? window : globalThis);

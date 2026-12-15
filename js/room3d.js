/* Become a Hacker - live Three.js r128 cutaway room.
   Based on the approved look mockup: three tiers, extra props per upgrade,
   slow camera drift, dust, flickering screens and a buy flash. */
(function (root) {
  'use strict';

  var THREE = root.THREE;
  var D = root.GAME_DATA;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function Room3D(canvas) {
    this.canvas = canvas;
    this.host = null;
    this.visible = false;
    this.ok = false;
    this.state = null;
    this.sig = '';
    this.time = 0;
    this.flashT = 0;
    this.flashLabel = '';
    this.root = null;
    this.screens = [];
    this.blinkers = [];
    this.rotators = [];
    this.dust = null;
    this.basePos = { x: 3.05, y: 3.15, z: 5.75 };
    this.look = { x: -0.05, y: 0.98, z: -0.75 };
    this.fit = 1;
    this.raf = 0;
    this._tick = this.tick.bind(this);
    this._onVis = this.onVisibility.bind(this);
    this.lastNow = 0;
    this.screenClock = 0;
    this.status = 'BECOME A HACKER // ready';
    this.lines = ['scanning...', 'target: none', 'bank: $0'];
  }

  Room3D.prototype.init = function () {
    if (!THREE) { return false; }
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'default' });
    } catch (e) {
      return false;
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 1.6));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070a);
    this.scene.fog = new THREE.FogExp2(0x05070a, 0.026);

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60);
    this.camera.position.set(this.basePos.x, this.basePos.y, this.basePos.z);
    this.camera.lookAt(this.look.x, this.look.y, this.look.z);

    this.flashLight = new THREE.PointLight(0xffffff, 0, 9, 2);
    this.flashLight.position.set(0.2, 1.9, -0.2);
    this.scene.add(this.flashLight);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.ok = true;
    document.addEventListener('visibilitychange', this._onVis);
    return true;
  };

  Room3D.prototype.mount = function (hostEl) {
    if (!this.ok || !hostEl) { return; }
    if (this.canvas.parentNode !== hostEl) { hostEl.appendChild(this.canvas); }
    this.host = hostEl;
    this.resize();
  };

  Room3D.prototype.setVisible = function (v) {
    this.visible = !!v;
    if (this.visible) {
      this.resize();
      if (!this.raf) { this.lastNow = 0; this.raf = root.requestAnimationFrame(this._tick); }
    }
  };

  Room3D.prototype.onVisibility = function () {
    if (document.hidden) {
      if (this.raf) { root.cancelAnimationFrame(this.raf); this.raf = 0; }
    } else if (this.visible && !this.raf) {
      this.lastNow = 0;
      this.raf = root.requestAnimationFrame(this._tick);
    }
  };

  Room3D.prototype.resize = function () {
    if (!this.ok || !this.host) { return; }
    var w = this.host.clientWidth || 800;
    var h = this.host.clientHeight || 450;
    w = Math.max(200, w); h = Math.max(180, h);
    this.renderer.setSize(w, h, false);
    var aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    /* Pull the camera back on narrow or portrait screens so the room fits. */
    var want = 1.5;
    this.fit = aspect >= want ? 1 : clamp(Math.pow(want / aspect, 0.82), 1, 2.35);
    this.size = { w: w, h: h };
  };

  /* ---------- state / tiers ---------- */

  Room3D.prototype.setState = function (state) {
    if (!this.ok) { return; }
    this.state = state;
    var u = state.upgrades;
    var pcLevels = 0;
    D.PC_IDS.forEach(function (id) { pcLevels += (u[id] || 0); });
    var tier = pcLevels >= 6 ? 2 : pcLevels >= 1 ? 1 : 0;
    this.lines = [
      'bank: $' + Math.round(state.money).toLocaleString('en-US'),
      'jobs cleared: ' + state.jobsDone,
      'heat: ' + Math.round(state.heat) + '%',
      'pc lvl: ' + (1 + pcLevels)
    ];
    var sig = [tier, u.cpu, u.ram, u.gpu, u.ssd, u.speed, u.proxy, u.vpn, u.tunnel, u.encryptor, u.ghost, u.icebreaker, u.scrambler, u.autoinject].join('|');
    this.tier = tier;
    if (sig !== this.sig) {
      this.sig = sig;
      this.build(tier, u);
    } else {
      this.updateScreens();
    }
  };

  Room3D.prototype.disposeRoot = function () {
    var root = this.root;
    if (!root) { return; }
    root.traverse(function (o) {
      if (o.geometry) { o.geometry.dispose(); }
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          if (m.map) { m.map.dispose(); }
          m.dispose();
        });
      }
    });
    while (root.children.length) { root.remove(root.children[0]); }
    this.screens = [];
    this.blinkers = [];
    this.rotators = [];
    this.dust = null;
  };

  /* ---------- build helpers (scoped to the root group) ---------- */

  Room3D.prototype.build = function (tier, u) {
    var self = this;
    var root = this.root;
    this.disposeRoot();

    this.scene.background.setHex(tier === 0 ? 0x05070a : 0x06080d);
    this.scene.fog.color.setHex(tier === 0 ? 0x04060a : 0x06080d);
    this.scene.fog.density = tier === 0 ? 0.028 : 0.022;

    function M(color, o) {
      o = o || {};
      return new THREE.MeshStandardMaterial({
        color: color,
        roughness: o.r !== undefined ? o.r : 0.8,
        metalness: o.m || 0,
        emissive: o.e || 0x000000,
        emissiveIntensity: o.ei !== undefined ? o.ei : 1,
        transparent: !!o.t,
        opacity: o.o !== undefined ? o.o : 1
      });
    }
    function add(mesh) { root.add(mesh); return mesh; }
    function box(w, h, d, m, x, y, z, ry) {
      var ms = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      ms.position.set(x, y, z);
      if (ry) { ms.rotation.y = ry; }
      ms.castShadow = true; ms.receiveShadow = true;
      return add(ms);
    }
    function cyl(rt, rb, h, m, x, y, z, seg) {
      var ms = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 16), m);
      ms.position.set(x, y, z);
      ms.castShadow = true; ms.receiveShadow = true;
      return add(ms);
    }
    function light(color, intensity, dist, x, y, z) {
      var l = new THREE.PointLight(color, intensity, dist, 2);
      l.position.set(x, y, z);
      add(l);
      return l;
    }
    function blink(mesh, min, max, speed, phase) {
      self.blinkers.push({ mesh: mesh, min: min, max: max, speed: speed, phase: phase || 0 });
      return mesh;
    }

    /* Screen with a live redraw function. */
    function makeScreen(draw, w, h, x, y, z, ry, opts) {
      opts = opts || {};
      var c = document.createElement('canvas');
      c.width = 640; c.height = 360;
      var g = c.getContext('2d');
      var tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      var mat = new THREE.MeshBasicMaterial({ map: tex, fog: false, toneMapped: false, transparent: true, opacity: 1 });
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      if (ry) { m.rotation.y = ry; }
      add(m);
      var rec = { canvas: c, ctx: g, tex: tex, mat: mat, draw: draw, base: opts.opacity || 1, speed: opts.flicker || 11, phase: Math.random() * 6 };
      rec.redraw = function () {
        g.save();
        draw(g, 640, 360, self);
        g.restore();
        tex.needsUpdate = true;
      };
      rec.redraw();
      self.screens.push(rec);
      return m;
    }

    /* Classic mockup helper: lines of text. */
    function textScreen(linesFn, fg, bg, title, w, h, x, y, z, ry, opts) {
      return makeScreen(function (g, W, H, room) {
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        /* faint grid */
        g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 1;
        for (var gx = 0; gx < W; gx += 32) { g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, H); g.stroke(); }
        g.fillStyle = fg;
        g.font = 'bold 18px Consolas, "DejaVu Sans Mono", monospace';
        if (title) {
          g.font = 'bold 17px Consolas, "DejaVu Sans Mono", monospace';
          g.fillText(title, 18, 30);
          g.fillRect(18, 40, W - 36, 1);
        }
        var lines = linesFn(room);
        lines.forEach(function (t, i) {
          g.globalAlpha = Math.max(0.55, 1 - i * 0.02);
          g.fillText(String(t).slice(0, 44), 18, (title ? 72 : 44) + i * 27);
        });
        g.globalAlpha = 1;
        /* little scrollbar */
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(W - 12, 56, 4, H - 76);
      }, w, h, x, y, z, ry, opts);
    }

    function plant(x, y, z, s) {
      cyl(0.15 * s, 0.11 * s, 0.22 * s, M(0x2c2f36, { r: 0.7 }), x, y + 0.11 * s, z, 14);
      cyl(0.14 * s, 0.14 * s, 0.02 * s, M(0x3a3028), x, y + 0.22 * s, z, 14);
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI * 2 / 6;
        var hh = 0.42 * s + (i % 3) * 0.12 * s;
        var leaf = box(0.1 * s, hh, 0.015 * s, M(i % 2 ? 0x2f8f5c : 0x236f47, { r: 0.9 }), x + Math.cos(a) * 0.11 * s, y + 0.22 * s + hh / 2, z + Math.sin(a) * 0.11 * s, a);
        leaf.rotation.z = Math.sin(a) * 0.3; leaf.rotation.x = -Math.cos(a) * 0.3;
      }
    }
    function card(x, y, z, w, h, d, c, ry) { return box(w, h, d, M(c, { r: 0.95 }), x, y, z, ry); }

    /* ---------- room shell ---------- */
    var floorCol = tier === 0 ? 0x2b2b2d : tier === 1 ? 0x4a3523 : 0x2e2219;
    var wallCol = tier === 0 ? 0x232830 : tier === 1 ? 0x252b34 : 0x1b2029;
    box(7, 0.2, 5, M(floorCol, { r: 0.95 }), 0, -0.1, 0);
    box(7, 3.1, 0.2, M(wallCol, { r: 0.95 }), 0, 1.55, -2.6);
    box(0.2, 3.1, 5, M(wallCol, { r: 0.95 }), -3.6, 1.55, 0);
    /* baseboards */
    box(7, 0.14, 0.06, M(tier === 0 ? 0x1a1d22 : 0x14181f), 0, 0.07, -2.48);
    box(0.06, 0.14, 5, M(tier === 0 ? 0x1a1d22 : 0x14181f), -3.48, 0.07, 0);

    /* ---------- window ---------- */
    var winX = -2.15, winY = 1.95, winW = tier === 0 ? 0.85 : 1.15, winH = tier === 0 ? 0.7 : 0.95;
    box(winW + 0.14, winH + 0.14, 0.06, M(0x14181e, { r: 0.7 }), winX, winY, -2.49);
    var sky = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), new THREE.MeshBasicMaterial({ color: tier === 0 ? 0x0d1620 : 0x122a3d, fog: false }));
    sky.position.set(winX, winY, -2.455); add(sky);
    for (var i = 0; i < 14; i++) {
      var bw = 0.06 + ((i * 37) % 5) * 0.02, bh = 0.14 + ((i * 53) % 7) * 0.07;
      var bm = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ color: tier === 0 ? 0x1c3340 : 0x2b5a72, fog: false }));
      bm.position.set(winX - winW / 2 + 0.1 + (i % 5) * (winW / 5.2), winY - winH / 2 + bh / 2, -2.45);
      add(bm);
    }
    box(0.04, winH, 0.04, M(0x1b2027), winX, winY, -2.44);
    box(winW, 0.04, 0.04, M(0x1b2027), winX, winY, -2.44);
    /* light on the window from the screens */
    box(winW + 0.1, 0.05, 0.12, M(0x1b2027), winX, winY - winH / 2 - 0.05, -2.42);
    var moon = new THREE.SpotLight(0x6ea8ff, tier === 0 ? 0.3 : 0.55, 9, 0.6, 0.6, 1.2);
    moon.position.set(winX, winY + 0.2, -2.0);
    moon.target.position.set(-0.4, 0, -0.4);
    add(moon); add(moon.target);

    /* ---------- bed on left ---------- */
    if (tier === 0) {
      box(0.95, 0.16, 2.0, M(0x4c4a44, { r: 1 }), -2.9, 0.1, 0.2);
      box(0.6, 0.1, 0.4, M(0x6b665a, { r: 1 }), -2.95, 0.23, -0.35);
      box(0.9, 0.07, 1.0, M(0x3c4a55, { r: 1 }), -2.88, 0.21, 0.55);
    } else {
      box(1.05, 0.28, 2.05, M(tier === 1 ? 0x3b2f24 : 0x23262d, { r: 0.8 }), -2.95, 0.16, 0.1);
      box(0.98, 0.16, 1.98, M(tier === 1 ? 0x8d8d90 : 0xe8e8ee, { r: 0.95 }), -2.95, 0.38, 0.1);
      box(0.62, 0.1, 0.36, M(0xffffff, { r: 1 }), -2.95, 0.5, -0.55);
      box(0.98, 0.1, 1.35, M(tier === 1 ? 0x3d5b8a : 0x1f6f8b, { r: 1 }), -2.95, 0.5, 0.42);
      box(1.05, 0.5, 0.06, M(tier === 1 ? 0x2a2119 : 0x1b1d22), -2.95, 0.35, -0.94);
    }

    /* ---------- desk ---------- */
    var deskMat = M(tier === 0 ? 0x4a3a2a : tier === 1 ? 0x2b2f36 : 0x1d2026, { r: 0.85 });
    var deskW = tier === 2 ? 3.0 : 2.6;
    box(deskW, 0.08, 0.88, deskMat, 0, 0.86, -1.55);
    if (tier === 0) {
      box(0.09, 0.84, 0.08, M(0x2c2118, { r: 0.95 }), -1.2, 0.42, -1.95);
      box(0.09, 0.84, 0.08, M(0x2c2118, { r: 0.95 }), -1.2, 0.42, -1.17);
      box(0.09, 0.84, 0.08, M(0x2c2118, { r: 0.95 }), 1.2, 0.42, -1.95);
      box(0.09, 0.84, 0.08, M(0x2c2118, { r: 0.95 }), 1.2, 0.42, -1.17);
    } else {
      box(0.07, 0.82, 0.7, M(tier === 1 ? 0x1e2127 : 0x15171c, { r: 0.6, m: 0.3 }), -deskW / 2 + 0.15, 0.41, -1.55);
      box(0.07, 0.82, 0.7, M(tier === 1 ? 0x1e2127 : 0x15171c, { r: 0.6, m: 0.3 }), deskW / 2 - 0.15, 0.41, -1.55);
      box(0.5, 0.5, 0.6, M(0x191c22, { r: 0.6, m: 0.2 }), deskW / 2 - 0.34, 0.55, -1.55);
      box(deskW - 0.3, 0.02, 0.05, M(0x111418), 0, 0.81, -1.12);
    }

    /* ---------- monitors ---------- */
    if (tier === 0) {
      box(0.66, 0.5, 0.46, M(0xb8b19c, { r: 0.75 }), -0.45, 1.23, -1.62, 0.22);
      box(0.6, 0.08, 0.4, M(0x7d7868, { r: 0.8 }), -0.45, 0.94, -1.62, 0.22);
      textScreen(function (room) {
        return ['C:\\> scan wifi.nextdoor', 'scanning...', 'port 80 OPEN', '', 'bank $' + Math.round(self.state.money), (room.lines[1] || '')];
      }, '#4dff9a', '#0a1f14', 'CMD v0.9.1', 0.5, 0.36, -0.45, 1.24, -1.383, 0.22, { opacity: 0.95 });
      box(0.46, 0.03, 0.16, M(0xb8b19c, { r: 0.8 }), -0.4, 0.92, -1.3, 0.05);
      box(0.08, 0.025, 0.12, M(0xb8b19c, { r: 0.8 }), 0.18, 0.92, -1.28);
      add(new THREE.PointLight(0x39ff88, 0.9, 4.2, 2)).position.set(-0.25, 1.3, -0.95);
    }
    if (tier >= 1) {
      /* main flat screen */
      box(1.16, 0.68, 0.045, M(0x0c0d10, { r: 0.5 }), -0.35, 1.28, -1.66);
      box(0.9, 0.03, 0.16, M(0x15171c, { r: 0.5 }), -0.35, 0.915, -1.62);
      textScreen(function (room) {
        return [
          '$ status --live',
          'bank: $' + Math.round(self.state.money).toLocaleString('en-US'),
          'heat: ' + Math.round(self.state.heat) + '%   pc lvl ' + (1 + (self.state.pcLevels || 0)),
          'jobs cleared: ' + self.state.jobsDone,
          '$ ' + (self.state.lastJob ? 'archive ' + self.state.lastJob + ' ok' : 'await next job'),
          '_'
        ];
      }, '#39ff88', '#03110b', 'ghostbox // live terminal', 1.08, 0.6, -0.35, 1.28, -1.634);
      add(new THREE.PointLight(0x3dffa0, 1.35, 5.5, 2)).position.set(-0.35, 1.3, -1.0);
      add(new THREE.PointLight(0x4de1ff, tier === 2 ? 0.85 : 0.4, 4.5, 2)).position.set(-0.9, 1.15, -0.95);
    }
    if (tier === 2) {
      /* side monitors */
      box(0.78, 0.5, 0.04, M(0x0c0d10, { r: 0.5 }), -1.22, 1.24, -1.5, 0.5);
      textScreen(function (room) {
        return ['trace ' + Math.round((room.liveTrace || 0)) + '%', 'ports map', 'A1 A2 A3 A4', 'C1 C2 C3 C4', 'packets: ' + (room.livePackets || 3)];
      }, '#4de1ff', '#04121a', '', 0.72, 0.44, -1.19, 1.24, -1.468, 0.5);
      box(0.78, 0.5, 0.04, M(0x0c0d10, { r: 0.5 }), 0.5, 1.24, -1.5, -0.5);
      textScreen(function (room) {
        return ['secure link', 'encryptor: ' + ((self.state.upgrades.encryptor) ? 'ON' : 'off'), 'proxy: ' + ((self.state.upgrades.proxy) ? 'ON' : 'off'), 'ghost: ' + ((self.state.upgrades.ghost) ? 'ON' : 'off'), 'tunnel: ' + ((self.state.upgrades.tunnel) ? 'ready' : '-')];
      }, '#ffb347', '#160f05', '', 0.72, 0.44, 0.47, 1.24, -1.468, -0.5);
      /* ultrawide centre */
      box(1.75, 0.72, 0.05, M(0x090a0d, { r: 0.4 }), -0.35, 1.3, -1.7);
      box(0.5, 0.06, 0.22, M(0x15171c, { r: 0.5 }), -0.35, 0.912, -1.62);
      textScreen(function (room) {
        return [
          '$ connect ' + (self.state.lastJob || 'vault.clinic'),
          '[##########--------] 54%',
          'trace: ' + Math.round(room.liveTrace || 0) + '%   encryptor ' + ((self.state.upgrades.encryptor) ? 'ON' : 'off'),
          'loot: ' + (self.state.jobsDone || 0) + ' jobs   $' + Math.round(self.state.money).toLocaleString('en-US'),
          '', '$ dump --all'
        ];
      }, '#39ff88', '#020d08', 'BECOME A HACKER // live session', 1.66, 0.64, -0.35, 1.3, -1.672);
      box(0.62, 0.03, 0.2, M(0x101216, { r: 0.4 }), -0.35, 0.928, -1.2);
      box(0.56, 0.012, 0.15, M(0x22e6ff, { r: 0.3, e: 0x22e6ff, ei: 1.8 }), -0.35, 0.948, -1.2);
      box(0.09, 0.03, 0.14, M(0x101216, { r: 0.4 }), 0.33, 0.912, -1.18);
      box(0.24, 0.05, 0.1, M(0x1a1d22, { r: 0.5 }), -1.15, 0.925, -1.28);
      add(new THREE.PointLight(0xff69dc, 0.85, 6, 2)).position.set(0.6, 1.2, -0.9);
    }
    if (tier === 1) {
      /* laptop */
      box(0.44, 0.02, 0.3, M(0x2b2f36, { r: 0.5, m: 0.4 }), 0.78, 0.915, -1.42, -0.25);
      var lid = box(0.44, 0.26, 0.015, M(0x2b2f36, { r: 0.5, m: 0.4 }), 0.78, 1.06, -1.56, -0.25);
      lid.rotation.x = -0.22;
      textScreen(function () { return ['$ ls', 'proxy.tok', 'job.plan']; }, '#4de1ff', '#04121a', '', 0.38, 0.2, 0.79, 1.055, -1.545, -0.25);
      box(0.56, 0.03, 0.18, M(0x131519, { r: 0.5 }), -0.4, 0.925, -1.22);
      box(0.5, 0.012, 0.13, M(0x22e6ff, { r: 0.4, e: 0x22e6ff, ei: 1.4 }), -0.4, 0.945, -1.22);
      box(0.09, 0.03, 0.13, M(0x131519, { r: 0.5 }), 0.28, 0.91, -1.2);
      /* desk lamp */
      box(0.22, 0.03, 0.22, M(0x1a1d22), -1.12, 0.9, -1.78);
      box(0.03, 0.5, 0.03, M(0x1a1d22), -1.12, 1.15, -1.78);
      box(0.03, 0.03, 0.34, M(0x1a1d22), -1.12, 1.4, -1.63);
      box(0.16, 0.1, 0.16, M(0xffc98a, { r: 0.4, e: 0xffb46b, ei: 1.6 }), -1.12, 1.36, -1.48);
      add(new THREE.PointLight(0xffb46b, 1.0, 5.5, 2)).position.set(-1.0, 1.3, -1.2);
    }

    /* ---------- pc tower ---------- */
    if (tier === 0) {
      box(0.24, 0.5, 0.48, M(0xb8b19c, { r: 0.8 }), 1.28, 0.25, -1.5, 0.1);
      box(0.02, 0.14, 0.26, M(0x8d8776, { r: 0.7 }), 1.405, 0.38, -1.5, 0.1);
      box(0.02, 0.08, 0.16, M(0x8d8776, { r: 0.7 }), 1.405, 0.2, -1.5, 0.1);
      var led0 = box(0.03, 0.03, 0.03, M(0x39ff88, { e: 0x39ff88, ei: 3 }), 1.4, 0.1, -1.36, 0.1);
      blink(led0, 1.2, 3, 3, 0);
      add(new THREE.PointLight(0x39ff88, 0.25, 2.2, 2)).position.set(1.3, 0.2, -1.2);
    } else {
      var rgb = tier === 2;
      box(0.26, 0.56, 0.5, M(0x14161b, { r: 0.45, m: 0.5 }), 1.25, 0.28, -1.48, 0.1);
      box(0.02, 0.46, 0.4, M(0x0a0c10, { r: 0.1, m: 0.8 }), 1.38, 0.3, -1.46, 0.1);
      if (rgb) {
        blink(box(0.02, 0.34, 0.05, M(0xff3bd0, { e: 0xff3bd0, ei: 2.4 }), 1.395, 0.32, -1.56, 0.1), 1.4, 2.6, 2.1, 0);
        blink(box(0.02, 0.34, 0.05, M(0x22e6ff, { e: 0x22e6ff, ei: 2.4 }), 1.395, 0.32, -1.42, 0.1), 1.4, 2.6, 2.1, 2);
        blink(box(0.02, 0.34, 0.05, M(0x39ff88, { e: 0x39ff88, ei: 2.4 }), 1.395, 0.32, -1.3, 0.1), 1.4, 2.6, 2.1, 4);
      } else {
        blink(box(0.02, 0.34, 0.05, M(0x22e6ff, { e: 0x22e6ff, ei: 1.8 }), 1.395, 0.32, -1.47, 0.1), 1.2, 2.0, 2.4, 1);
      }
      add(new THREE.PointLight(0x22e6ff, 0.7, 3, 2)).position.set(1.5, 0.35, -1.25);
    }

    /* ---------- chair ---------- */
    if (tier === 0) {
      box(0.44, 0.06, 0.44, M(0x3a2f24, { r: 0.95 }), -0.15, 0.5, -0.55);
      [[-0.33, -0.72], [-0.33, -0.38], [0.03, -0.72], [0.03, -0.38]].forEach(function (p) {
        box(0.06, 0.5, 0.06, M(0x2a2118), p[0], 0.25, p[1]);
      });
      box(0.44, 0.5, 0.06, M(0x3a2f24, { r: 0.95 }), -0.15, 0.78, -0.78);
    } else {
      var col = tier === 2 ? 0x1c1f26 : 0x22262e;
      box(0.56, 0.12, 0.56, M(col, { r: 0.7 }), -0.2, 0.6, -0.5);
      box(0.56, 0.14, 0.56, M(tier === 2 ? 0x12303a : 0x2a2f38, { r: 0.9 }), -0.2, 0.69, -0.5);
      var back = box(0.56, 0.86, 0.12, M(col, { r: 0.7 }), -0.2, 1.12, -0.8);
      back.rotation.x = -0.12;
      if (tier === 2) {
        var bc1 = box(0.56, 0.18, 0.12, M(0x22e6ff, { e: 0x22e6ff, ei: 1.2, r: 0.4 }), -0.2, 1.28, -0.77); bc1.rotation.x = -0.12;
        var bc2 = box(0.34, 0.2, 0.1, M(0xff3bd0, { e: 0xff3bd0, ei: 1.0, r: 0.4 }), -0.2, 1.5, -0.72); bc2.rotation.x = -0.12;
        box(0.08, 0.08, 0.5, M(col), -0.5, 0.92, -0.5);
        box(0.08, 0.08, 0.5, M(col), 0.1, 0.92, -0.5);
      }
      cyl(0.06, 0.06, 0.42, M(0x14161a, { m: 0.5 }), -0.2, 0.3, -0.5, 12);
      for (var ci = 0; ci < 5; ci++) {
        var a2 = ci * Math.PI * 2 / 5;
        var fx = -0.2 + Math.cos(a2) * 0.3, fz = -0.5 + Math.sin(a2) * 0.3;
        box(0.06, 0.05, 0.3, M(0x14161a, { m: 0.4 }), fx * 0.5 - 0.1, 0.07, fz * 0.5 - 0.25, a2 + Math.PI / 2);
      }
    }

    /* ---------- tier props ---------- */
    if (tier === 0) {
      card(-2.4, 0.2, 1.6, 0.55, 0.4, 0.5, 0x5a4a38, 0.2);
      card(-2.35, 0.5, 1.55, 0.4, 0.28, 0.36, 0x6b5a44, -0.1);
      card(-1.9, 0.22, 1.9, 0.62, 0.44, 0.56, 0x4e4133, 0.5);
      cyl(0.2, 0.16, 0.42, M(0x2a2e33), 0.95, 0.21, 0.85, 12);
      card(0.2, 0.05, 0.6, 0.4, 0.06, 0.32, 0x9a8f78, 0.6);
      card(0.75, 0.04, 0.1, 0.3, 0.03, 0.24, 0x857b66, -0.3);
      card(-0.9, 0.04, 1.1, 0.32, 0.03, 0.25, 0x9a8f78, 0.9);
      card(0.1, 0.22, -0.05, 0.5, 0.44, 0.5, 0x463a2c, 0.3);
      cyl(0.02, 0.02, 0.7, M(0x111417), -0.6, 2.65, -1.9, 8);
      box(0.12, 0.08, 0.12, M(0x2a2e33), -0.6, 2.28, -1.9);
    }
    if (tier === 1) {
      card(0.3, 0.012, 0.55, 2.5, 0.02, 1.7, 0x1e2a33, 0.0);
      card(0.3, 0.02, 0.55, 2.1, 0.02, 1.3, 0x24343f, 0.0);
      card(-1.9, 1.75, -2.48, 0.7, 0.95, 0.02, 0xdfe6ee, 0);
      card(-1.9, 1.75, -2.46, 0.56, 0.8, 0.02, 0x2a5fa8, 0);
      card(-0.95, 1.85, -2.48, 0.5, 0.7, 0.02, 0x1a1d24, 0);
      card(-3.44, 1.7, -1.0, 0.06, 0.05, 1.1, 0x1d2127, 0);
      plant(-3.36, 1.73, -1.25, 0.55);
      card(-3.36, 1.83, -0.8, 0.18, 0.2, 0.26, 0x3c4a55, 0);
    }
    if (tier === 2) {
      card(0.2, 0.012, 0.5, 3.0, 0.02, 2.0, 0x151b24, 0);
      card(0.2, 0.02, 0.5, 2.6, 0.02, 1.6, 0x1d2836, 0);
      /* neon strips */
      box(2.2, 0.06, 0.05, M(0xff2fd0, { e: 0xff2fd0, ei: 2.6 }), -0.2, 2.55, -2.47);
      box(0.06, 1.4, 0.05, M(0x22e6ff, { e: 0x22e6ff, ei: 2.6 }), 2.4, 1.8, -2.47);
      box(1.4, 0.06, 0.05, M(0x22e6ff, { e: 0x22e6ff, ei: 2.2 }), -2.4, 0.42, -2.47);
      add(new THREE.PointLight(0xff2fd0, 1.1, 7, 2)).position.set(-0.2, 2.4, -2.0);
      add(new THREE.PointLight(0x22e6ff, 0.9, 7, 2)).position.set(2.2, 1.6, -2.0);
      card(-2.6, 1.85, -2.48, 0.72, 1.0, 0.02, 0x0f1218, 0);
      card(-2.6, 1.85, -2.46, 0.6, 0.86, 0.02, 0x7a3cf0, 0);
      card(-1.75, 1.72, -2.48, 0.5, 0.68, 0.02, 0x0f1218, 0);
      card(-1.75, 1.72, -2.46, 0.4, 0.56, 0.02, 0xff8a3c, 0);
      card(-3.44, 1.75, -0.9, 0.06, 0.05, 1.3, 0x171a20, 0);
      card(-3.38, 1.95, -1.25, 0.14, 0.34, 0.14, 0x8b5cf6, 0);
      card(-3.38, 1.9, -0.85, 0.18, 0.24, 0.14, 0x22e6ff, 0);
      card(-3.38, 1.92, -0.45, 0.14, 0.28, 0.14, 0xff3bd0, 0);
      plant(2.95, 0, 0.4, 1.9);
      /* server rack with blinking leds */
      box(0.8, 1.9, 0.55, M(0x101318, { r: 0.5, m: 0.4 }), 2.85, 0.95, -2.1);
      for (var r2 = 0; r2 < 6; r2++) {
        box(0.7, 0.02, 0.05, M(0x1c212a), 2.85, 0.35 + r2 * 0.27, -1.82);
        blink(box(0.04, 0.04, 0.02, M(r2 % 2 ? 0x39ff88 : 0x22e6ff, { e: r2 % 2 ? 0x39ff88 : 0x22e6ff, ei: 2.5 }), 2.62, 0.35 + r2 * 0.27, -1.8), 0.5, 3, 3 + (r2 % 3), r2 * 1.7);
        blink(box(0.04, 0.04, 0.02, M(0xffb347, { e: 0xffb347, ei: 1.8 }), 2.75, 0.35 + r2 * 0.27, -1.8), 0.4, 2.2, 1.7 + (r2 % 2), r2);
      }
      add(new THREE.PointLight(0x39ff88, 0.7, 4, 2)).position.set(2.5, 1.0, -1.5);
      plant(1.25, 0.9, -1.75, 0.55);
      box(0.06, 0.12, 0.06, M(0x22e6ff, { e: 0x22e6ff, ei: 0.9, r: 0.3 }), 0.95, 0.96, -1.32);
      box(2.6, 0.03, 0.04, M(0x22e6ff, { e: 0x22e6ff, ei: 2.2 }), 0, 0.8, -1.15);
      add(new THREE.PointLight(0x22e6ff, 0.8, 4, 2)).position.set(0, 0.6, -0.95);
    }

    /* ---------- upgrade props (on top of any tier) ---------- */
    this.addUpgradeProps(tier, u, { box: box, cyl: cyl, M: M, card: card, blink: blink, light: light, add: add });

    /* ---------- base lights ---------- */
    var amb = new THREE.AmbientLight(tier === 0 ? 0x3f4a5c : 0x4d5a70, tier === 0 ? 0.3 : 0.48);
    add(amb);
    var key = new THREE.DirectionalLight(tier === 0 ? 0x8fa3bf : 0xa8c4e8, tier === 0 ? 0.28 : 0.46);
    key.position.set(4, 6, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5; key.shadow.camera.right = 5;
    key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
    key.shadow.camera.far = 22;
    key.shadow.bias = -0.0015;
    add(key);

    /* ---------- dust ---------- */
    this.addDust();

    this.applyStateToScreens();
  };

  Room3D.prototype.addDust = function () {
    var count = 130;
    var pos = new Float32Array(count * 3);
    var seed = [];
    for (var i = 0; i < count; i++) {
      pos[i * 3] = -3.3 + Math.random() * 6.6;
      pos[i * 3 + 1] = 0.2 + Math.random() * 2.7;
      pos[i * 3 + 2] = -2.3 + Math.random() * 4.4;
      seed.push({ p: Math.random() * 6.28, s: 0.2 + Math.random() * 0.5 });
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({ color: 0xaad8ff, size: 0.022, transparent: true, opacity: 0.45, depthWrite: false, sizeAttenuation: true });
    var pts = new THREE.Points(geo, mat);
    pts.userData.seed = seed;
    this.root.add(pts);
    this.dust = pts;
  };

  Room3D.prototype.addUpgradeProps = function (tier, u, h) {
    var box = h.box, cyl = h.cyl, M = h.M, blink = h.blink, light = h.light;
    /* SSD: little external drives next to the tower */
    if (u.ssd >= 1) {
      var d1 = box(0.16, 0.03, 0.22, M(0x1a1d24, { r: 0.4, m: 0.5 }), 1.02, 0.915, -1.36, 0.2);
      blink(box(0.03, 0.012, 0.03, M(0x4de1ff, { e: 0x4de1ff, ei: 2.4 }), 1.0, 0.935, -1.3, 0.2), 1, 3, 4, 0.5);
      void d1;
    }
    if (u.ssd >= 2) {
      box(0.16, 0.03, 0.22, M(0x1a1d24, { r: 0.4, m: 0.5 }), 0.98, 0.95, -1.34, 0.2);
      blink(box(0.03, 0.012, 0.03, M(0x39ff88, { e: 0x39ff88, ei: 2.4 }), 0.94, 0.97, -1.28, 0.2), 1, 3, 3.2, 2);
    }
    /* CPU: glowing fan ring on the tower */
    if (u.cpu >= 1) {
      var fanCol = u.cpu >= 3 ? 0xff2fd0 : u.cpu >= 2 ? 0x4de1ff : 0x39ff88;
      var fan = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20), M(fanCol, { e: fanCol, ei: 2.2, r: 0.4 }));
      fan.position.set(tier === 0 ? 1.41 : 1.4, tier === 0 ? 0.32 : 0.38, -1.36);
      fan.rotation.y = Math.PI / 2;
      this.root.add(fan);
      this.rotators.push({ mesh: fan, speed: 2.4 + u.cpu * 0.8 });
      blink(fan, 1.4, 2.6, 2.2, u.cpu);
    }
    /* RAM: glowing sticks standing on the desk corner */
    if (u.ram >= 1) {
      for (var r = 0; r < u.ram; r++) {
        var rc = [0x39ff88, 0x4de1ff, 0xff2fd0][r % 3];
        var stick = box(0.035, 0.2, 0.07, M(0x12141a, { r: 0.4 }), -1.26 + r * 0.075, 1.0, -1.9);
        blink(box(0.012, 0.17, 0.05, M(rc, { e: rc, ei: 2.2, t: true, o: 0.95 }), -1.243 + r * 0.075, 1.0, -1.9), 1.2, 2.6, 2.6 + r * 0.7, r * 2);
        void stick;
      }
    }
    /* GPU: card bars inside the glass tower */
    if (u.gpu >= 1) {
      var gc = [0xffb347, 0xff2fd0, 0xff3b5c][u.gpu - 1] || 0xffb347;
      blink(box(0.03, 0.05, 0.3, M(gc, { e: gc, ei: 2.4 }), tier === 0 ? 1.395 : 1.398, 0.2, -1.44, 0.1), 1.2, 2.6, 2.8, 1.2);
      if (u.gpu >= 2) {
        blink(box(0.03, 0.05, 0.3, M(0xffb347, { e: 0xffb347, ei: 2.4 }), tier === 0 ? 1.395 : 1.398, 0.13, -1.44, 0.1), 1.2, 2.6, 2.8, 3.1);
      }
    }
    /* Internet Speed: router with antennas and blinking lights */
    if (u.speed >= 1) {
      var rx = 0.66, ry = 0.945, rz = -1.86;
      box(0.34, 0.055, 0.22, M(0x15181e, { r: 0.5, m: 0.3 }), rx, ry, rz);
      for (var a = 0; a < Math.min(4, 1 + Math.floor(u.speed / 2) + (u.speed >= 3 ? 1 : 0)); a++) {
        var ant = box(0.025, 0.24 + (u.speed >= 4 ? 0.08 : 0), 0.03, M(0x1e222a, { r: 0.5 }), rx - 0.12 + a * 0.08, ry + 0.14, rz - 0.09);
        ant.rotation.x = -0.15;
      }
      for (var li = 0; li < Math.min(5, u.speed); li++) {
        var lc = li === 0 ? 0x39ff88 : li === 1 ? 0x4de1ff : li === 2 ? 0xffb347 : li === 3 ? 0xff2fd0 : 0xffffff;
        blink(box(0.03, 0.012, 0.02, M(lc, { e: lc, ei: 2.6 }), rx - 0.11 + li * 0.055, ry + 0.034, rz + 0.112), 0.5, 3.2, 3 + li * 0.9, li * 1.3);
      }
    }
    /* Proxy: small relay box with an amber beacon on the desk left */
    if (u.proxy >= 1) {
      box(0.2, 0.14, 0.18, M(0x191d24, { r: 0.5, m: 0.3 }), -1.28, 0.97, -1.28);
      blink(box(0.04, 0.04, 0.04, M(0xffb347, { e: 0xffb347, ei: 3 }), -1.28, 1.06, -1.19), 0.6, 3, 2.2, 0.4);
      cyl(0.008, 0.008, 0.2, M(0x2a2f38), -1.36, 1.13, -1.28, 6);
    }
    /* VPN: glowing secure sign on the back wall */
    if (u.vpn >= 1) {
      var sy = tier === 2 ? 2.2 : 2.35;
      blink(box(0.62, 0.16, 0.03, M(0x4de1ff, { e: 0x4de1ff, ei: 1.6 }), tier === 2 ? 0.9 : 0.75, sy, -2.47), 1.1, 2.2, 0.9, 0.7);
      box(0.52, 0.1, 0.035, M(0x071018, { r: 0.5 }), tier === 2 ? 0.9 : 0.75, sy, -2.455);
      light(0x4de1ff, 0.55, 4, tier === 2 ? 0.9 : 0.75, sy - 0.2, -2.1);
    }
    /* Tunnel: cable with cyan dashes under the desk */
    if (u.tunnel >= 1) {
      var tc = 0x4de1ff;
      for (var ti = 0; ti < 5; ti++) {
        blink(box(0.3, 0.025, 0.03, M(tc, { e: tc, ei: 1.8 }), -1.05 + ti * 0.5, 0.2, -2.05), 0.4, 2.4, 2.5, ti * 1.1);
      }
      box(2.6, 0.02, 0.05, M(0x14171d, { r: 0.6 }), 0, 0.19, -2.05);
    }
    /* Encryptor: green lock box on the desk */
    if (u.encryptor >= 1) {
      box(0.12, 0.11, 0.1, M(0x173526, { r: 0.5, m: 0.2 }), -0.86, 0.955, -1.22);
      var lock = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 12, Math.PI), M(0x39ff88, { e: 0x39ff88, ei: 2.2, r: 0.4 }));
      lock.position.set(-0.86, 1.01, -1.22);
      this.root.add(lock);
      blink(lock, 1.2, 2.6, 1.4, 0.2);
    }
    /* Ghost: slowly turning holo ring above the desk corner */
    if (u.ghost >= 1) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 8, 28), M(0x9be8ff, { e: 0x4de1ff, ei: 1.8, r: 0.3, t: true, o: 0.75 }));
      ring.position.set(0.72, tier === 0 ? 1.62 : 1.75, -1.62);
      ring.rotation.x = Math.PI / 2.3;
      this.root.add(ring);
      this.rotators.push({ mesh: ring, speed: 0.8, axis: 'y' });
      light(0x4de1ff, 0.4, 2.6, 0.72, 1.62, -1.5);
    }
    /* ICE Breaker: ice crystal on the shelf / desk */
    if (u.icebreaker >= 1) {
      var ice = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), M(0x9be8ff, { e: 0x4de1ff, ei: 1.9, r: 0.2, m: 0.2 }));
      ice.position.set(1.02, 1.06, -1.86);
      this.root.add(ice);
      this.rotators.push({ mesh: ice, speed: 1.2 });
    }
    /* Scrambler: antenna with a magenta tip */
    if (u.scrambler >= 1) {
      cyl(0.02, 0.028, 0.36, M(0x1c2027, { r: 0.5 }), 0.33, 1.08, -1.9, 8);
      blink(box(0.05, 0.05, 0.05, M(0xff2fd0, { e: 0xff2fd0, ei: 3 }), 0.33, 1.28, -1.9), 0.4, 3, 3.4, 1.5);
      light(0xff2fd0, 0.45, 2.6, 0.33, 1.25, -1.75);
    }
    /* Auto-Inject: gold chip with a pulsing ring */
    if (u.autoinject >= 1) {
      box(0.14, 0.025, 0.14, M(0xffd166, { r: 0.3, m: 0.7, e: 0xffb347, ei: 0.6 }), -1.08, 0.915, -1.56);
      var ar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 22), M(0xffb347, { e: 0xffb347, ei: 2.2, r: 0.4 }));
      ar.position.set(-1.08, 0.93, -1.56); ar.rotation.x = Math.PI / 2;
      this.root.add(ar);
      this.rotators.push({ mesh: ar, speed: 2.0, axis: 'z' });
      blink(ar, 1.0, 2.6, 2.6, 0.6);
    }
  };

  Room3D.prototype.applyStateToScreens = function () {
    this.screens.forEach(function (s) { s.redraw(); });
  };

  Room3D.prototype.updateScreens = function () {
    this.applyStateToScreens();
  };

  Room3D.prototype.setLive = function (info) {
    if (!info) { return; }
    if (typeof info.trace === 'number') { this.liveTrace = info.trace; }
    if (typeof info.packets === 'number') { this.livePackets = info.packets; }
  };

  Room3D.prototype.flash = function (label) {
    this.flashT = 1;
    this.flashLabel = label || 'INSTALLED';
  };

  /* ---------- animation loop ---------- */

  Room3D.prototype.tick = function (now) {
    this.raf = 0;
    if (!this.visible || document.hidden) { return; }
    this.raf = root.requestAnimationFrame(this._tick);
    var dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0.016;
    this.lastNow = now;
    this.time += dt;
    var t = this.time;

    /* camera drift */
    var lx = this.look.x + Math.sin(t * 0.11) * 0.05;
    var ly = this.look.y + Math.sin(t * 0.17) * 0.025;
    var lz = this.look.z;
    var px = this.basePos.x + Math.sin(t * 0.13) * 0.16;
    var py = this.basePos.y + Math.sin(t * 0.19 + 1.2) * 0.06;
    var pz = this.basePos.z + Math.cos(t * 0.1) * 0.1;
    this.camera.position.set(lx + (px - this.look.x) * this.fit, ly + (py - this.look.y) * this.fit, lz + (pz - lz) * this.fit);
    this.camera.lookAt(lx, ly, lz);

    /* screen flicker */
    for (var i = 0; i < this.screens.length; i++) {
      var s = this.screens[i];
      var wave = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      var dip = Math.sin(t * 37 + s.phase * 3) > 0.985 ? 0.55 : 1;
      s.mat.opacity = s.base * (0.86 + 0.14 * wave) * dip;
    }

    /* blinking leds */
    for (var b = 0; b < this.blinkers.length; b++) {
      var bl = this.blinkers[b];
      var k = 0.5 + 0.5 * Math.sin(t * bl.speed + bl.phase);
      var mat = bl.mesh.material;
      if (mat && mat.emissiveIntensity !== undefined) { mat.emissiveIntensity = bl.min + (bl.max - bl.min) * k; }
    }

    /* rotating props */
    for (var r = 0; r < this.rotators.length; r++) {
      var ro = this.rotators[r];
      if (ro.axis === 'y') { ro.mesh.rotation.y += ro.speed * dt; }
      else if (ro.axis === 'z') { ro.mesh.rotation.z += ro.speed * dt; }
      else { ro.mesh.rotation.z += ro.speed * dt; }
    }

    /* dust drift */
    if (this.dust) {
      var arr = this.dust.geometry.attributes.position.array;
      var seeds = this.dust.userData.seed;
      for (var d = 0; d < seeds.length; d++) {
        arr[d * 3 + 1] += seeds[d].s * dt * 0.09;
        arr[d * 3] += Math.sin(t * 0.3 + seeds[d].p) * dt * 0.03;
        if (arr[d * 3 + 1] > 3.0) { arr[d * 3 + 1] = 0.15; }
      }
      this.dust.geometry.attributes.position.needsUpdate = true;
    }

    /* buy flash: white light pulse */
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt * 0.9);
      var f = this.flashT;
      this.flashLight.intensity = Math.sin(f * Math.PI) * 2.2 * f + f * 0.8;
      this.flashLight.position.set(Math.sin(t * 2) * 1.2, 1.8, 0.4);
    } else if (this.flashLight.intensity !== 0) {
      this.flashLight.intensity = 0;
    }

    /* refresh live text on screens twice a second */
    this.screenClock += dt;
    if (this.screenClock > 0.8) {
      this.screenClock = 0;
      this.applyStateToScreens();
    }

    this.renderer.render(this.scene, this.camera);
  };

  root.Room3D = Room3D;
})(typeof window !== 'undefined' ? window : globalThis);

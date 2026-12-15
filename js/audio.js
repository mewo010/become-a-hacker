/* Become a Hacker - WebAudio sound effects (no audio files needed) */
(function (root) {
  'use strict';

  var Sfx = {
    ctx: null,
    master: null,
    muted: false,
    traceOsc: null,
    traceGain: null,
    traceLfo: null,

    init: function () {
      if (this.ctx) { return; }
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) { return; }
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },

    unlock: function () {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') { this.ctx.resume().catch(function () {}); }
    },

    setMuted: function (m) {
      this.muted = !!m;
      if (this.master) { this.master.gain.value = this.muted ? 0 : 0.5; }
    },

    /* One short tone with a simple envelope. */
    tone: function (freq, dur, type, vol, when, slideTo) {
      if (!this.ctx || this.muted) { return; }
      try {
        var t0 = this.ctx.currentTime + (when || 0);
        var osc = this.ctx.createOscillator();
        var g = this.ctx.createGain();
        osc.type = type || 'square';
        osc.frequency.setValueAtTime(freq, t0);
        if (slideTo) { osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol || 0.12), t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g); g.connect(this.master);
        osc.start(t0); osc.stop(t0 + dur + 0.03);
      } catch (e) { /* sound is optional */ }
    },

    noise: function (dur, vol, when) {
      if (!this.ctx || this.muted) { return; }
      try {
        var t0 = this.ctx.currentTime + (when || 0);
        var len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
        var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) { data[i] = (Math.random() * 2 - 1) * (1 - i / len); }
        var src = this.ctx.createBufferSource(); src.buffer = buf;
        var g = this.ctx.createGain(); g.gain.value = vol || 0.1;
        src.connect(g); g.connect(this.master);
        src.start(t0);
      } catch (e) { /* ignore */ }
    },

    key: function () { this.tone(1700 + Math.random() * 500, 0.025, 'square', 0.035); },
    click: function () { this.tone(760, 0.05, 'square', 0.07); this.tone(1200, 0.04, 'square', 0.04, 0.03); },
    ok: function () { this.tone(660, 0.08, 'triangle', 0.12); this.tone(990, 0.12, 'triangle', 0.1, 0.07); },
    err: function () { this.tone(150, 0.16, 'sawtooth', 0.12, 0, 90); },
    blip: function () { this.tone(880, 0.04, 'sine', 0.08); },

    modem: function () {
      var self = this;
      if (!this.ctx || this.muted) { return; }
      [520, 980, 1400, 700, 1750].forEach(function (f, i) {
        self.tone(f, 0.07, i % 2 ? 'sawtooth' : 'square', 0.05, 0.05 + i * 0.085, f * 0.6);
      });
      this.tone(2100, 0.05, 'sine', 0.06, 0.52);
      this.tone(900, 0.05, 'sine', 0.06, 0.6);
    },

    success: function () {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) {
        Sfx.tone(f, 0.22, 'triangle', 0.13, i * 0.09);
      });
    },

    cash: function () {
      this.tone(1319, 0.07, 'square', 0.07, 0);
      this.tone(1760, 0.16, 'square', 0.07, 0.06);
      this.tone(2637, 0.28, 'triangle', 0.09, 0.12);
    },

    alarm: function () {
      for (var i = 0; i < 3; i++) {
        this.tone(220, 0.16, 'sawtooth', 0.13, i * 0.2);
        this.tone(180, 0.16, 'sawtooth', 0.13, i * 0.2 + 0.09);
      }
      this.noise(0.35, 0.08, 0);
    },

    fail: function () {
      this.tone(330, 0.5, 'sawtooth', 0.12, 0, 70);
      this.noise(0.4, 0.08, 0);
    },

    /* Rising trace tone. level 0..1 */
    startTrace: function () {
      if (!this.ctx || this.traceOsc) { return; }
      try {
        var osc = this.ctx.createOscillator();
        var g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 140;
        g.gain.value = 0.0001;
        osc.connect(g); g.connect(this.master);
        osc.start();
        this.traceOsc = osc; this.traceGain = g;
      } catch (e) { this.traceOsc = null; }
    },
    setTrace: function (level) {
      if (!this.traceOsc) { return; }
      level = Math.max(0, Math.min(1, level));
      var t = this.ctx.currentTime;
      try {
        this.traceOsc.frequency.setTargetAtTime(140 + level * level * 760, t, 0.08);
        this.traceGain.gain.setTargetAtTime(0.004 + level * level * 0.045, t, 0.12);
      } catch (e) { /* ignore */ }
    },
    stopTrace: function () {
      if (this.traceOsc) {
        try { this.traceOsc.stop(); } catch (e) { /* ignore */ }
        try { this.traceOsc.disconnect(); this.traceGain.disconnect(); } catch (e) { /* ignore */ }
      }
      this.traceOsc = null; this.traceGain = null;
    }
  };

  root.Sfx = Sfx;
})(typeof window !== 'undefined' ? window : globalThis);

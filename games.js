/* ============================================================
   解压小游戏（#/games）
   ------------------------------------------------------------
   · 🍉 切水果：高帧率 Canvas 矢量水果、刀光残影、按切角劈半、果汁飞溅与木板残留、连切 COMBO、解压/经典双模式
   · 🪵 解压小木鱼：敲一下「烦恼 -1 / 功德 +1 / 甜度 +1」，支持自动轻敲
   · 🫧 无限泡泡纸：36 颗立体泡泡，点按或手指滑动连捏
   · 🌬️ 4-4-6 慢呼吸：柔和光球呼吸引导
   ============================================================ */
(function (global) {
  'use strict';

  var STATS_KEY = 'catfish-games-stats-v1';
  var activeGame = 'fruit';

  var stats = loadStats();
  var bubbleCols = 6;
  var bubbleState = newBubbleSheet();
  var bubbleDragging = false;
  var muyuMode = 'worry';
  var muyuAutoTimer = 0;
  var breathTimer = 0;
  var breathRunning = false;
  var breathPhaseIdx = 0;
  var breathCycles = 0;
  var audioCtx = null;
  var fruitResizeObs = null;

  /* 切水果游戏状态 */
  var fruitMode = 'zen'; /* 'zen' 解压60秒无炸弹 | 'classic' 经典3命含炸弹 */
  var fg = {
    running: false,
    over: false,
    rafId: 0,
    lastAt: 0,
    w: 360,
    h: 390,
    score: 0,
    lives: 3,
    timeLeft: 60,
    spawnCd: 0.4,
    fruits: [],
    halves: [],
    drops: [],
    splats: [],
    flashes: [],
    popups: [],
    trail: [],
    slicing: false,
    pointerId: -1,
    lastPt: null,
    lastWhooshAt: 0,
    comboCount: 0,
    comboTimer: 0,
    comboX: 0,
    comboY: 0,
    shake: 0,
    bombFlash: 0,
    endReason: ''
  };

  var FRUIT_KINDS = [
    { id: 'watermelon', name: '西瓜', r: 30, rind: '#2f8f4e', rind2: '#1f6a37', inner: '#e8f7d9', flesh: '#ff4f6d', juice: '#ff4f6d', seeds: '#2b1d20', pts: 1 },
    { id: 'orange',     name: '甜橙', r: 25, rind: '#ff8a1f', rind2: '#e26b0a', inner: '#fff3d6', flesh: '#ffa62b', juice: '#ff961e', seeds: '#fff0c2', pts: 1 },
    { id: 'kiwi',       name: '猕猴桃', r: 24, rind: '#8c6443', rind2: '#6d4c30', inner: '#d6f598', flesh: '#78cf42', juice: '#78cf42', seeds: '#27301a', pts: 1 },
    { id: 'peach',      name: '水蜜桃', r: 26, rind: '#ff9bb4', rind2: '#f06d91', inner: '#ffe8d6', flesh: '#ffc0a8', juice: '#ff94b0', seeds: '#c45b4d', pts: 2 },
    { id: 'lemon',      name: '柠檬', r: 24, rind: '#f5d428', rind2: '#dbb30f', inner: '#fffbe0', flesh: '#ffe95c', juice: '#f7d626', seeds: '#fff9d1', pts: 1 },
    { id: 'strawberry', name: '草莓', r: 23, rind: '#e63956', rind2: '#b8213d', inner: '#ffd4dc', flesh: '#ff5270', juice: '#ff3b5c', seeds: '#ffe17d', pts: 2 },
    { id: 'golden',     name: '黄金果', r: 26, rind: '#ffcf48', rind2: '#e69b12', inner: '#fff8d4', flesh: '#ffe570', juice: '#ffd23f', seeds: '#ffffff', pts: 5, golden: true }
  ];

  var MUYU_MODES = {
    worry: { label: '烦恼 -1', texts: ['烦恼 -1', '焦虑 -1', '疲惫 -1', '不开心 -1', '轻松 +1'] },
    merit: { label: '功德 +1', texts: ['功德 +1', '好运 +1', '暴富 +1', '顺遂 +1', '平安 +1'] },
    sweet: { label: '甜度 +1', texts: ['贴贴 +1', '想你 +1', '开心 +1', '小鱼开心 +1', '小猫贴贴 +1'] }
  };

  var BREATH_STEPS = [
    { name: '慢慢吸气', sec: 4, cls: 'is-inhale', tip: '用鼻子缓缓吸气，感受胸口展开' },
    { name: '轻轻屏息', sec: 4, cls: 'is-hold',   tip: '放松肩膀，静静停留 4 秒' },
    { name: '缓缓呼气', sec: 6, cls: 'is-exhale', tip: '把今天的疲惫慢慢吐出去' }
  ];

  function $(id) { return document.getElementById(id); }

  function loadStats() {
    try {
      var raw = global.localStorage.getItem(STATS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return {
        bubbles: Number(parsed.bubbles) || 0,
        muyu: Number(parsed.muyu) || 0,
        fruitBest: Number(parsed.fruitBest) || Number(parsed.pondBest) || 0,
        breaths: Number(parsed.breaths) || 0
      };
    } catch (e) {
      return { bubbles: 0, muyu: 0, fruitBest: 0, breaths: 0 };
    }
  }
  function saveStats() {
    try { global.localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) { /* 忽略 */ }
  }

  function haptic(ms) {
    if (global.SpaceApp && global.SpaceApp.haptic) {
      global.SpaceApp.haptic(ms);
    } else {
      try { if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(ms || 10); } catch (e) { /* 忽略 */ }
    }
  }

  function getAudio() {
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) { return null; }
  }

  /* ---------------- 合成音效（零外部音频依赖） ---------------- */
  function playPopSound(pitchBoost) {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var base = 360 + Math.random() * 140 + (pitchBoost || 0);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch (e) { /* 忽略 */ }
  }

  function playSliceSound(golden) {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      /* 果汁切裂清脆音 */
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = golden ? 'triangle' : 'sine';
      var f0 = golden ? 780 : (480 + Math.random() * 180);
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * 2.25, now + 0.075);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);

      /* 轻微水花噪声 */
      var bufLen = Math.floor(ctx.sampleRate * 0.06);
      var buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, now);
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
    } catch (e) { /* 忽略 */ }
  }

  function playWhooshSound() {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var bufLen = Math.floor(ctx.sampleRate * 0.09);
      var buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufLen) * Math.PI);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(900, now);
      flt.frequency.exponentialRampToValueAtTime(2600, now + 0.08);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(flt);
      flt.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    } catch (e) { /* 忽略 */ }
  }

  function playComboSound(count) {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var notes = [523.25, 659.25, 783.99, 1046.5];
      var n = Math.min(notes.length, Math.max(2, count - 1));
      for (var i = 0; i < n; i++) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i], now + i * 0.045);
        g.gain.setValueAtTime(0.001, now + i * 0.045);
        g.gain.linearRampToValueAtTime(0.14, now + i * 0.045 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.18);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 0.19);
      }
    } catch (e) { /* 忽略 */ }
  }

  function playBombSound() {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.36);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch (e) { /* 忽略 */ }
  }

  function playWoodSound() {
    var ctx = getAudio();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (e) { /* 忽略 */ }
  }

  function bubbleGridSpec() {
    var vw = global.innerWidth || 390;
    var vh = global.innerHeight || 740;
    if (vw >= 900) return { cols: 10, rows: 6 };
    if (vw >= 640) return { cols: 8, rows: 6 };
    return vh >= 720 ? { cols: 6, rows: 8 } : { cols: 6, rows: 7 };
  }

  function newBubbleSheet() {
    var spec = bubbleGridSpec();
    bubbleCols = spec.cols;
    var total = spec.cols * spec.rows;
    var arr = [];
    for (var i = 0; i < total; i++) arr.push(false);
    return arr;
  }

  function fruitScale() {
    return Math.max(0.95, Math.min(1.48, Math.min(fg.w, fg.h) / 420));
  }

  function drawFruitBackdrop(ctx) {
    var bgGrad = ctx.createLinearGradient(0, 0, 0, fg.h);
    bgGrad.addColorStop(0, '#443347');
    bgGrad.addColorStop(0.55, '#59425c');
    bgGrad.addColorStop(1, '#3c2a3f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, fg.w, fg.h);
    ctx.strokeStyle = 'rgba(255,255,255,.04)';
    ctx.lineWidth = 1;
    for (var yLine = 32; yLine < fg.h; yLine += 46) {
      ctx.beginPath();
      ctx.moveTo(0, yLine);
      ctx.lineTo(fg.w, yLine);
      ctx.stroke();
    }
  }

  function fullscreenSupported() {
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  }

  function isPageFullscreen() {
    var el = document.fullscreenElement || document.webkitFullscreenElement;
    return !!el && el === $('gamesPage');
  }

  function syncFullscreenBtn() {
    var btn = $('gamesFsBtn');
    if (!btn) return;
    if (!fullscreenSupported()) {
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    var active = isPageFullscreen();
    btn.classList.toggle('is-fs', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute('aria-label', active ? '退出浏览器全屏' : '进入浏览器全屏');
    btn.title = active ? '退出浏览器全屏' : '进入浏览器全屏';
  }

  function toggleBrowserFullscreen() {
    var page = $('gamesPage');
    if (!page || !fullscreenSupported()) return;
    try {
      if (isPageFullscreen()) {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        if (page.requestFullscreen) page.requestFullscreen();
        else if (page.webkitRequestFullscreen) page.webkitRequestFullscreen();
      }
    } catch (e) { /* 忽略浏览器全屏限制 */ }
  }

  function exitFullscreenIfActive() {
    if (!isPageFullscreen()) return;
    try {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) { /* 忽略 */ }
  }

  function stopBackgroundTimers() {
    if (muyuAutoTimer) { clearInterval(muyuAutoTimer); muyuAutoTimer = 0; }
    stopFruitGame(true);
    stopBreath(true);
    if (fruitResizeObs) { fruitResizeObs.disconnect(); fruitResizeObs = null; }
  }

  /* ============================================================
     1. 🍉 切水果（全屏 Canvas 刀光 + 按切角劈半 + 果汁飞溅 + 连切 COMBO）
     ============================================================ */
  function renderFruitGame() {
    var livesHtml = '';
    if (fruitMode === 'classic') {
      for (var i = 0; i < 3; i++) {
        livesHtml += '<i class="fg-life' + (i < fg.lives ? ' is-on' : '') + '">❤</i>';
      }
    } else {
      livesHtml = '<b id="fgTime">' + Math.ceil(fg.timeLeft) + 's</b>';
    }
    return '<div class="game-card fruit-card">' +
      '<div class="fruit-stage" id="fruitStage">' +
      '  <div class="fruit-top-hud">' +
      '    <span class="fruit-hud-pill">得分 <b id="fgScore">' + fg.score + '</b><span class="fruit-hud-best" id="fgBestPill">最高 ' + stats.fruitBest + '</span></span>' +
      '    <span class="fruit-hud-pill" id="fgStatus">' + (fruitMode === 'classic' ? livesHtml : ('剩余 ' + livesHtml)) + '</span>' +
      '  </div>' +
      '  <canvas id="fruitCanvas"></canvas>' +
      (fg.running ? '' : '<div class="fruit-overlay" id="fruitOverlay">' +
        '<strong>' + (fg.over ? (fg.endReason || '本局结束') : '🍉 准备挥刀切水果') + '</strong>' +
        '<p>' + (fg.over ? ('本局得分 ' + fg.score + ' 分 · 最高 ' + stats.fruitBest + ' 分') : (fruitMode === 'zen' ? '60 秒畅快切果，无炸弹零压力，连切 3 颗触发炫彩 COMBO！' : '避开带火花的黑炸弹，漏掉 3 颗水果结束挑战！')) + '</p>' +
        '<div class="fruit-mode-row">' +
        '  <button type="button" class="' + (fruitMode === 'zen' ? 'is-on' : '') + '" data-fruit-mode="zen">🍓 解压畅切 (60s无炸弹)</button>' +
        '  <button type="button" class="' + (fruitMode === 'classic' ? 'is-on' : '') + '" data-fruit-mode="classic">⚔️ 经典挑战 (含炸弹)</button>' +
        '</div>' +
        '<button class="bubu-primary" type="button" data-fruit-start>' + (fg.over ? '再来一局' : '开始切水果') + '</button>' +
        '</div>') +
      '</div></div>';
  }

  function stopFruitGame(silent) {
    fg.running = false;
    fg.slicing = false;
    if (fg.rafId) { global.cancelAnimationFrame(fg.rafId); fg.rafId = 0; }
    if (!silent && activeGame === 'fruit') render();
  }

  function resizeFruitCanvas() {
    var stage = $('fruitStage');
    var canvas = $('fruitCanvas');
    if (!stage || !canvas) return null;
    var rect = stage.getBoundingClientRect();
    var w = Math.max(280, Math.round(rect.width || global.innerWidth || 360));
    var h = Math.max(300, Math.round(rect.height || (global.innerHeight - 116) || 480));
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    fg.w = w;
    fg.h = h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!fg.running) drawFruitBackdrop(ctx);
    }
    return ctx;
  }

  function spawnFruitWave() {
    var wideBonus = fg.w > 760 ? 1 : 0;
    var baseMin = (fg.score > 45 ? 2 : 1) + wideBonus;
    var count = baseMin + Math.floor(Math.random() * 3);
    var rScale = fruitScale();
    var gravity = fg.h * 1.45;
    for (var i = 0; i < count; i++) {
      var isBomb = (fruitMode === 'classic' && Math.random() < 0.16 && fg.fruits.length > 0);
      var kind;
      if (isBomb) {
        kind = { id: 'bomb', r: 24, bomb: true, juice: '#ff5252', pts: 0 };
      } else if (Math.random() < 0.08) {
        kind = FRUIT_KINDS[FRUIT_KINDS.length - 1]; /* 黄金果 */
      } else {
        kind = FRUIT_KINDS[Math.floor(Math.random() * (FRUIT_KINDS.length - 1))];
      }
      var rad = Math.round(kind.r * rScale);
      var x = fg.w * (0.12 + Math.random() * 0.76);
      var targetX = fg.w * (0.22 + Math.random() * 0.56);
      var peak = fg.h * (0.68 + Math.random() * 0.20);
      var vy = -Math.sqrt(2 * gravity * peak);
      var flightTime = (2 * Math.abs(vy)) / gravity;
      var vx = (targetX - x) / Math.max(0.8, flightTime * (0.65 + Math.random() * 0.35));
      fg.fruits.push({
        kind: kind,
        x: x,
        y: fg.h + rad + 12 + i * 26,
        vx: vx,
        vy: vy,
        r: rad,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 5.2,
        sliced: false
      });
    }
  }

  function distSegToPoint(x1, y1, x2, y2, px, py) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    if (len2 < 0.001) return Math.hypot(px - x1, py - y1);
    var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function spawnJuiceFX(x, y, kind, cutAngle) {
    /* 1. 刀光闪线 */
    fg.flashes.push({ x: x, y: y, angle: cutAngle, life: 1, color: kind.golden ? '#fff2a6' : '#ffffff' });

    /* 2. 背景木板果汁残留斑点 */
    var blobs = [];
    for (var b = 0; b < 6; b++) {
      var ba = Math.random() * Math.PI * 2;
      var bd = Math.random() * 26;
      blobs.push({ ox: Math.cos(ba) * bd, oy: Math.sin(ba) * bd, r: 5 + Math.random() * 13 });
    }
    fg.splats.push({ x: x, y: y, color: kind.juice, alpha: 0.42, blobs: blobs });
    if (fg.splats.length > 16) fg.splats.shift();

    /* 3. 飞溅水珠粒子 */
    var n = kind.golden ? 28 : 20;
    for (var i = 0; i < n; i++) {
      var a = cutAngle + (Math.random() - 0.5) * 2.4 + (i % 2 ? Math.PI : 0);
      var sp = 110 + Math.random() * 290;
      fg.drops.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        r: 2.2 + Math.random() * 4.2,
        color: (i % 5 === 0) ? kind.inner : kind.juice,
        alpha: 1,
        life: 0.55 + Math.random() * 0.4
      });
    }
  }

  function updateFruitHud() {
    var sc = $('fgScore');
    if (sc) sc.textContent = String(fg.score);
    var st = $('fgStatus');
    if (st) {
      if (fruitMode === 'classic') {
        var lh = '';
        for (var i = 0; i < 3; i++) lh += '<i class="fg-life' + (i < fg.lives ? ' is-on' : '') + '">❤</i>';
        st.innerHTML = lh;
      } else {
        st.innerHTML = '剩余 <b id="fgTime">' + Math.max(0, Math.ceil(fg.timeLeft)) + 's</b>';
      }
    }
  }

  function flushCombo() {
    if (fg.comboCount >= 3) {
      var bonus = fg.comboCount;
      fg.score += bonus;
      playComboSound(fg.comboCount);
      haptic(22);
      fg.popups.push({
        x: Math.max(70, Math.min(fg.w - 70, fg.comboX)),
        y: Math.max(60, fg.comboY - 12),
        text: fg.comboCount + ' 连切! +' + bonus,
        color: '#ffe86b',
        big: true,
        life: 1.15
      });
      updateFruitHud();
    }
    fg.comboCount = 0;
    fg.comboTimer = 0;
  }

  function sliceFruit(f, cutAngle) {
    f.sliced = true;
    if (f.kind.bomb) {
      playBombSound();
      haptic(60);
      fg.shake = 18;
      fg.bombFlash = 1;
      for (var i = 0; i < 34; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = 140 + Math.random() * 340;
        fg.drops.push({
          x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          r: 3 + Math.random() * 5, color: (i % 2 ? '#ff6b4a' : '#ffe066'), alpha: 1, life: 0.75
        });
      }
      endFruitRound('💥 切到炸弹啦！');
      return;
    }

    fg.score += f.kind.pts;
    fg.comboCount += 1;
    fg.comboTimer = 0.22;
    fg.comboX = f.x;
    fg.comboY = f.y;
    fg.shake = Math.max(fg.shake, f.kind.golden ? 6 : 2.5);
    playSliceSound(!!f.kind.golden);
    haptic(f.kind.golden ? 20 : 10);
    spawnJuiceFX(f.x, f.y, f.kind, cutAngle);

    fg.popups.push({
      x: f.x,
      y: f.y - 10,
      text: f.kind.golden ? ('✨ +' + f.kind.pts) : ('+' + f.kind.pts),
      color: f.kind.golden ? '#ffe86b' : '#ffffff',
      big: !!f.kind.golden,
      life: 0.75
    });

    /* 按切刀角度真正劈成两半，朝法线方向弹开并反向旋转 */
    var nx = -Math.sin(cutAngle);
    var ny = Math.cos(cutAngle);
    [-1, 1].forEach(function (side) {
      fg.halves.push({
        kind: f.kind,
        x: f.x + nx * side * 6,
        y: f.y + ny * side * 6,
        vx: f.vx * 0.75 + nx * side * (95 + Math.random() * 40),
        vy: Math.min(f.vy * 0.65, -80) + ny * side * 55,
        r: f.r,
        rot: cutAngle,
        vrot: side * (3.2 + Math.random() * 2.6),
        side: side,
        alpha: 1
      });
    });
    updateFruitHud();
  }

  function endFruitRound(reason) {
    flushCombo();
    fg.running = false;
    fg.over = true;
    fg.endReason = reason || '时间到 🎉';
    if (fg.score > stats.fruitBest) {
      stats.fruitBest = fg.score;
      saveStats();
    }
    var bestEl = $('fgBestPill');
    if (bestEl) bestEl.textContent = '最高 ' + stats.fruitBest;
    setTimeout(function () {
      if (activeGame === 'fruit' && !fg.running) render();
    }, fg.bombFlash > 0 ? 480 : 120);
  }

  function drawVectorFruit(ctx, kind, r, isHalf, side) {
    ctx.save();
    if (isHalf) {
      ctx.beginPath();
      if (side < 0) ctx.rect(-r * 1.4, -r * 1.4, r * 2.8, r * 1.4);
      else ctx.rect(-r * 1.4, 0, r * 2.8, r * 1.4);
      ctx.clip();
    }

    if (kind.bomb) {
      /* 立体黑炸弹 + 危险红光 + 燃烧引线 */
      var bg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 3, 0, 0, r);
      bg.addColorStop(0, '#5a5f72');
      bg.addColorStop(0.55, '#262936');
      bg.addColorStop(1, '#12141c');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,95,95,.85)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      /* 危险叉号 */
      ctx.strokeStyle = '#ff5a5a';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
      ctx.moveTo(7, -7); ctx.lineTo(-7, 7);
      ctx.stroke();
      /* 引线与火花 */
      ctx.strokeStyle = '#d6b287';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(8, -r - 10, 14, -r - 6);
      ctx.stroke();
      var sparkR = 4 + Math.sin(performance.now() * 0.03) * 2.2;
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(15, -r - 6, sparkR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    /* 外果皮（带柔和阴影与高光） */
    var grad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.12, 0, 0, r);
    grad.addColorStop(0, kind.rind);
    grad.addColorStop(1, kind.rind2);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    /* 内皮层 + 鲜嫩果肉（切开或柑橘/西瓜剖面都超级诱人） */
    ctx.fillStyle = kind.inner;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = kind.flesh;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.fill();

    if (kind.id === 'orange' || kind.id === 'lemon') {
      /* 柑橘瓣纹路 */
      ctx.strokeStyle = kind.inner;
      ctx.lineWidth = 1.6;
      for (var k = 0; k < 6; k++) {
        var ang = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * r * 0.72, Math.sin(ang) * r * 0.72);
        ctx.stroke();
      }
      ctx.fillStyle = kind.inner;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind.id === 'kiwi') {
      ctx.fillStyle = '#f6ffe0';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = kind.seeds;
      for (var s = 0; s < 10; s++) {
        var ka = (s / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(ka) * r * 0.42, Math.sin(ka) * r * 0.42, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind.id === 'golden') {
      /* 黄金果闪耀星芒 */
      ctx.fillStyle = 'rgba(255,255,255,.82)';
      ctx.beginPath();
      for (var g = 0; g < 10; g++) {
        var gr = (g % 2 === 0) ? r * 0.52 : r * 0.22;
        var ga = (g * Math.PI) / 5 - Math.PI / 2;
        if (g === 0) ctx.moveTo(Math.cos(ga) * gr, Math.sin(ga) * gr);
        else ctx.lineTo(Math.cos(ga) * gr, Math.sin(ga) * gr);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      /* 西瓜 / 草莓 / 水蜜桃籽粒 */
      ctx.fillStyle = kind.seeds;
      for (var j = 0; j < 7; j++) {
        var sa = (j / 7) * Math.PI * 2 + 0.3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(sa) * r * 0.42, Math.sin(sa) * r * 0.42, 2.4, 1.4, sa, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    /* 顶面晶莹反光 */
    ctx.fillStyle = 'rgba(255,255,255,.32)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.3, r * 0.28, r * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();

    /* 切口白色高光边缘 */
    if (isHalf) {
      ctx.strokeStyle = 'rgba(255,255,255,.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function stepFruitLoop(now) {
    if (!fg.running && fg.bombFlash <= 0.02) {
      fg.rafId = 0;
      return;
    }
    fg.rafId = global.requestAnimationFrame(stepFruitLoop);
    var canvas = $('fruitCanvas');
    if (!canvas) { fg.running = false; return; }
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var dt = fg.lastAt ? Math.min(0.05, Math.max(0.001, (now - fg.lastAt) / 1000)) : (1 / 60);
    fg.lastAt = now;
    var gravity = fg.h * 1.45;

    if (fg.running) {
      /* 倒计时（解压模式） */
      if (fruitMode === 'zen') {
        fg.timeLeft -= dt;
        var tEl = $('fgTime');
        if (tEl) tEl.textContent = Math.max(0, Math.ceil(fg.timeLeft)) + 's';
        if (fg.timeLeft <= 0) {
          fg.timeLeft = 0;
          endFruitRound('🍉 60 秒畅切完成！');
        }
      }

      /* 刷果波次 */
      fg.spawnCd -= dt;
      if (fg.spawnCd <= 0) {
        spawnFruitWave();
        fg.spawnCd = fruitMode === 'zen' ? (0.72 + Math.random() * 0.42) : Math.max(0.65, 1.25 - fg.score * 0.008);
      }

      /* 连切窗口 */
      if (fg.comboTimer > 0) {
        fg.comboTimer -= dt;
        if (fg.comboTimer <= 0) flushCombo();
      }
    }

    /* 更新水果 */
    for (var i = fg.fruits.length - 1; i >= 0; i--) {
      var f = fg.fruits[i];
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += gravity * dt;
      f.rot += f.vrot * dt;
      if (f.sliced) {
        fg.fruits.splice(i, 1);
      } else if (f.y > fg.h + f.r + 45 && f.vy > 0) {
        fg.fruits.splice(i, 1);
        if (fg.running && fruitMode === 'classic' && !f.kind.bomb) {
          fg.lives -= 1;
          fg.shake = 7;
          haptic(25);
          updateFruitHud();
          if (fg.lives <= 0) endFruitRound('漏掉 3 颗水果啦');
        }
      }
    }

    /* 更新劈开的两半 */
    for (var hIdx = fg.halves.length - 1; hIdx >= 0; hIdx--) {
      var hf = fg.halves[hIdx];
      hf.x += hf.vx * dt;
      hf.y += hf.vy * dt;
      hf.vy += gravity * 1.05 * dt;
      hf.rot += hf.vrot * dt;
      if (hf.y > fg.h + 60) fg.halves.splice(hIdx, 1);
    }

    /* 更新果汁颗粒 */
    for (var dIdx = fg.drops.length - 1; dIdx >= 0; dIdx--) {
      var dr = fg.drops[dIdx];
      dr.x += dr.vx * dt;
      dr.y += dr.vy * dt;
      dr.vy += gravity * 0.72 * dt;
      dr.life -= dt;
      dr.alpha = Math.max(0, dr.life * 1.5);
      if (dr.life <= 0) fg.drops.splice(dIdx, 1);
    }

    /* 更新背景果汁残留 */
    for (var sIdx = fg.splats.length - 1; sIdx >= 0; sIdx--) {
      fg.splats[sIdx].alpha -= dt * 0.085;
      if (fg.splats[sIdx].alpha <= 0) fg.splats.splice(sIdx, 1);
    }

    /* 更新刀光闪线 & 飘字 & 刀痕轨迹 */
    for (var flIdx = fg.flashes.length - 1; flIdx >= 0; flIdx--) {
      fg.flashes[flIdx].life -= dt * 5.2;
      if (fg.flashes[flIdx].life <= 0) fg.flashes.splice(flIdx, 1);
    }
    for (var pIdx = fg.popups.length - 1; pIdx >= 0; pIdx--) {
      var pp = fg.popups[pIdx];
      pp.y -= 48 * dt;
      pp.life -= dt;
      if (pp.life <= 0) fg.popups.splice(pIdx, 1);
    }
    for (var tIdx = fg.trail.length - 1; tIdx >= 0; tIdx--) {
      fg.trail[tIdx].life -= dt * 6.5;
      if (fg.trail[tIdx].life <= 0) fg.trail.splice(tIdx, 1);
    }
    if (fg.shake > 0) fg.shake = Math.max(0, fg.shake - dt * 36);
    if (fg.bombFlash > 0) fg.bombFlash = Math.max(0, fg.bombFlash - dt * 2.2);

    /* ---------- 绘制画面 ---------- */
    ctx.save();
    if (fg.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * fg.shake, (Math.random() - 0.5) * fg.shake);
    }

    /* 柔和晴空木纹砧板渐变背景 */
    drawFruitBackdrop(ctx);

    /* 1. 背景果汁泼溅残留 */
    fg.splats.forEach(function (sp) {
      ctx.save();
      ctx.globalAlpha = sp.alpha;
      ctx.fillStyle = sp.color;
      sp.blobs.forEach(function (b) {
        ctx.beginPath();
        ctx.arc(sp.x + b.ox, sp.y + b.oy, b.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    });

    /* 2. 劈开的两半水果 */
    fg.halves.forEach(function (hf) {
      ctx.save();
      ctx.translate(hf.x, hf.y);
      ctx.rotate(hf.rot);
      drawVectorFruit(ctx, hf.kind, hf.r, true, hf.side);
      ctx.restore();
    });

    /* 3. 完整水果（带柔和投影与黄金光环） */
    fg.fruits.forEach(function (fr) {
      ctx.save();
      ctx.translate(fr.x, fr.y);
      if (fr.kind.golden) {
        ctx.fillStyle = 'rgba(255,232,120,.26)';
        ctx.beginPath();
        ctx.arc(0, 0, fr.r * 1.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.rotate(fr.rot);
      ctx.shadowColor = 'rgba(0,0,0,.32)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      drawVectorFruit(ctx, fr.kind, fr.r, false, 0);
      ctx.restore();
    });

    /* 4. 飞溅水珠 */
    fg.drops.forEach(function (dr) {
      ctx.save();
      ctx.globalAlpha = dr.alpha;
      ctx.fillStyle = dr.color;
      ctx.beginPath();
      ctx.arc(dr.x, dr.y, dr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    /* 5. 切中瞬间的闪光刀芒 */
    fg.flashes.forEach(function (fl) {
      ctx.save();
      ctx.translate(fl.x, fl.y);
      ctx.rotate(fl.angle);
      ctx.globalAlpha = Math.max(0, fl.life);
      ctx.fillStyle = fl.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 62 * (1.2 - fl.life * 0.3), 4.5 * fl.life, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    /* 6. 渐细炫彩刀光轨迹（外层青粉霓虹光晕 + 内层纯白剑锋） */
    if (fg.trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var k = 1; k < fg.trail.length; k++) {
        var p0 = fg.trail[k - 1];
        var p1 = fg.trail[k];
        var ratio = Math.max(0, p1.life);
        ctx.strokeStyle = 'rgba(139,217,247,' + (ratio * 0.55).toFixed(2) + ')';
        ctx.lineWidth = Math.max(2, ratio * 15);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,' + Math.min(1, ratio * 1.15).toFixed(2) + ')';
        ctx.lineWidth = Math.max(1.2, ratio * 6.5);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    /* 7. 得分与 COMBO 飘字 */
    fg.popups.forEach(function (pp) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pp.life * 1.6);
      ctx.font = (pp.big ? '800 20px' : '700 15px') + ' system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(42,24,46,.72)';
      ctx.strokeText(pp.text, pp.x, pp.y);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
      ctx.restore();
    });

    /* 8. 炸弹白闪 */
    if (fg.bombFlash > 0) {
      ctx.fillStyle = 'rgba(255,245,235,' + (fg.bombFlash * 0.85).toFixed(2) + ')';
      ctx.fillRect(0, 0, fg.w, fg.h);
    }

    ctx.restore();
  }

  function handleFruitSwipe(x, y) {
    fg.trail.push({ x: x, y: y, life: 1 });
    if (fg.trail.length > 22) fg.trail.shift();
    if (!fg.lastPt) { fg.lastPt = { x: x, y: y }; return; }

    var x1 = fg.lastPt.x, y1 = fg.lastPt.y;
    var dist = Math.hypot(x - x1, y - y1);
    fg.lastPt = { x: x, y: y };
    if (dist < 4) return;

    var now = performance.now();
    if (dist > 28 && now - fg.lastWhooshAt > 180) {
      fg.lastWhooshAt = now;
      playWhooshSound();
    }

    var cutAngle = Math.atan2(y - y1, x - x1);
    var hitPad = 10 * fruitScale();
    for (var i = 0; i < fg.fruits.length; i++) {
      var f = fg.fruits[i];
      if (f.sliced) continue;
      if (distSegToPoint(x1, y1, x, y, f.x, f.y) <= f.r + hitPad) {
        sliceFruit(f, cutAngle);
      }
    }
  }

  function startFruitGame() {
    stopFruitGame(true);
    fg.running = true;
    fg.over = false;
    fg.score = 0;
    fg.lives = 3;
    fg.timeLeft = 60;
    fg.spawnCd = 0.25;
    fg.fruits = [];
    fg.halves = [];
    fg.drops = [];
    fg.splats = [];
    fg.flashes = [];
    fg.popups = [];
    fg.trail = [];
    fg.comboCount = 0;
    fg.comboTimer = 0;
    fg.shake = 0;
    fg.bombFlash = 0;
    fg.lastPt = null;
    fg.lastAt = performance.now();
    render();
    resizeFruitCanvas();
    fg.rafId = global.requestAnimationFrame(stepFruitLoop);
  }

  /* ---------------- 2. 捏泡泡纸 ---------------- */
  function renderBubbleGame() {
    var spec = bubbleGridSpec();
    var targetTotal = spec.cols * spec.rows;
    if (bubbleState.length !== targetTotal) {
      bubbleCols = spec.cols;
      var nextArr = [];
      for (var k = 0; k < targetTotal; k++) nextArr.push(!!bubbleState[k]);
      bubbleState = nextArr;
    } else {
      bubbleCols = spec.cols;
    }
    var popped = bubbleState.filter(Boolean).length;
    var allDone = popped === bubbleState.length;
    var html = '<div class="game-card">' +
      '<div class="game-card-head">' +
      '  <div><b>无限泡泡纸</b><small>轻点或手指划过，咔嚓咔嚓全捏完</small></div>' +
      '  <span class="game-stat-pill" id="bubbleStatPill">累计 ' + stats.bubbles + ' 颗</span>' +
      '</div>' +
      '<div class="bubble-stage-wrap"><div class="bubble-grid" id="bubbleGrid" style="--bubble-cols:' + bubbleCols + '">';
    for (var i = 0; i < bubbleState.length; i++) {
      html += '<button type="button" class="bubble-cell' + (bubbleState[i] ? ' is-popped' : '') + '" data-bubble-idx="' + i + '" aria-label="泡泡 ' + (i + 1) + '"></button>';
    }
    html += '</div></div>' +
      '<div class="game-foot">' +
      '  <span id="bubbleProgress">' + (allDone ? '这一张全部捏完啦 ✨' : ('已捏 ' + popped + ' / ' + bubbleState.length)) + '</span>' +
      '  <button class="bubu-primary" type="button" data-bubble-reset>换一张新泡泡纸</button>' +
      '</div></div>';
    return html;
  }

  function popBubbleAt(idx, cellEl) {
    if (isNaN(idx) || idx < 0 || idx >= bubbleState.length || bubbleState[idx]) return;
    bubbleState[idx] = true;
    stats.bubbles += 1;
    saveStats();
    playPopSound((idx % 6) * 18);
    haptic(10);
    if (cellEl) cellEl.classList.add('is-popped');
    var popped = bubbleState.filter(Boolean).length;
    var pill = $('bubbleStatPill');
    if (pill) pill.textContent = '累计 ' + stats.bubbles + ' 颗';
    var prog = $('bubbleProgress');
    if (prog) {
      prog.textContent = popped === bubbleState.length
        ? '这一张全部捏完啦 ✨'
        : ('已捏 ' + popped + ' / ' + bubbleState.length);
    }
    if (popped === bubbleState.length) {
      haptic(24);
      if (global.SpaceApp && global.SpaceApp.toast) global.SpaceApp.toast('一整张泡泡纸都被你捏完啦 🫧');
    }
  }

  /* ---------------- 3. 赛博木鱼 ---------------- */
  function renderMuyuGame() {
    var html = '<div class="game-card muyu-card">' +
      '<div class="game-card-head">' +
      '  <div><b>解压小木鱼</b><small>敲一下，把今天的小烦恼都敲走</small></div>' +
      '  <span class="game-stat-pill" id="muyuStatPill">已敲 ' + stats.muyu + ' 下</span>' +
      '</div>' +
      '<div class="muyu-mode-pills">';
    Object.keys(MUYU_MODES).forEach(function (k) {
      html += '<button type="button" class="' + (muyuMode === k ? 'is-on' : '') + '" data-muyu-mode="' + k + '">' + MUYU_MODES[k].label + '</button>';
    });
    html += '</div>' +
      '<div class="muyu-stage" id="muyuStage">' +
      '  <button type="button" class="muyu-btn" id="muyuBtn" data-muyu-hit aria-label="敲一下木鱼">' +
      '    <svg viewBox="0 0 120 96" aria-hidden="true">' +
      '      <defs><linearGradient id="muyuGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f7c894"/><stop offset="100%" stop-color="#d78952"/></linearGradient></defs>' +
      '      <path d="M20 56 C18 30 40 16 66 18 C92 20 106 36 104 58 C102 76 84 84 58 84 C34 84 22 74 20 56 Z" fill="url(#muyuGrad)" stroke="#b56736" stroke-width="3"/>' +
      '      <path d="M36 56 C52 50 76 50 96 58" fill="none" stroke="#8f4b23" stroke-width="4.5" stroke-linecap="round"/>' +
      '      <circle cx="42" cy="40" r="6" fill="#fff5e6" stroke="#8f4b23" stroke-width="2.5"/>' +
      '      <ellipse cx="64" cy="30" rx="14" ry="5" fill="rgba(255,255,255,.35)"/>' +
      '    </svg>' +
      '    <span>轻敲一下</span>' +
      '  </button>' +
      '</div>' +
      '<div class="game-foot">' +
      '  <span>节奏放慢，心情变软</span>' +
      '  <button type="button" class="' + (muyuAutoTimer ? 'bubu-primary' : '') + '" data-muyu-auto>' + (muyuAutoTimer ? '停止自动敲' : '开启自动轻敲') + '</button>' +
      '</div></div>';
    return html;
  }

  function hitMuyu() {
    stats.muyu += 1;
    saveStats();
    playWoodSound();
    haptic(14);
    var pill = $('muyuStatPill');
    if (pill) pill.textContent = '已敲 ' + stats.muyu + ' 下';
    var btn = $('muyuBtn');
    if (btn) {
      btn.classList.remove('is-hit');
      void btn.offsetWidth;
      btn.classList.add('is-hit');
    }
    var stage = $('muyuStage');
    if (stage) {
      var pool = (MUYU_MODES[muyuMode] || MUYU_MODES.worry).texts;
      var txt = pool[Math.floor(Math.random() * pool.length)];
      var tag = document.createElement('span');
      tag.className = 'muyu-float';
      tag.textContent = txt;
      tag.style.left = (42 + Math.random() * 16).toFixed(1) + '%';
      stage.appendChild(tag);
      setTimeout(function () { if (tag.parentNode) tag.parentNode.removeChild(tag); }, 950);
    }
  }

  /* ---------------- 4. 4-4-6 呼吸引导 ---------------- */
  function renderBreathGame() {
    var step = BREATH_STEPS[breathPhaseIdx] || BREATH_STEPS[0];
    return '<div class="game-card breath-card">' +
      '<div class="game-card-head">' +
      '  <div><b>4-4-6 慢呼吸</b><small>跟着光球慢慢呼吸，让紧绷的神经软下来</small></div>' +
      '  <span class="game-stat-pill" id="breathStatPill">累计 ' + stats.breaths + ' 轮</span>' +
      '</div>' +
      '<div class="breath-stage">' +
      '  <div class="breath-orb ' + (breathRunning ? step.cls : '') + '" id="breathOrb">' +
      '    <strong id="breathLabel">' + (breathRunning ? step.name : '准备好了吗') + '</strong>' +
      '    <small id="breathSub">' + (breathRunning ? (step.sec + ' 秒') : '点下面开始') + '</small>' +
      '  </div>' +
      '  <p class="breath-tip" id="breathTip">' + (breathRunning ? step.tip : '吸气 4 秒 · 轻停 4 秒 · 呼气 6 秒') + '</p>' +
      '</div>' +
      '<div class="game-foot">' +
      '  <span>本次已完成 ' + breathCycles + ' 轮</span>' +
      '  <button class="bubu-primary" type="button" data-breath-toggle>' + (breathRunning ? '暂停休息' : '开始呼吸') + '</button>' +
      '</div></div>';
  }

  function stopBreath(silent) {
    breathRunning = false;
    if (breathTimer) { clearTimeout(breathTimer); breathTimer = 0; }
    if (!silent && activeGame === 'breath') render();
  }

  function advanceBreath() {
    if (!breathRunning) return;
    var step = BREATH_STEPS[breathPhaseIdx];
    var orb = $('breathOrb');
    var lbl = $('breathLabel');
    var sub = $('breathSub');
    var tip = $('breathTip');
    if (orb) orb.className = 'breath-orb ' + step.cls;
    if (lbl) lbl.textContent = step.name;
    if (sub) sub.textContent = step.sec + ' 秒';
    if (tip) tip.textContent = step.tip;
    haptic(8);
    breathTimer = setTimeout(function () {
      if (!breathRunning) return;
      breathPhaseIdx = (breathPhaseIdx + 1) % BREATH_STEPS.length;
      if (breathPhaseIdx === 0) {
        breathCycles += 1;
        stats.breaths += 1;
        saveStats();
        var pill = $('breathStatPill');
        if (pill) pill.textContent = '累计 ' + stats.breaths + ' 轮';
      }
      advanceBreath();
    }, step.sec * 1000);
  }

  /* ---------------- 渲染与事件绑定 ---------------- */
  function render() {
    var body = $('gamesPageBody');
    if (!body) return;
    if (fruitResizeObs) { fruitResizeObs.disconnect(); fruitResizeObs = null; }
    var tabs = '<div class="games-tabs-bar"><div class="game-tabs">' +
      [['fruit', '🍉 切水果'], ['muyu', '🪵 小木鱼'], ['bubble', '🫧 泡泡纸'], ['breath', '🌬️ 慢呼吸']].map(function (p) {
        return '<button type="button" class="' + (activeGame === p[0] ? 'is-on' : '') + '" data-game-tab="' + p[0] + '">' + p[1] + '</button>';
      }).join('') +
      '</div></div>';
    var content = '';
    if (activeGame === 'muyu') content = renderMuyuGame();
    else if (activeGame === 'bubble') content = renderBubbleGame();
    else if (activeGame === 'breath') content = renderBreathGame();
    else content = renderFruitGame();
    body.innerHTML = tabs + content;
    syncFullscreenBtn();

    if (activeGame === 'fruit') {
      resizeFruitCanvas();
      var stage = $('fruitStage');
      if (stage && typeof global.ResizeObserver === 'function') {
        fruitResizeObs = new global.ResizeObserver(function () {
          if (activeGame === 'fruit') resizeFruitCanvas();
        });
        fruitResizeObs.observe(stage);
      }
    }
  }

  function canvasCoords(e) {
    var c = $('fruitCanvas');
    if (!c) return null;
    var rect = c.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function bind() {
    var page = $('gamesPage');
    if (!page || page._gamesBound) return;
    page._gamesBound = true;

    page.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.id === 'fruitCanvas' && fg.running) {
        fg.slicing = true;
        fg.pointerId = e.pointerId;
        fg.lastPt = null;
        try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        var pt = canvasCoords(e);
        if (pt) handleFruitSwipe(pt.x, pt.y);
        return;
      }
      var cell = e.target && e.target.closest ? e.target.closest('[data-bubble-idx]') : null;
      if (cell) {
        bubbleDragging = true;
        popBubbleAt(Number(cell.getAttribute('data-bubble-idx')), cell);
      }
    });

    page.addEventListener('pointermove', function (e) {
      if (fg.slicing && fg.running) {
        var pt = canvasCoords(e);
        if (pt) handleFruitSwipe(pt.x, pt.y);
        return;
      }
      if (!bubbleDragging) return;
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var cell = el && el.closest ? el.closest('[data-bubble-idx]') : null;
      if (cell) popBubbleAt(Number(cell.getAttribute('data-bubble-idx')), cell);
    });

    function endPointers() {
      bubbleDragging = false;
      if (fg.slicing) {
        fg.slicing = false;
        fg.lastPt = null;
        flushCombo();
      }
    }
    global.addEventListener('pointerup', endPointers);
    global.addEventListener('pointercancel', endPointers);
    global.addEventListener('resize', function () {
      if (activeGame === 'fruit') resizeFruitCanvas();
      else if (activeGame === 'bubble' && $('gamesPage') && !$('gamesPage').hidden) {
        var spec = bubbleGridSpec();
        if (spec.cols !== bubbleCols) render();
      }
    });
    function onFsChange() {
      syncFullscreenBtn();
      if (activeGame === 'fruit') resizeFruitCanvas();
    }
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);

    page.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

      if (t.closest('[data-games-fs]')) {
        toggleBrowserFullscreen();
        return;
      }

      var tab = t.closest('[data-game-tab]');
      if (tab) {
        var next = tab.getAttribute('data-game-tab');
        if (next && next !== activeGame) {
          stopBackgroundTimers();
          activeGame = next;
          render();
        }
        return;
      }
      var fm = t.closest('[data-fruit-mode]');
      if (fm) {
        var nextMode = fm.getAttribute('data-fruit-mode') || 'zen';
        if (nextMode !== fruitMode) {
          stopFruitGame(true);
          fruitMode = nextMode;
          fg.over = false;
          fg.score = 0;
          fg.lives = 3;
          fg.timeLeft = 60;
          render();
        }
        return;
      }
      if (t.closest('[data-fruit-start]')) {
        startFruitGame();
        return;
      }
      if (t.closest('[data-bubble-reset]')) {
        bubbleState = newBubbleSheet();
        playPopSound(180);
        haptic(12);
        render();
        return;
      }
      var mMode = t.closest('[data-muyu-mode]');
      if (mMode) {
        muyuMode = mMode.getAttribute('data-muyu-mode') || 'worry';
        render();
        return;
      }
      if (t.closest('[data-muyu-hit]')) {
        hitMuyu();
        return;
      }
      if (t.closest('[data-muyu-auto]')) {
        if (muyuAutoTimer) {
          clearInterval(muyuAutoTimer);
          muyuAutoTimer = 0;
        } else {
          hitMuyu();
          muyuAutoTimer = setInterval(hitMuyu, 760);
        }
        render();
        return;
      }
      if (t.closest('[data-breath-toggle]')) {
        if (breathRunning) {
          stopBreath(false);
        } else {
          breathRunning = true;
          breathPhaseIdx = 0;
          render();
          advanceBreath();
        }
      }
    });
  }

  global.GamesPage = {
    render: function () { bind(); render(); },
    leave: function () { stopBackgroundTimers(); exitFullscreenIfActive(); }
  };
})(window);

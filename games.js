/* ============================================================
   解压小游戏（#/games）
   ------------------------------------------------------------
   · 捏泡泡纸：点按或手指滑动连捏 36 颗质感泡泡，配清脆泡泡音效与微震动
   · 赛博木鱼：敲一下「烦恼 -1 / 功德 +1 / 甜度 +1」，支持自动轻敲
   · 戳泡泡池：30 秒轻松节奏戳浮泡/小星星，记录最高分
   · 呼吸引导：4-4-6 柔和呼吸光球，睡前或累了时慢下来放松
   ============================================================ */
(function (global) {
  'use strict';

  var STATS_KEY = 'catfish-games-stats-v1';
  var activeGame = 'bubble';

  var stats = loadStats();
  var bubbleState = newBubbleSheet();
  var bubbleDragging = false;
  var muyuMode = 'worry';
  var muyuAutoTimer = 0;
  var pondTimer = 0;
  var pondSpawnTimer = 0;
  var pondRunning = false;
  var pondScore = 0;
  var pondLeft = 30;
  var pondCombo = 0;
  var breathTimer = 0;
  var breathRunning = false;
  var breathPhaseIdx = 0;
  var breathCycles = 0;
  var audioCtx = null;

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
        pondBest: Number(parsed.pondBest) || 0,
        breaths: Number(parsed.breaths) || 0
      };
    } catch (e) {
      return { bubbles: 0, muyu: 0, pondBest: 0, breaths: 0 };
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

  function newBubbleSheet() {
    var arr = [];
    for (var i = 0; i < 36; i++) arr.push(false);
    return arr;
  }

  function stopBackgroundTimers() {
    if (muyuAutoTimer) { clearInterval(muyuAutoTimer); muyuAutoTimer = 0; }
    stopPond(true);
    stopBreath(true);
  }

  /* ---------------- 1. 捏泡泡纸 ---------------- */
  function renderBubbleGame() {
    var popped = bubbleState.filter(Boolean).length;
    var allDone = popped === bubbleState.length;
    var html = '<div class="game-card">' +
      '<div class="game-card-head">' +
      '  <div><b>无限泡泡纸</b><small>轻点或手指划过，咔嚓咔嚓全捏完</small></div>' +
      '  <span class="game-stat-pill" id="bubbleStatPill">累计 ' + stats.bubbles + ' 颗</span>' +
      '</div>' +
      '<div class="bubble-grid" id="bubbleGrid">';
    for (var i = 0; i < bubbleState.length; i++) {
      html += '<button type="button" class="bubble-cell' + (bubbleState[i] ? ' is-popped' : '') + '" data-bubble-idx="' + i + '" aria-label="泡泡 ' + (i + 1) + '"></button>';
    }
    html += '</div>' +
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

  /* ---------------- 2. 赛博木鱼 ---------------- */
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

  /* ---------------- 3. 戳泡泡池（30 秒轻松节奏） ---------------- */
  function renderPondGame() {
    return '<div class="game-card">' +
      '<div class="game-card-head">' +
      '  <div><b>晴空戳泡泡</b><small>戳破飘起来的小泡和星星，没有惩罚纯解压</small></div>' +
      '  <span class="game-stat-pill" id="pondBestPill">最高 ' + stats.pondBest + ' 分</span>' +
      '</div>' +
      '<div class="pond-hud">' +
      '  <span>得分 <b id="pondScore">' + pondScore + '</b></span>' +
      '  <span>倒计时 <b id="pondTime">' + pondLeft + 's</b></span>' +
      '  <span id="pondCombo">' + (pondCombo >= 3 ? ('连击 ×' + pondCombo) : '轻松模式') + '</span>' +
      '</div>' +
      '<div class="pond-stage" id="pondStage">' +
      (pondRunning ? '' : '<div class="pond-overlay"><p>' + (pondLeft === 0 ? ('本局得分 ' + pondScore + ' 分 🎉') : '准备好戳破烦恼泡泡了吗？') + '</p><button class="bubu-primary" type="button" data-pond-start>' + (pondLeft === 0 ? '再来一局' : '开始 30 秒') + '</button></div>') +
      '</div></div>';
  }

  function stopPond(silent) {
    pondRunning = false;
    if (pondTimer) { clearInterval(pondTimer); pondTimer = 0; }
    if (pondSpawnTimer) { clearInterval(pondSpawnTimer); pondSpawnTimer = 0; }
    if (!silent && activeGame === 'pond') render();
  }

  function spawnPondItem() {
    var stage = $('pondStage');
    if (!stage || !pondRunning) return;
    var r = Math.random();
    var kind = r > 0.86 ? { ico: '💖', pts: 5, cls: 'is-heart', size: 54 }
      : (r > 0.62 ? { ico: '⭐', pts: 3, cls: 'is-star', size: 48 }
      : { ico: '🫧', pts: 1, cls: 'is-bub', size: 50 });
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'pond-item ' + kind.cls;
    el.textContent = kind.ico;
    el.setAttribute('data-pond-pts', String(kind.pts));
    el.style.left = (8 + Math.random() * 76).toFixed(1) + '%';
    el.style.width = kind.size + 'px';
    el.style.height = kind.size + 'px';
    var dur = (2.6 + Math.random() * 1.4).toFixed(2);
    el.style.animationDuration = dur + 's';
    stage.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, Number(dur) * 1000 + 120);
  }

  function startPond() {
    stopPond(true);
    pondRunning = true;
    pondScore = 0;
    pondLeft = 30;
    pondCombo = 0;
    render();
    spawnPondItem();
    pondSpawnTimer = setInterval(spawnPondItem, 520);
    pondTimer = setInterval(function () {
      pondLeft -= 1;
      var tEl = $('pondTime');
      if (tEl) tEl.textContent = pondLeft + 's';
      if (pondLeft <= 0) {
        if (pondScore > stats.pondBest) {
          stats.pondBest = pondScore;
          saveStats();
        }
        haptic(25);
        stopPond(false);
      }
    }, 1000);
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
    var tabs = '<div class="game-tabs">' +
      [['bubble', '🫧 泡泡纸'], ['muyu', '🪵 小木鱼'], ['pond', '⭐ 戳泡泡'], ['breath', '🌬️ 慢呼吸']].map(function (p) {
        return '<button type="button" class="' + (activeGame === p[0] ? 'is-on' : '') + '" data-game-tab="' + p[0] + '">' + p[1] + '</button>';
      }).join('') +
      '</div>';
    var content = '';
    if (activeGame === 'muyu') content = renderMuyuGame();
    else if (activeGame === 'pond') content = renderPondGame();
    else if (activeGame === 'breath') content = renderBreathGame();
    else content = renderBubbleGame();
    body.innerHTML = tabs + content;
  }

  function bind() {
    var page = $('gamesPage');
    if (!page || page._gamesBound) return;
    page._gamesBound = true;

    page.addEventListener('pointerdown', function (e) {
      var cell = e.target && e.target.closest ? e.target.closest('[data-bubble-idx]') : null;
      if (cell) {
        bubbleDragging = true;
        popBubbleAt(Number(cell.getAttribute('data-bubble-idx')), cell);
      }
    });
    page.addEventListener('pointermove', function (e) {
      if (!bubbleDragging) return;
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var cell = el && el.closest ? el.closest('[data-bubble-idx]') : null;
      if (cell) popBubbleAt(Number(cell.getAttribute('data-bubble-idx')), cell);
    });
    global.addEventListener('pointerup', function () { bubbleDragging = false; });
    global.addEventListener('pointercancel', function () { bubbleDragging = false; });

    page.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;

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
      if (t.closest('[data-pond-start]')) {
        startPond();
        return;
      }
      var pondItem = t.closest('[data-pond-pts]');
      if (pondItem && pondRunning) {
        var pts = Number(pondItem.getAttribute('data-pond-pts')) || 1;
        pondScore += pts;
        pondCombo += 1;
        playPopSound(pts * 55);
        haptic(pts >= 3 ? 15 : 8);
        if (pondItem.parentNode) pondItem.parentNode.removeChild(pondItem);
        var sc = $('pondScore');
        if (sc) sc.textContent = String(pondScore);
        var cb = $('pondCombo');
        if (cb) cb.textContent = pondCombo >= 3 ? ('连击 ×' + pondCombo) : '轻松模式';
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
    leave: function () { stopBackgroundTimers(); }
  };
})(window);

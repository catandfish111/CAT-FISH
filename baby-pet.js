/* ============================================================
   小布布 · 软萌互动桌宠
   ------------------------------------------------------------
   · 使用透明 WebP 序列帧（assets/pet/bubu-sheet.webp / bubu-night.webp）
   · 支持待机眨眼、夜间枕头睡觉、9 套动作、自动散步、喂食/哄睡菜单
   · 支持拖拽与本机位置记忆
   ============================================================ */
(function (global) {
  'use strict';

  var POS_KEY = 'catfish-baby-pos-v1';
  var MOOD_KEY = 'catfish-baby-mood-v1';

  /* 8 列 × 11 行精灵图动作定义 */
  var ANIMS = {
    idle:  { row: 0, frames: 7, fps: 5,  loop: true },
    walk:  { row: 1, frames: 8, fps: 10, loop: true },
    run:   { row: 2, frames: 8, fps: 12, loop: true },
    wave:  { row: 3, frames: 4, fps: 7,  loop: false },
    jump:  { row: 4, frames: 5, fps: 8,  loop: false },
    think: { row: 5, frames: 8, fps: 8,  loop: false },
    clap:  { row: 6, frames: 6, fps: 9,  loop: false },
    work:  { row: 7, frames: 6, fps: 8,  loop: false },
    read:  { row: 8, frames: 6, fps: 8,  loop: false },
    spin:  { row: 9, frames: 8, fps: 10, loop: false },
    peek:  { row: 10, frames: 8, fps: 9, loop: false }
  };

  var TAP_POOL = ['wave', 'jump', 'clap', 'think', 'spin', 'peek', 'read', 'work'];

  var LINES = {
    tap: ['嘿嘿，摸摸头～', '布布在这里！', '抱抱～', '今天也要开心呀', '贴贴！', '好喜欢你们', '摇摇晃晃～', '咕噜咕噜'],
    feed: ['真好吃！幸福～', '再来一口！', '吃饱饱，元气满满', '谢谢投喂 ♡'],
    sleep: ['晚安呀，做个好梦', '呼…zzZ…', '盖好小被子'],
    wake: ['早安！伸个懒腰', '睡饱啦，精神百倍！'],
    walk: ['出来散个步～', '溜达溜达', '看我走得稳不稳'],
    drag: ['飞起来啦～', '晕呼呼…', '轻轻放我下来嘛'],
    day: ['布布会乖乖等你们', '记得多喝水呀', '想和你们一起出去玩', '今天有想我吗？'],
    night: ['夜深了，早点休息哦', '呼……困困', '晚安，小鱼和小猫']
  };

  var root = null;
  var sprite = null;
  var bubble = null;
  var hearts = null;
  var menu = null;
  var spaceHome = null;

  var state = {
    pos: null,
    drag: null,
    moved: false,
    suppressClickUntil: 0,
    longTimer: 0,
    longFired: false,
    anim: 'idle',
    frame: 0,
    lastFrameAt: 0,
    animUntil: 0,
    sleeping: false,
    walking: false,
    walkDir: 1,
    walkUntil: 0,
    lastLine: '',
    nextTalkAt: Date.now() + 90000,
    bubbleTimer: 0,
    mood: 80,
    inited: false
  };

  function rand(min, max) { return min + Math.random() * (max - min); }
  function pick(list) {
    if (!list || !list.length) return '';
    var line = list[Math.floor(Math.random() * list.length)];
    if (list.length > 1 && line === state.lastLine) return pick(list);
    state.lastLine = line;
    return line;
  }
  function isNightHour() { var h = new Date().getHours(); return h >= 22 || h < 6; }
  function phaseIsSpace() {
    var app = document.getElementById('app');
    return !app || app.dataset.phase === 'space';
  }

  function applyFrame(row, col) {
    if (!sprite) return;
    var x = (col / 7) * 100;
    var y = (row / 10) * 100;
    sprite.style.backgroundPosition = x.toFixed(4) + '% ' + y.toFixed(4) + '%';
  }

  function playAnim(name, durationMs) {
    if (!ANIMS[name]) name = 'idle';
    state.anim = name;
    state.frame = 0;
    state.lastFrameAt = Date.now();
    state.animUntil = durationMs ? (Date.now() + durationMs) : 0;
    if (root) {
      root.className = 'baby-pet' +
        (state.sleeping ? ' is-night' : '') +
        (state.walkDir < 0 ? ' is-flip' : '') +
        (name !== 'idle' ? ' is-' + name : '');
    }
    applyFrame(ANIMS[name].row, 0);
  }

  function setSleeping(on) {
    state.sleeping = !!on;
    if (state.sleeping) {
      state.walking = false;
      state.walkDir = 1;
      playAnim('idle', 0);
    } else {
      playAnim('jump', 1200);
    }
  }

  function emitBits(kind, count) {
    if (!hearts) return;
    var n = count || 2;
    for (var i = 0; i < n; i += 1) {
      var el = document.createElement('i');
      el.className = 'bp-bit ' + (kind === 'zzz' ? 'is-zzz' : (kind === 'spark' ? 'is-spark' : 'is-heart'));
      el.textContent = kind === 'zzz' ? 'z' : (kind === 'spark' ? '✦' : '♡');
      el.style.left = Math.round(rand(22, 68)) + '%';
      el.style.animationDelay = (i * 0.14) + 's';
      hearts.appendChild(el);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1400);
      })(el);
    }
  }

  function say(text, hold) {
    if (!bubble || !text) return;
    bubble.textContent = text;
    bubble.classList.add('is-on');
    clearTimeout(state.bubbleTimer);
    state.bubbleTimer = setTimeout(function () {
      if (bubble) bubble.classList.remove('is-on');
    }, hold || 2800);
  }

  function toggleMenu(show) {
    if (!menu) return;
    var next = (typeof show === 'boolean') ? show : menu.hidden;
    menu.hidden = !next;
  }

  /* ---------------- 位置与拖动 ---------------- */
  function loadPos() {
    try {
      var raw = global.localStorage.getItem(POS_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      return (p && typeof p.left === 'number' && typeof p.top === 'number') ? p : null;
    } catch (e) { return null; }
  }
  function savePos() {
    if (!state.pos) return;
    try { global.localStorage.setItem(POS_KEY, JSON.stringify(state.pos)); } catch (e) { /* 忽略 */ }
  }
  function applyPos() {
    if (!root || !spaceHome || !state.pos) return;
    var hr = spaceHome.getBoundingClientRect();
    var pr = root.getBoundingClientRect();
    var maxL = Math.max(8, hr.width - (pr.width || 88) - 8);
    var maxT = Math.max(8, hr.height - (pr.height || 102) - 72);
    state.pos.left = Math.max(8, Math.min(maxL, state.pos.left));
    state.pos.top = Math.max(8, Math.min(maxT, state.pos.top));
    root.style.right = 'auto';
    root.style.bottom = 'auto';
    root.style.left = state.pos.left + 'px';
    root.style.top = state.pos.top + 'px';
  }

  function startWalk() {
    if (!root || !spaceHome) return;
    state.sleeping = false;
    state.walking = true;
    state.walkDir = Math.random() < 0.5 ? 1 : -1;
    state.walkUntil = Date.now() + 3400;
    if (!state.pos) {
      var hr = spaceHome.getBoundingClientRect();
      var pr = root.getBoundingClientRect();
      state.pos = { left: pr.left - hr.left, top: pr.top - hr.top };
    }
    playAnim('walk', 3400);
    say(pick(LINES.walk), 2200);
  }

  /* ---------------- 主循环（序列帧 + 散步） ---------------- */
  function tick() {
    var now = Date.now();
    if (!root || !phaseIsSpace()) return;

    /* 散步位移 */
    if (state.walking && state.pos && spaceHome) {
      if (now >= state.walkUntil || state.drag) {
        state.walking = false;
        state.walkDir = 1;
        playAnim('idle', 0);
      } else {
        var hr = spaceHome.getBoundingClientRect();
        var maxL = Math.max(8, hr.width - 96);
        state.pos.left += state.walkDir * 1.4;
        if (state.pos.left <= 8) { state.pos.left = 8; state.walkDir = 1; }
        if (state.pos.left >= maxL) { state.pos.left = maxL; state.walkDir = -1; }
        applyPos();
      }
    }

    /* 动作到期回待机 */
    if (state.anim !== 'idle' && state.animUntil && now >= state.animUntil) {
      state.walkDir = 1;
      playAnim('idle', 0);
    }

    /* 推进精灵帧 */
    var cfg = ANIMS[state.anim] || ANIMS.idle;
    var stepMs = 1000 / cfg.fps;
    if (now - state.lastFrameAt >= stepMs) {
      state.lastFrameAt = now;
      state.frame += 1;
      if (state.frame >= cfg.frames) {
        if (cfg.loop) {
          state.frame = 0;
        } else {
          state.frame = 0;
          state.walkDir = 1;
          playAnim('idle', 0);
        }
      }
      applyFrame(cfg.row, state.frame);
    }

    /* 夜间空闲自动入睡 */
    if (!state.sleeping && isNightHour() && state.anim === 'idle' && !state.drag && Math.random() < 0.004) {
      setSleeping(true);
    }

    /* 低频随机自言自语 */
    if (now >= state.nextTalkAt && !document.hidden && !state.drag) {
      state.nextTalkAt = now + rand(110000, 210000);
      if (state.sleeping) {
        emitBits('zzz', 2);
      } else {
        say(pick(isNightHour() ? LINES.night : LINES.day), 3000);
      }
    }
  }

  /* ---------------- 交互事件 ---------------- */
  function handleTap() {
    toggleMenu(false);
    if (state.sleeping) {
      setSleeping(false);
      emitBits('spark', 3);
      say(pick(LINES.wake), 2600);
      return;
    }
    var next = pick(TAP_POOL);
    playAnim(next, 1400);
    emitBits(Math.random() < 0.35 ? 'spark' : 'heart', 3);
    say(pick(LINES.tap), 2400);
  }

  function handleMenuAction(act) {
    toggleMenu(false);
    if (act === 'feed') {
      state.sleeping = false;
      state.mood = Math.min(100, state.mood + 10);
      try { global.localStorage.setItem(MOOD_KEY, String(state.mood)); } catch (e) { /* 忽略 */ }
      playAnim('clap', 1400);
      emitBits('heart', 4);
      say(pick(LINES.feed), 2600);
    } else if (act === 'sleep') {
      if (state.sleeping) {
        setSleeping(false);
        say(pick(LINES.wake), 2400);
      } else {
        setSleeping(true);
        emitBits('zzz', 3);
        say(pick(LINES.sleep), 2600);
      }
    } else if (act === 'walk') {
      startWalk();
    } else if (act === 'act') {
      state.sleeping = false;
      playAnim(pick(TAP_POOL), 1500);
      emitBits('spark', 3);
    }
  }

  function bindEvents() {
    root.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.bp-menu')) return;
      var hr = spaceHome.getBoundingClientRect();
      var pr = root.getBoundingClientRect();
      state.moved = false;
      state.longFired = false;
      clearTimeout(state.longTimer);
      state.longTimer = setTimeout(function () {
        state.longFired = true;
        toggleMenu(true);
      }, 520);
      state.drag = {
        id: e.pointerId,
        sx: e.clientX, sy: e.clientY,
        lx: e.clientX,
        left: pr.left - hr.left,
        top: pr.top - hr.top
      };
      root.classList.add('is-hold');
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    });

    root.addEventListener('pointermove', function (e) {
      var d = state.drag;
      if (!d || d.id !== e.pointerId) return;
      var dx = e.clientX - d.sx;
      var dy = e.clientY - d.sy;
      if (!state.moved && Math.hypot(dx, dy) < 6) return;
      clearTimeout(state.longTimer);
      state.moved = true;
      state.walking = false;
      toggleMenu(false);
      root.classList.remove('is-hold');
      root.classList.add('is-dragging');
      if (state.anim !== 'jump') playAnim('jump', 0);
      var tilt = Math.max(-10, Math.min(10, (e.clientX - d.lx) * 0.7));
      d.lx = e.clientX;
      root.style.setProperty('--bp-tilt', tilt.toFixed(1) + 'deg');
      state.pos = { left: d.left + dx, top: d.top + dy };
      applyPos();
    });

    function endDrag(e) {
      var d = state.drag;
      if (!d || d.id !== e.pointerId) return;
      clearTimeout(state.longTimer);
      state.drag = null;
      root.classList.remove('is-hold', 'is-dragging');
      root.style.removeProperty('--bp-tilt');
      if (state.moved) {
        state.suppressClickUntil = Date.now() + 300;
        savePos();
        playAnim('idle', 0);
        say(pick(LINES.drag), 2000);
      }
    }
    root.addEventListener('pointerup', endDrag);
    root.addEventListener('pointercancel', endDrag);

    root.addEventListener('click', function (e) {
      e.stopPropagation();
      var menuBtn = e.target && e.target.closest ? e.target.closest('[data-bp-act]') : null;
      if (menuBtn) {
        handleMenuAction(menuBtn.getAttribute('data-bp-act'));
        return;
      }
      if (state.longFired || Date.now() < state.suppressClickUntil) {
        state.longFired = false;
        return;
      }
      handleTap();
    });

    root.addEventListener('dblclick', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu();
    });

    document.addEventListener('click', function (e) {
      if (menu && !menu.hidden && !e.target.closest('#babyPet')) toggleMenu(false);
    });
  }

  function init() {
    if (state.inited) return;
    spaceHome = document.getElementById('spaceHome');
    if (!spaceHome) return;
    state.inited = true;

    root = document.createElement('div');
    root.className = 'baby-pet';
    root.id = 'babyPet';
    root.setAttribute('role', 'button');
    root.setAttribute('tabindex', '0');
    root.setAttribute('aria-label', '小布布，点一下互动，长按或双击打开小菜单');
    root.innerHTML = [
      '<span class="bp-bubble" aria-live="polite"></span>',
      '<div class="bp-menu" hidden role="menu" aria-label="小布布互动">',
      '  <button type="button" data-bp-act="feed">喂食</button>',
      '  <button type="button" data-bp-act="walk">散步</button>',
      '  <button type="button" data-bp-act="sleep">睡觉</button>',
      '  <button type="button" data-bp-act="act">换动作</button>',
      '</div>',
      '<span class="bp-hearts" aria-hidden="true"></span>',
      '<span class="bp-shadow" aria-hidden="true"></span>',
      '<div class="bp-sprite" aria-hidden="true"></div>'
    ].join('');

    spaceHome.appendChild(root);
    sprite = root.querySelector('.bp-sprite');
    bubble = root.querySelector('.bp-bubble');
    hearts = root.querySelector('.bp-hearts');
    menu = root.querySelector('.bp-menu');

    state.pos = loadPos();
    if (state.pos) applyPos();
    if (isNightHour()) state.sleeping = true;
    playAnim('idle', 0);

    bindEvents();
    global.addEventListener('resize', applyPos);
    setInterval(tick, 40);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);

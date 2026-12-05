/* ============================================================
   小布布 · 软萌互动桌宠
   ------------------------------------------------------------
   · 60fps requestAnimationFrame 驱动透明 WebP 序列帧
   · 支持动作队列串联（Combo 连招）、多周循环、平滑物理起伏与自主溜达
   · 支持喂食 / 跳舞 / 散步 / 哄睡 / 换动作 / 拖拽位置记忆
   ============================================================ */
(function (global) {
  'use strict';

  var POS_KEY = 'catfish-baby-pos-v1';
  var MOOD_KEY = 'catfish-baby-mood-v1';

  /* 8 列 × 11 行精灵图基础动作 */
  var ANIMS = {
    idle:  { row: 0, frames: 7, fps: 6,  loop: true },
    walk:  { row: 1, frames: 8, fps: 12, loop: true },
    run:   { row: 2, frames: 8, fps: 14, loop: true },
    wave:  { row: 3, frames: 4, fps: 9,  loop: true },
    jump:  { row: 4, frames: 5, fps: 10, loop: true },
    think: { row: 5, frames: 8, fps: 10, loop: true },
    clap:  { row: 6, frames: 6, fps: 11, loop: true },
    work:  { row: 7, frames: 6, fps: 10, loop: true },
    read:  { row: 8, frames: 6, fps: 10, loop: true },
    spin:  { row: 9, frames: 8, fps: 12, loop: true },
    peek:  { row: 10, frames: 8, fps: 11, loop: true }
  };

  /* 14 种动作与连贯组合 */
  var ACTIONS = [
    { name: 'wave',  seq: [{ anim: 'wave', ms: 1600 }] },
    { name: 'jump',  seq: [{ anim: 'jump', ms: 1600 }] },
    { name: 'clap',  seq: [{ anim: 'clap', ms: 1700 }] },
    { name: 'think', seq: [{ anim: 'think', ms: 1900 }] },
    { name: 'spin',  seq: [{ anim: 'spin', ms: 1600 }] },
    { name: 'peek',  seq: [{ anim: 'peek', ms: 1800 }] },
    { name: 'read',  seq: [{ anim: 'read', ms: 1800 }] },
    { name: 'work',  seq: [{ anim: 'work', ms: 1800 }] },
    { name: 'dance', seq: [{ anim: 'jump', ms: 900 }, { anim: 'clap', ms: 1100 }, { anim: 'spin', ms: 950 }] },
    { name: 'cheer', seq: [{ anim: 'wave', ms: 900 }, { anim: 'jump', ms: 900 }, { anim: 'clap', ms: 1000 }] },
    { name: 'study', seq: [{ anim: 'read', ms: 1100 }, { anim: 'think', ms: 1100 }, { anim: 'work', ms: 1100 }] },
    { name: 'peekaboo', seq: [{ anim: 'peek', ms: 1100 }, { anim: 'spin', ms: 850 }, { anim: 'wave', ms: 900 }] },
    { name: 'dash',  move: 'run', ms: 2200, then: [{ anim: 'jump', ms: 750 }, { anim: 'wave', ms: 850 }] },
    { name: 'stroll', move: 'walk', ms: 2800, then: [{ anim: 'clap', ms: 900 }] }
  ];

  var LINES = {
    tap: [
      '嘿嘿，摸摸头～', '布布在这里！', '抱抱～', '今天也要开心呀',
      '贴贴！', '好喜欢小鱼和小猫', '摇摇晃晃～', '咕噜咕噜',
      '把烦恼统统吹跑！', '布布帮你们攒开心 ♡', '今天有好好吃饭嘛', '哇，被发现啦！'
    ],
    feed: [
      '真好吃！幸福～', '再来一口小零食！', '吃饱饱，元气满满',
      '谢谢投喂 ♡', '嚼嚼嚼，太香啦', '分你一半甜甜的～'
    ],
    dance: [
      '啦啦啦，跳支舞～', '看我的连环动作！', '转个圈圈～',
      '开心到原地起飞！', '布布牌快乐舞步上线'
    ],
    sleep: [
      '晚安呀，做个好梦', '呼…zzZ…', '盖好小被子',
      '梦里也要手牵手哦', '月亮出来啦，布布先眯一会儿'
    ],
    wake: [
      '早安！伸个大懒腰', '睡饱啦，精神百倍！', '新的一天也要贴贴～'
    ],
    walk: [
      '出来散个步～', '溜达溜达看风景', '跑起来咯！',
      '今天微风好舒服呀', '巡逻小窝中～'
    ],
    drag: [
      '飞起来啦～', '晕呼呼…', '轻轻放我下来嘛', '哇！好高呀！'
    ],
    day: [
      '布布会乖乖等你们', '记得多喝温水呀', '想和你们一起去散步',
      '今天有想彼此吗？', '可以去抽一支心动签看看～', '累了就点开番茄钟一起专注吧'
    ],
    night: [
      '夜深了，早点休息哦', '呼……困困', '晚安，小鱼和小猫',
      '记得放下手机早点睡呀', '星星亮起来啦 ✨'
    ]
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
    actionName: 'idle',
    anim: 'idle',
    frame: 0,
    lastFrameAt: 0,
    stepUntil: 0,
    queue: [],
    sleeping: false,
    moving: false,
    moveSpeed: 1.4,
    walkDir: 1,
    actionSeq: 0,
    dragTilt: 0,
    lastLoopAt: 0,
    pet3d: null,
    pet3dMod: null,
    pet3dReady: false,
    lastLine: '',
    nextAutoAt: Date.now() + 26000,
    nextTalkAt: Date.now() + 90000,
    bubbleTimer: 0,
    mood: 80,
    rafId: 0,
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

  function syncClasses() {
    if (!root) return;
    root.className = 'baby-pet' +
      (state.pet3dReady ? ' is-3d' : '') +
      (state.sleeping ? ' is-night' : '') +
      (state.walkDir < 0 ? ' is-flip' : '') +
      (state.actionName && state.actionName !== 'idle' ? ' is-' + state.actionName : '') +
      (state.anim !== 'idle' && state.anim !== state.actionName ? ' is-' + state.anim : '');
  }

  function startStep(step) {
    state.actionSeq += 1;
    if (!step) {
      state.actionName = 'idle';
      state.anim = 'idle';
      state.moving = false;
      state.walkDir = 1;
      state.stepUntil = 0;
      state.frame = 0;
      state.lastFrameAt = performance.now();
      syncClasses();
      applyFrame(0, 0);
      return;
    }
    var animName = step.anim || 'idle';
    if (!ANIMS[animName]) animName = 'idle';
    state.anim = animName;
    state.frame = 0;
    state.lastFrameAt = performance.now();
    state.stepUntil = step.ms ? (performance.now() + step.ms) : 0;
    state.moving = !!step.move;
    state.moveSpeed = step.speed || 1.4;
    if (state.moving && !state.pos && spaceHome) {
      var hr = spaceHome.getBoundingClientRect();
      var pr = root.getBoundingClientRect();
      state.pos = { left: pr.left - hr.left, top: pr.top - hr.top };
    }
    syncClasses();
    applyFrame(ANIMS[animName].row, 0);
  }

  function playAction(actionObj) {
    if (!actionObj) return;
    state.sleeping = false;
    state.actionName = actionObj.name || 'wave';
    var q = [];
    if (actionObj.move) {
      state.walkDir = Math.random() < 0.5 ? 1 : -1;
      q.push({ anim: actionObj.move, move: true, speed: actionObj.move === 'run' ? 2.4 : 1.35, ms: actionObj.ms || 2400 });
      if (actionObj.then) q = q.concat(actionObj.then);
    } else if (actionObj.seq && actionObj.seq.length) {
      state.walkDir = 1;
      q = actionObj.seq.slice();
    }
    state.queue = q;
    startStep(state.queue.shift());
  }

  function playByName(name) {
    for (var i = 0; i < ACTIONS.length; i++) {
      if (ACTIONS[i].name === name) { playAction(ACTIONS[i]); return; }
    }
    playAction(ACTIONS[0]);
  }

  function setSleeping(on) {
    state.sleeping = !!on;
    state.queue = [];
    state.moving = false;
    state.walkDir = 1;
    if (state.sleeping) {
      state.actionName = 'idle';
      state.anim = 'idle';
      state.stepUntil = 0;
      syncClasses();
      applyFrame(0, 0);
    } else {
      playByName('cheer');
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

  /* ---------------- 60fps 主循环 ---------------- */
  function loop(now) {
    state.rafId = global.requestAnimationFrame(loop);
    if (!root || !phaseIsSpace()) return;

    /* 平滑行走/奔跑位移 */
    if (state.moving && state.pos && spaceHome && !state.drag) {
      var hr = spaceHome.getBoundingClientRect();
      var maxL = Math.max(8, hr.width - 96);
      state.pos.left += state.walkDir * state.moveSpeed;
      if (state.pos.left <= 8) { state.pos.left = 8; state.walkDir = 1; syncClasses(); }
      if (state.pos.left >= maxL) { state.pos.left = maxL; state.walkDir = -1; syncClasses(); }
      applyPos();
    }

    /* 当前动作段结束 → 无缝衔接下一段或回待机 */
    if (state.stepUntil && now >= state.stepUntil) {
      if (state.queue.length) {
        startStep(state.queue.shift());
      } else {
        startStep(null);
      }
    }

    var dt = state.lastLoopAt ? Math.min(0.05, Math.max(0.001, (now - state.lastLoopAt) / 1000)) : (1 / 60);
    state.lastLoopAt = now;

    /* 优先用 TRELLIS 3D 实时渲染；未加载完或无 WebGL 时平滑回退 2D 精灵帧 */
    if (state.pet3d && state.pet3dReady) {
      state.pet3d.render(dt);
    } else {
      var cfg = ANIMS[state.anim] || ANIMS.idle;
      var stepMs = 1000 / cfg.fps;
      if (now - state.lastFrameAt >= stepMs) {
        state.lastFrameAt = now;
        state.frame = (state.frame + 1) % cfg.frames;
        applyFrame(cfg.row, state.frame);
      }
    }

    var wallNow = Date.now();
    /* 待机自主小动作（保持生动感，不吵不闹） */
    if (!state.sleeping && state.anim === 'idle' && !state.drag && wallNow >= state.nextAutoAt) {
      state.nextAutoAt = wallNow + rand(22000, 38000);
      if (isNightHour()) {
        setSleeping(true);
      } else {
        playAction(pick(ACTIONS));
      }
    }

    /* 低频随机自言自语 */
    if (wallNow >= state.nextTalkAt && !document.hidden && !state.drag) {
      state.nextTalkAt = wallNow + rand(110000, 210000);
      if (state.sleeping) emitBits('zzz', 2);
      else say(pick(isNightHour() ? LINES.night : LINES.day), 3000);
    }
  }

  /* ---------------- 交互事件 ---------------- */
  function handleTap() {
    toggleMenu(false);
    if (state.pet3d && state.pet3d.pulse) state.pet3d.pulse();
    if (state.sleeping) {
      setSleeping(false);
      emitBits('spark', 3);
      say(pick(LINES.wake), 2600);
      return;
    }
    var act = pick(ACTIONS);
    playAction(act);
    emitBits(Math.random() < 0.35 ? 'spark' : 'heart', 3);
    say(pick(LINES.tap), 2400);
  }

  function handleMenuAction(act) {
    toggleMenu(false);
    if (act === 'feed') {
      state.mood = Math.min(100, state.mood + 10);
      try { global.localStorage.setItem(MOOD_KEY, String(state.mood)); } catch (e) { /* 忽略 */ }
      playByName('cheer');
      emitBits('heart', 4);
      say(pick(LINES.feed), 2600);
    } else if (act === 'dance') {
      playByName('dance');
      emitBits('spark', 4);
      say(pick(LINES.dance), 2600);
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
      playByName(Math.random() < 0.5 ? 'stroll' : 'dash');
      say(pick(LINES.walk), 2200);
    } else if (act === 'act') {
      playAction(pick(ACTIONS));
      emitBits('spark', 3);
    } else if (act === 'inspect') {
      if (state.pet3dMod && state.pet3dMod.openPet3DShowcase) {
        state.pet3dMod.openPet3DShowcase();
      } else {
        say('3D 展示台加载中，稍等一下呀～', 2200);
      }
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
      state.moving = false;
      state.queue = [];
      toggleMenu(false);
      root.classList.remove('is-hold');
      root.classList.add('is-dragging');
      if (state.anim !== 'jump') {
        state.actionName = 'jump';
        state.anim = 'jump';
        state.stepUntil = 0;
        syncClasses();
      }
      var tilt = Math.max(-10, Math.min(10, (e.clientX - d.lx) * 0.7));
      d.lx = e.clientX;
      state.dragTilt = tilt;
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
        startStep(null);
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
      '  <button type="button" data-bp-act="dance">跳舞</button>',
      '  <button type="button" data-bp-act="walk">散步</button>',
      '  <button type="button" data-bp-act="sleep">睡觉</button>',
      '  <button type="button" data-bp-act="act">换动作</button>',
      '  <button type="button" data-bp-act="inspect">3D赏玩</button>',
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
    startStep(null);

    bindEvents();
    global.addEventListener('resize', applyPos);
    state.lastLoopAt = performance.now();
    state.rafId = global.requestAnimationFrame(loop);

    /* 异步挂载 Blender 3D 骨骼与表情桌宠模型（支持降级回退，不阻塞首屏） */
    try {
      var verMeta = document.querySelector('meta[name="app-version"]');
      var verQuery = (verMeta && verMeta.content) ? ('?v=' + encodeURIComponent(verMeta.content.trim())) : '';
      import('./baby-pet-3d.js' + verQuery).then(function (mod) {
        state.pet3dMod = mod;
        return mod.mountPet3D(sprite, function () {
          return {
            anim: state.anim,
            actionName: state.actionName,
            actionSeq: state.actionSeq,
            sleeping: state.sleeping,
            walkDir: state.walkDir,
            dragging: !!(state.drag && state.moved),
            dragTilt: state.dragTilt || 0
          };
        });
      }).then(function (pet3d) {
        state.pet3d = pet3d;
        state.pet3dReady = true;
        syncClasses();
      }).catch(function () { /* 无 WebGL 或离线异常时静默保留 2D 形象 */ });
    } catch (e) { /* 旧浏览器回退 2D */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);

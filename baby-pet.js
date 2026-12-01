/* ============================================================
   小布布 · 软萌互动桌宠（60/120fps 丝滑插值引擎）
   ------------------------------------------------------------
   · 双层透明序列帧柔化过渡（Cross-Fade）+ 往复回弹（Ping-Pong），告别切帧卡顿
   · 基于真实 delta-time 的平滑加减速位移（适配 60Hz/120Hz 屏幕）
   · 连续物理次级动画：柔和呼吸起伏、弹性挤压拉伸、转身缓动与地面投影联动
   · 支持喂食 / 跳舞 / 散步 / 哄睡 / 换动作 / 拖拽位置记忆
   ============================================================ */
(function (global) {
  'use strict';

  var POS_KEY = 'catfish-baby-pos-v1';
  var MOOD_KEY = 'catfish-baby-mood-v1';

  /* 8 列 × 11 行精灵图基础动作：舒缓自然的帧率 + 往复模式消除跳变 */
  var ANIMS = {
    idle:  { row: 0,  frames: 7, fps: 4.2, pingpong: true },
    walk:  { row: 1,  frames: 8, fps: 6.8, pingpong: false },
    run:   { row: 2,  frames: 8, fps: 8.4, pingpong: false },
    wave:  { row: 3,  frames: 4, fps: 5.0, pingpong: true },
    jump:  { row: 4,  frames: 5, fps: 5.8, pingpong: true },
    think: { row: 5,  frames: 8, fps: 4.8, pingpong: true },
    clap:  { row: 6,  frames: 6, fps: 6.0, pingpong: true },
    work:  { row: 7,  frames: 6, fps: 5.2, pingpong: true },
    read:  { row: 8,  frames: 6, fps: 4.6, pingpong: true },
    spin:  { row: 9,  frames: 8, fps: 6.8, pingpong: false },
    peek:  { row: 10, frames: 8, fps: 5.2, pingpong: true }
  };

  /* 14 种动作与柔和连招 */
  var ACTIONS = [
    { name: 'wave',     seq: [{ anim: 'wave',  ms: 2400 }] },
    { name: 'jump',     seq: [{ anim: 'jump',  ms: 2300 }] },
    { name: 'clap',     seq: [{ anim: 'clap',  ms: 2400 }] },
    { name: 'think',    seq: [{ anim: 'think', ms: 2600 }] },
    { name: 'spin',     seq: [{ anim: 'spin',  ms: 2400 }] },
    { name: 'peek',     seq: [{ anim: 'peek',  ms: 2600 }] },
    { name: 'read',     seq: [{ anim: 'read',  ms: 2600 }] },
    { name: 'work',     seq: [{ anim: 'work',  ms: 2600 }] },
    { name: 'dance',    seq: [{ anim: 'jump',  ms: 1500 }, { anim: 'clap',  ms: 1600 }, { anim: 'spin', ms: 1600 }] },
    { name: 'cheer',    seq: [{ anim: 'wave',  ms: 1400 }, { anim: 'jump',  ms: 1500 }, { anim: 'clap', ms: 1500 }] },
    { name: 'study',    seq: [{ anim: 'read',  ms: 1700 }, { anim: 'think', ms: 1700 }, { anim: 'work', ms: 1700 }] },
    { name: 'peekaboo', seq: [{ anim: 'peek',  ms: 1700 }, { anim: 'spin',  ms: 1400 }, { anim: 'wave', ms: 1400 }] },
    { name: 'dash',     move: 'run',  ms: 3000, then: [{ anim: 'jump', ms: 1300 }, { anim: 'wave', ms: 1400 }] },
    { name: 'stroll',   move: 'walk', ms: 3400, then: [{ anim: 'clap', ms: 1400 }] }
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
  var layerA = null;
  var layerB = null;
  var shadow = null;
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
    phase: 0,
    stepUntil: 0,
    queue: [],
    sleeping: false,
    moving: false,
    targetSpeed: 0,
    vx: 0,
    walkDir: 1,
    /* 动作间柔化过渡（Cross-Fade Morph） */
    morph: null,
    curRow: 0,
    curCol: 0,
    /* 连续 60/120fps 物理参数 */
    clock: 0,
    lastLoopAt: 0,
    ty: 0,
    sx: 1,
    sy: 1,
    rot: 0,
    flipScale: 1,
    tapPulse: 0,
    lastLine: '',
    nextAutoAt: Date.now() + 26000,
    nextTalkAt: Date.now() + 90000,
    bubbleTimer: 0,
    mood: 80,
    rafId: 0,
    inited: false
  };

  function rand(min, max) { return min + Math.random() * (max - min); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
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

  function setLayerPos(el, row, col) {
    if (!el) return;
    var x = (col / 7) * 100;
    var y = (row / 10) * 100;
    var pos = x.toFixed(4) + '% ' + y.toFixed(4) + '%';
    if (el._bpPos !== pos) {
      el._bpPos = pos;
      el.style.backgroundPosition = pos;
    }
  }

  function resolvePair(cfg, phase) {
    var n = cfg.frames;
    if (n <= 1) return { a: 0, b: 0, frac: 0 };
    if (cfg.pingpong && n > 2) {
      var span = (n - 1) * 2;
      var p = ((phase % span) + span) % span;
      var i0 = Math.floor(p);
      var i1 = (i0 + 1) % span;
      var colA = i0 < n ? i0 : (span - i0);
      var colB = i1 < n ? i1 : (span - i1);
      return { a: colA, b: colB, frac: p - i0 };
    }
    var q = ((phase % n) + n) % n;
    var k0 = Math.floor(q);
    var k1 = (k0 + 1) % n;
    return { a: k0, b: k1, frac: q - k0 };
  }

  function renderSpriteLayers(now) {
    if (!layerA || !layerB) return;
    var cfg = ANIMS[state.anim] || ANIMS.idle;
    var pair = resolvePair(cfg, state.phase);
    state.curRow = cfg.row;
    state.curCol = pair.a;

    /* 动作切换时的跨行柔化过渡（约 220ms） */
    if (state.morph) {
      var mt = (now - state.morph.startAt) / state.morph.dur;
      if (mt >= 1) {
        state.morph = null;
      } else {
        var mb = smoothstep(0, 1, mt);
        setLayerPos(layerA, state.morph.row, state.morph.col);
        setLayerPos(layerB, cfg.row, pair.a);
        layerA.style.opacity = (1 - mb * 0.65).toFixed(3);
        layerB.style.opacity = mb.toFixed(3);
        return;
      }
    }

    /* 同动作内的相邻帧柔化插值 */
    var blend = smoothstep(0.16, 0.92, pair.frac);
    setLayerPos(layerA, cfg.row, pair.a);
    setLayerPos(layerB, cfg.row, pair.b);
    layerA.style.opacity = (1 - blend * 0.48).toFixed(3);
    layerB.style.opacity = blend.toFixed(3);
  }

  function syncClasses() {
    if (!root) return;
    root.className = 'baby-pet' +
      (state.sleeping ? ' is-night' : '') +
      (state.walkDir < 0 ? ' is-flip' : '') +
      (state.actionName && state.actionName !== 'idle' ? ' is-' + state.actionName : '') +
      (state.anim !== 'idle' && state.anim !== state.actionName ? ' is-' + state.anim : '');
  }

  function beginMorph() {
    state.morph = {
      row: state.curRow,
      col: state.curCol,
      startAt: performance.now(),
      dur: 220
    };
  }

  function startStep(step) {
    beginMorph();
    if (!step) {
      state.actionName = 'idle';
      state.anim = 'idle';
      state.moving = false;
      state.targetSpeed = 0;
      state.walkDir = 1;
      state.stepUntil = 0;
      state.phase = 0;
      syncClasses();
      return;
    }
    var animName = step.anim || 'idle';
    if (!ANIMS[animName]) animName = 'idle';
    state.anim = animName;
    state.phase = 0;
    state.stepUntil = step.ms ? (performance.now() + step.ms) : 0;
    state.moving = !!step.move;
    /* 像素/秒：基于真实时间，告别高刷屏过快问题 */
    state.targetSpeed = step.speed || 54;
    if (state.moving && !state.pos && spaceHome) {
      var hr = spaceHome.getBoundingClientRect();
      var pr = root.getBoundingClientRect();
      state.pos = { left: pr.left - hr.left, top: pr.top - hr.top };
    }
    syncClasses();
  }

  function playAction(actionObj) {
    if (!actionObj) return;
    state.sleeping = false;
    state.actionName = actionObj.name || 'wave';
    var q = [];
    if (actionObj.move) {
      state.walkDir = Math.random() < 0.5 ? 1 : -1;
      q.push({
        anim: actionObj.move,
        move: true,
        speed: actionObj.move === 'run' ? 92 : 52,
        ms: actionObj.ms || 3000
      });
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
    state.targetSpeed = 0;
    state.walkDir = 1;
    if (state.sleeping) {
      beginMorph();
      state.actionName = 'idle';
      state.anim = 'idle';
      state.stepUntil = 0;
      syncClasses();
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
    root.style.left = state.pos.left.toFixed(2) + 'px';
    root.style.top = state.pos.top.toFixed(2) + 'px';
  }

  /* ---------------- 连续物理次级动作（60/120fps） ---------------- */
  function updateBodyPhysics(dt) {
    if (!sprite) return;
    state.clock += dt;
    var t = state.clock;
    var anim = state.anim;

    var targetTy = 0;
    var targetSx = 1;
    var targetSy = 1;
    var targetRot = 0;

    if (state.drag && state.moved) {
      targetTy = -4 + Math.sin(t * 7.5) * 1.6;
      targetSx = 0.97;
      targetSy = 1.04;
    } else if (state.sleeping) {
      var breath = Math.sin(t * 1.45);
      targetTy = -0.8 * (breath * 0.5 + 0.5);
      targetSy = 1 + breath * 0.028;
      targetSx = 1 - breath * 0.018;
      targetRot = Math.sin(t * 0.72) * 0.9;
    } else if (anim === 'jump') {
      var hop = Math.sin(t * 5.2);
      var lift = Math.max(0, hop);
      targetTy = -lift * 10.5 + (hop < 0 ? 1.5 : 0);
      targetSy = 1 + (hop > 0 ? lift * 0.065 : hop * 0.06);
      targetSx = 1 / Math.sqrt(targetSy);
      targetRot = Math.cos(t * 2.6) * 2.2;
    } else if (anim === 'walk' || anim === 'run') {
      var freq = anim === 'run' ? 9.5 : 6.4;
      var stride = Math.abs(Math.sin(t * freq));
      var speedRatio = Math.min(1, Math.abs(state.vx) / (anim === 'run' ? 92 : 52));
      targetTy = -stride * (anim === 'run' ? 6.2 : 3.4) * speedRatio;
      targetSy = 1 + (stride - 0.4) * 0.055 * speedRatio;
      targetSx = 1 - (stride - 0.4) * 0.035 * speedRatio;
      targetRot = (state.vx >= 0 ? 1 : -1) * (anim === 'run' ? 4.2 : 2.2) * speedRatio;
    } else if (anim === 'wave' || anim === 'clap') {
      var sway = Math.sin(t * 4.2);
      targetTy = -Math.abs(sway) * 2.6;
      targetRot = sway * 3.0;
      targetSy = 1 + Math.abs(sway) * 0.03;
      targetSx = 1 - Math.abs(sway) * 0.018;
    } else if (anim === 'spin') {
      var w = Math.sin(t * 5.5);
      targetTy = -3.0 - Math.abs(w) * 3.0;
      targetSy = 1 + w * 0.04;
      targetSx = 1 - w * 0.025;
      targetRot = w * 3.8;
    } else if (anim === 'peek') {
      var pk = Math.sin(t * 3.4);
      targetTy = pk * 1.8;
      targetRot = pk * 3.5;
      targetSy = 1 - pk * 0.025;
      targetSx = 1 + pk * 0.02;
    } else {
      /* idle / read / think / work：柔和呼吸 */
      var b = Math.sin(t * 2.3);
      targetTy = -1.2 * (b * 0.5 + 0.5);
      targetSy = 1 + b * 0.022;
      targetSx = 1 - b * 0.014;
      targetRot = Math.sin(t * 1.15) * 1.1;
    }

    /* 轻触回弹脉冲（软糯手感） */
    if (state.tapPulse > 0.005) {
      state.tapPulse *= Math.pow(0.06, dt);
      var pWave = Math.sin(state.tapPulse * 14) * state.tapPulse;
      targetSy += pWave * 0.10;
      targetSx -= pWave * 0.07;
      targetTy -= Math.max(0, pWave) * 4;
    } else {
      state.tapPulse = 0;
    }

    /* 帧率无关指数平滑 */
    var smooth = 1 - Math.exp(-11 * dt);
    var flipSmooth = 1 - Math.exp(-13 * dt);
    state.ty = lerp(state.ty, targetTy, smooth);
    state.sx = lerp(state.sx, targetSx, smooth);
    state.sy = lerp(state.sy, targetSy, smooth);
    state.rot = lerp(state.rot, targetRot, smooth);
    state.flipScale = lerp(state.flipScale, state.walkDir < 0 ? -1 : 1, flipSmooth);

    /* 避免转身穿过 0 时缩成一条细线 */
    var drawFlip = Math.abs(state.flipScale) < 0.14 ? (state.flipScale < 0 ? -0.14 : 0.14) : state.flipScale;
    sprite.style.transform =
      'translate3d(0,' + state.ty.toFixed(2) + 'px,0) ' +
      'rotate(' + state.rot.toFixed(2) + 'deg) ' +
      'scale(' + (drawFlip * state.sx).toFixed(4) + ',' + state.sy.toFixed(4) + ')';

    if (shadow && !(state.drag && state.moved)) {
      var liftRatio = clamp(-state.ty / 14, 0, 1);
      var shScale = 1 - liftRatio * 0.24;
      var shAlpha = 1 - liftRatio * 0.36;
      shadow.style.transform = 'translateX(-50%) scale(' + shScale.toFixed(3) + ')';
      shadow.style.opacity = shAlpha.toFixed(3);
    }
  }

  /* ---------------- 60/120fps 主循环 ---------------- */
  function loop(now) {
    state.rafId = global.requestAnimationFrame(loop);
    if (!root || !phaseIsSpace()) {
      state.lastLoopAt = now;
      return;
    }

    var dt = state.lastLoopAt ? clamp((now - state.lastLoopAt) / 1000, 0.001, 0.05) : (1 / 60);
    state.lastLoopAt = now;

    /* 真实时间加减速行走/奔跑（丝滑起步、轻柔转向、缓停） */
    if (state.pos && spaceHome && !state.drag) {
      var desiredVx = state.moving ? (state.walkDir * state.targetSpeed) : 0;
      var accel = state.moving ? 220 : 280;
      var maxDelta = accel * dt;
      if (Math.abs(desiredVx - state.vx) <= maxDelta) state.vx = desiredVx;
      else state.vx += (desiredVx > state.vx ? maxDelta : -maxDelta);

      if (Math.abs(state.vx) > 0.5) {
        var hr = spaceHome.getBoundingClientRect();
        var maxL = Math.max(8, hr.width - 96);
        state.pos.left += state.vx * dt;
        if (state.pos.left <= 8) {
          state.pos.left = 8;
          state.walkDir = 1;
          state.vx = Math.abs(state.vx) * 0.35;
          syncClasses();
        } else if (state.pos.left >= maxL) {
          state.pos.left = maxL;
          state.walkDir = -1;
          state.vx = -Math.abs(state.vx) * 0.35;
          syncClasses();
        }
        applyPos();
      }
    }

    /* 当前动作段结束 → 柔化衔接下一段或回待机 */
    if (state.stepUntil && now >= state.stepUntil) {
      if (state.queue.length) {
        startStep(state.queue.shift());
      } else {
        startStep(null);
      }
    }

    /* 连续推进精灵相位 & 双层柔化插值渲染 */
    var cfg = ANIMS[state.anim] || ANIMS.idle;
    var speedFactor = state.sleeping ? 0.58 : 1;
    state.phase += dt * cfg.fps * speedFactor;
    renderSpriteLayers(now);
    updateBodyPhysics(dt);

    var wallNow = Date.now();
    /* 待机自主小动作 */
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
    state.tapPulse = 1;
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
    state.tapPulse = 0.85;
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
      state.targetSpeed = 0;
      state.vx = 0;
      state.queue = [];
      toggleMenu(false);
      root.classList.remove('is-hold');
      root.classList.add('is-dragging');
      if (state.anim !== 'jump') {
        beginMorph();
        state.actionName = 'jump';
        state.anim = 'jump';
        state.stepUntil = 0;
        syncClasses();
      }
      var tilt = clamp((e.clientX - d.lx) * 0.55, -10, 10);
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
      if (shadow) {
        shadow.style.transform = '';
        shadow.style.opacity = '';
      }
      if (state.moved) {
        state.suppressClickUntil = Date.now() + 300;
        state.tapPulse = 0.7;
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
      '</div>',
      '<span class="bp-hearts" aria-hidden="true"></span>',
      '<span class="bp-shadow" aria-hidden="true"></span>',
      '<div class="bp-sprite" aria-hidden="true">',
      '  <span class="bp-layer bp-layer-a"></span>',
      '  <span class="bp-layer bp-layer-b"></span>',
      '</div>'
    ].join('');

    spaceHome.appendChild(root);
    sprite = root.querySelector('.bp-sprite');
    layerA = root.querySelector('.bp-layer-a');
    layerB = root.querySelector('.bp-layer-b');
    shadow = root.querySelector('.bp-shadow');
    bubble = root.querySelector('.bp-bubble');
    hearts = root.querySelector('.bp-hearts');
    menu = root.querySelector('.bp-menu');

    state.pos = loadPos();
    if (state.pos) applyPos();
    if (isNightHour()) state.sleeping = true;
    startStep(null);
    state.morph = null;
    renderSpriteLayers(performance.now());

    bindEvents();
    global.addEventListener('resize', applyPos);
    state.lastLoopAt = performance.now();
    state.rafId = global.requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);

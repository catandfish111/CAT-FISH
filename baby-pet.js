/* ============================================================
   小布布 & 小一二 · 双熊 3D 互动桌宠系统
   ------------------------------------------------------------
   · 双独立可拖拽 3D 宠物：
     - 小布布 (#babyPet, data-pet="bubu", localStorage: catfish-baby-pos-v1)
       7 套专属动画：Idle / Walk / Wave / Jump / Dance / Think / Sleep
     - 小一二 (#babyPetYier, data-pet="yier", localStorage: catfish-yier-pos-v1)
       8 套专属动画：Idle / Walk / Sleep + 5 套独家动作 Twirl / Hula / Pout / Bounce / Shy
   · 拖拽靠近触发双熊联动模式 (#babyPetDuo, assets/pet/duo-bears-3d.glb)：
     - 拖拽接近阈值（桌面 <=138px / 窄屏 <=112px）亮起磁吸贴贴光晕与气泡提示
     - 松手进入双熊模式，暂停两只单熊 WebGL 渲染节省 GPU，无缝播放 5 套联动动画：
       Duo_Nuzzle / Duo_Hug / Duo_HeadPat / Duo_HandHold / Duo_Dance
     - 双熊模式点击轮播 5 套互动；按住左半（布布）或右半（一二）拖动 >12px 即可拆回单熊拖拽
   · 遵循无障碍规范：键盘方向键移动、菜单一键贴贴/分开、实时播报区与原生 <dialog> 3D 展示台
   ============================================================ */
(function (global) {
  'use strict';

  /* 8 列 × 11 行布布 2D 兜底精灵帧（无 WebGL 时平滑降级） */
  var BUBU_ANIMS_2D = {
    idle:  { row: 0, frames: 7, fps: 6 },
    walk:  { row: 1, frames: 8, fps: 12 },
    run:   { row: 2, frames: 8, fps: 14 },
    wave:  { row: 3, frames: 4, fps: 9 },
    jump:  { row: 4, frames: 5, fps: 10 },
    think: { row: 5, frames: 8, fps: 10 },
    clap:  { row: 6, frames: 6, fps: 11 },
    work:  { row: 7, frames: 6, fps: 10 },
    read:  { row: 8, frames: 6, fps: 10 },
    spin:  { row: 9, frames: 8, fps: 12 },
    peek:  { row: 10, frames: 8, fps: 11 }
  };

  /* 小布布专属单熊动作集 */
  var BUBU_ACTIONS = [
    { name: 'wave',   seq: [{ anim: 'wave', ms: 1650 }], lineKey: 'tap' },
    { name: 'jump',   seq: [{ anim: 'jump', ms: 1600 }], lineKey: 'tap' },
    { name: 'dance',  seq: [{ anim: 'dance', ms: 2000 }], lineKey: 'dance' },
    { name: 'think',  seq: [{ anim: 'think', ms: 1900 }], lineKey: 'think' },
    { name: 'spin',   seq: [{ anim: 'spin', ms: 1650 }], lineKey: 'dance' },
    { name: 'cheer',  seq: [{ anim: 'wave', ms: 900 }, { anim: 'jump', ms: 900 }, { anim: 'dance', ms: 1000 }], lineKey: 'tap' },
    { name: 'stroll', move: 'walk', ms: 2400, then: [{ anim: 'wave', ms: 900 }], lineKey: 'walk' },
    { name: 'dash',   move: 'run',  ms: 1900, then: [{ anim: 'jump', ms: 800 }], lineKey: 'walk' }
  ];

  /* 小一二专属单熊动作集（严格对应一二独家 5 动作 + 元气散步） */
  var YIER_ACTIONS = [
    { name: 'twirl',  seq: [{ anim: 'twirl', ms: 2100 }], lineKey: 'twirl' },
    { name: 'hula',   seq: [{ anim: 'hula', ms: 2200 }], lineKey: 'hula' },
    { name: 'pout',   seq: [{ anim: 'pout', ms: 2250 }], lineKey: 'pout' },
    { name: 'bounce', seq: [{ anim: 'bounce', ms: 1900 }], lineKey: 'bounce' },
    { name: 'shy',    seq: [{ anim: 'shy', ms: 2400 }], lineKey: 'shy' },
    { name: 'stroll', move: 'walk', ms: 2200, then: [{ anim: 'twirl', ms: 1350 }], lineKey: 'walk' },
    { name: 'cheer',  seq: [{ anim: 'bounce', ms: 1200 }, { anim: 'twirl', ms: 1600 }], lineKey: 'bounce' }
  ];

  /* 5 套锁定双熊同步互动动画（顺序轮播） */
  var DUO_CLIPS = [
    {
      clip: 'Duo_Nuzzle',
      label: '贴贴蹭脸',
      lines: [
        '布布♡一二 脸贴脸蹭蹭～',
        '软乎乎贴贴，全世界最甜！',
        '蹭一蹭，把今天的好运贴给你 ♡'
      ]
    },
    {
      clip: 'Duo_Hug',
      label: '暖暖拥抱',
      lines: [
        '给你一个大大的暖暖拥抱！',
        '抱紧不放手，一直在一起 ♡',
        '靠在怀里好安心呀～'
      ]
    },
    {
      clip: 'Duo_HeadPat',
      label: '摸摸头',
      lines: [
        '乖乖摸摸头，一二最棒啦～',
        '被布布摸头好开心呀！',
        '拍拍小脑袋，烦恼全飞走 ✨'
      ]
    },
    {
      clip: 'Duo_HandHold',
      label: '牵手晃晃',
      lines: [
        '手牵手晃一晃，一起去散步～',
        '牵住就不许松开哦 ♡',
        '摇摇晃晃的小手最合拍！'
      ]
    },
    {
      clip: 'Duo_Dance',
      label: '双熊同步舞',
      lines: [
        '双熊同步舞步全开！啦啦啦～',
        '布布一二默契满分 ✨',
        '一起跳支快乐小双人舞吧！'
      ]
    }
  ];

  var BUBU_LINES = {
    tap: [
      '嘿嘿，摸摸头～', '布布在这里！', '抱抱～', '今天也要开心呀',
      '好喜欢小鱼和小猫', '把烦恼统统吹跑！', '布布帮你们攒开心 ♡', '哇，被发现啦！'
    ],
    think: [
      '唔…今天吃什么好呢？', '布布在认真思考大事～', '歪头想想，小鱼和小猫在干嘛呢'
    ],
    feed: [
      '真好吃！幸福～', '再来一口小零食！', '吃饱饱，元气满满',
      '谢谢投喂 ♡', '嚼嚼嚼，太香啦', '分你一半甜甜的～'
    ],
    dance: [
      '啦啦啦，跳支舞～', '看我的布布快乐舞步！', '转个圈圈～', '开心到原地起飞！'
    ],
    sleep: [
      '晚安呀，做个好梦', '呼…zzZ…', '盖好小被子', '月亮出来啦，布布先眯一会儿'
    ],
    wake: [
      '早安！伸个大懒腰', '睡饱啦，精神百倍！', '新的一天也要开心～'
    ],
    walk: [
      '出来散个步～', '溜达溜达看风景', '今天微风好舒服呀', '巡逻小窝中～'
    ],
    drag: [
      '飞起来啦～', '晕呼呼…', '轻轻放我下来嘛', '哇！好高呀！'
    ],
    separate: [
      '先各自溜达一会儿呀～', '布布在这里等你再拉我贴贴！', '待会儿再去找一二玩～'
    ],
    day: [
      '布布会乖乖等你们', '记得多喝温水呀', '想和你们一起去散步',
      '拖我靠近一二就能贴贴哦 ♡', '可以去抽一支心动签看看～'
    ],
    night: [
      '夜深了，早点休息哦', '呼……困困', '晚安，小鱼和小猫', '星星亮起来啦 ✨'
    ]
  };

  var YIER_LINES = {
    tap: [
      '一二来报到啦！', '啾咪～今天也是元气满满！', '小蝴蝶结正不正呀？',
      '嘻嘻，点我干嘛呀～', '一二最喜欢你们啦 ♡', '要不要看我转个圈圈？'
    ],
    twirl: [
      '转个开心圈圈！', '一二优雅转体 360° ✨', '嘿咻～小蝴蝶结飞起来啦！'
    ],
    hula: [
      '扭扭草裙舞上线～', '一二牌摇摆舞步来啦！', '左右扭一扭，烦恼通通甩掉～'
    ],
    pout: [
      '哼！快哄哄一二嘛！', '气鼓鼓跺脚脚！', '不理你三秒钟…好啦两秒！'
    ],
    bounce: [
      '蹦蹦跳跳最开心啦！', '一二元气满格起飞～', '哒哒哒，今天也要蹦高高！'
    ],
    shy: [
      '哎呀，被夸得脸红红啦…', '偷偷看你们一眼 ♡', '人家有点小害羞嘛～'
    ],
    sleep: [
      '呼噜呼噜…一二困啦', '盖好奶油小被子 zzZ', '梦里也要和布布吃草莓蛋糕～'
    ],
    wake: [
      '一二满血复活！', '早安早安！今天也要蹦蹦跳跳～', '睡醒啦，快陪我玩！'
    ],
    walk: [
      '一二元气巡逻中～', '哒哒哒出来散步啦！', '踩着小碎步看风景～'
    ],
    drag: [
      '呀！被拎起来啦～', '一二要起飞咯！', '轻点轻点，蝴蝶结要歪啦～', '拖我去找布布贴贴嘛 ♡'
    ],
    separate: [
      '哼，那我先自己跳会儿舞！', '一二在这边等你再拉我贴贴哦～', '各自玩一会儿也不错嘛！'
    ],
    day: [
      '一二偷偷记着你们的纪念日呢', '把我拖到布布身边试试看 ♡', '今天也要甜度满分呀！',
      '想看草裙舞就点我一下吧～', '累了就摸摸一二充充电 ✨'
    ],
    night: [
      '星星眨眼睛啦，早点睡哦', '一二揉揉眼睛困困了…', '晚安呀，好梦甜甜 ♡'
    ]
  };

  var spaceHome = null;
  var liveRegion = null;
  var liveClearTimer = 0;
  var pet3dMod = null;
  var mode = 'solo'; /* 'solo' | 'duo' */
  var activeDrag = null;
  var rafId = 0;
  var lastLoopAt = 0;
  var inited = false;

  var pets = {};
  var duo = {
    id: 'duo',
    root: null,
    sprite: null,
    bubble: null,
    hearts: null,
    menu: null,
    pos: null,
    clipIndex: 0,
    clip: DUO_CLIPS[0].clip,
    hasPairedOnce: false,
    actionSeq: 0,
    bubbleTimer: 0,
    longTimer: 0,
    longFired: false,
    suppressClickUntil: 0,
    lastLine: '',
    pet3d: null,
    pet3dReady: false,
    mounting: false
  };

  function rand(min, max) { return min + Math.random() * (max - min); }
  function isNightHour() { var h = new Date().getHours(); return h >= 22 || h < 6; }
  function phaseIsSpace() {
    var app = document.getElementById('app');
    return !app || app.dataset.phase === 'space';
  }
  function getProximityThreshold() {
    var w = spaceHome ? spaceHome.getBoundingClientRect().width : global.innerWidth;
    return w <= 520 ? 112 : 138;
  }

  function pickLine(entity, list) {
    if (!list || !list.length) return '';
    if (list.length === 1) {
      entity.lastLine = list[0];
      return list[0];
    }
    var line = list[Math.floor(Math.random() * list.length)];
    for (var tries = 0; tries < 4 && line === entity.lastLine; tries += 1) {
      line = list[Math.floor(Math.random() * list.length)];
    }
    entity.lastLine = line;
    return line;
  }

  function pickAction(pet) {
    var list = pet.actions;
    if (!list.length) return null;
    var act = list[Math.floor(Math.random() * list.length)];
    for (var tries = 0; tries < 4 && act.name === pet.lastPickedAction; tries += 1) {
      act = list[Math.floor(Math.random() * list.length)];
    }
    pet.lastPickedAction = act.name;
    return act;
  }

  function announce(text) {
    if (!liveRegion || !text) return;
    liveRegion.textContent = '';
    clearTimeout(liveClearTimer);
    setTimeout(function () {
      if (liveRegion) liveRegion.textContent = text;
    }, 20);
    liveClearTimer = setTimeout(function () {
      if (liveRegion) liveRegion.textContent = '';
    }, 1800);
  }

  function getSoloDimensions() {
    var narrow = global.innerWidth <= 380;
    return { w: narrow ? 76 : 88, h: narrow ? 88 : 102 };
  }

  function getDuoDimensions() {
    var narrow = global.innerWidth <= 420;
    return { w: narrow ? 152 : 176, h: narrow ? 102 : 114 };
  }

  function getSpaceRect() {
    return spaceHome ? spaceHome.getBoundingClientRect() : { left: 0, top: 0, width: global.innerWidth, height: global.innerHeight };
  }

  function clampPosInSpace(left, top, width, height) {
    var hr = getSpaceRect();
    var maxL = Math.max(8, hr.width - width - 8);
    var maxT = Math.max(8, hr.height - height - 72);
    return {
      left: Math.max(8, Math.min(maxL, left)),
      top: Math.max(8, Math.min(maxT, top))
    };
  }

  function getEntityRectInSpace(entity) {
    var hr = getSpaceRect();
    var r = entity.root ? entity.root.getBoundingClientRect() : null;
    var fallback = entity.id === 'duo' ? getDuoDimensions() : getSoloDimensions();
    if (r && r.width > 0 && r.height > 0) {
      var l = r.left - hr.left;
      var t = r.top - hr.top;
      return { left: l, top: t, width: r.width, height: r.height, cx: l + r.width * 0.5, cy: t + r.height * 0.5 };
    }
    var p = entity.pos || { left: 16, top: Math.max(8, hr.height - fallback.h - 148) };
    return { left: p.left, top: p.top, width: fallback.w, height: fallback.h, cx: p.left + fallback.w * 0.5, cy: p.top + fallback.h * 0.5 };
  }

  function getDistanceBetweenPets() {
    var a = getEntityRectInSpace(pets.bubu);
    var b = getEntityRectInSpace(pets.yier);
    return Math.hypot(a.cx - b.cx, a.cy - b.cy);
  }

  /* ---------------- 位置持久化与边缘防裁切 ---------------- */
  function loadPos(posKey) {
    try {
      var raw = global.localStorage.getItem(posKey);
      if (!raw) return null;
      var p = JSON.parse(raw);
      return (p && typeof p.left === 'number' && typeof p.top === 'number') ? p : null;
    } catch (e) { return null; }
  }

  function savePos(pet) {
    if (!pet || !pet.pos) return;
    try { global.localStorage.setItem(pet.posKey, JSON.stringify(pet.pos)); } catch (e) { /* 忽略 */ }
  }

  function applyEntityPos(entity) {
    if (!entity || !entity.root || !spaceHome || !entity.pos) return;
    var fallback = entity.id === 'duo' ? getDuoDimensions() : getSoloDimensions();
    var r = entity.root.getBoundingClientRect();
    var w = (r && r.width > 0) ? r.width : fallback.w;
    var h = (r && r.height > 0) ? r.height : fallback.h;
    entity.pos = clampPosInSpace(entity.pos.left, entity.pos.top, w, h);
    entity.root.style.right = 'auto';
    entity.root.style.bottom = 'auto';
    entity.root.style.left = entity.pos.left + 'px';
    entity.root.style.top = entity.pos.top + 'px';
  }

  function computeFloatingShift(entity, halfWidth) {
    if (!entity || !entity.root || !spaceHome) return 0;
    var hr = getSpaceRect();
    var er = getEntityRectInSpace(entity);
    var pad = 10;
    var minCx = pad + halfWidth;
    var maxCx = Math.max(minCx, hr.width - pad - halfWidth);
    if (er.cx < minCx) return Math.round(minCx - er.cx);
    if (er.cx > maxCx) return Math.round(maxCx - er.cx);
    return 0;
  }

  function ensureInitialSeparation() {
    if (!spaceHome || !pets.bubu || !pets.yier) return;
    /* 若用户历史仅保存过布布且恰好落在右侧一二默认位置附近，首次自动把未保存的一二挪至对面一侧 */
    if (!pets.yier.pos && pets.bubu.pos) {
      var dist = getDistanceBetweenPets();
      if (dist <= getProximityThreshold() + 28) {
        var hr = getSpaceRect();
        var dims = getSoloDimensions();
        var br = getEntityRectInSpace(pets.bubu);
        var targetLeft = br.cx > hr.width * 0.5
          ? Math.max(12, hr.width * 0.14)
          : Math.min(hr.width - dims.w - 12, hr.width * 0.86 - dims.w);
        pets.yier.pos = clampPosInSpace(targetLeft, br.top, dims.w, dims.h);
        applyEntityPos(pets.yier);
      }
    }
  }

  /* ---------------- 视觉类、气泡、粒子与菜单 ---------------- */
  function applyBubu2DFrame(pet, row, col) {
    if (pet.id !== 'bubu' || !pet.sprite) return;
    var x = (col / 7) * 100;
    var y = (row / 10) * 100;
    pet.sprite.style.backgroundPosition = x.toFixed(4) + '% ' + y.toFixed(4) + '%';
  }

  function syncSoloClasses(pet) {
    if (!pet || !pet.root) return;
    var isDrag = !!(activeDrag && activeDrag.kind === 'solo' && activeDrag.pet === pet && activeDrag.moved);
    var isHold = pet.root.classList.contains('is-hold');
    var isNear = pet.root.classList.contains('is-near-partner');
    var isMenuOpen = !!(pet.menu && !pet.menu.hidden);
    pet.root.className = 'baby-pet baby-pet-' + pet.id +
      (pet.pet3dReady ? ' is-3d' : '') +
      (pet.sleeping ? ' is-night' : '') +
      (pet.walkDir < 0 ? ' is-flip' : '') +
      (pet.actionName && pet.actionName !== 'idle' ? ' is-' + pet.actionName : '') +
      (pet.anim !== 'idle' && pet.anim !== pet.actionName ? ' is-' + pet.anim : '') +
      (isHold ? ' is-hold' : '') +
      (isDrag ? ' is-dragging' : '') +
      (isNear ? ' is-near-partner' : '') +
      (isMenuOpen ? ' is-menu-open' : '') +
      (mode === 'duo' ? ' is-in-duo' : '');
  }

  function syncDuoClasses() {
    if (!duo.root) return;
    var isHold = duo.root.classList.contains('is-hold');
    var isMenuOpen = !!(duo.menu && !duo.menu.hidden);
    duo.root.className = 'baby-pet baby-pet-duo' +
      (duo.pet3dReady ? ' is-3d' : '') +
      (isHold ? ' is-hold' : '') +
      (isMenuOpen ? ' is-menu-open' : '');
  }

  function emitBits(entity, kind, count) {
    if (!entity || !entity.hearts) return;
    var n = count || 2;
    for (var i = 0; i < n; i += 1) {
      var el = document.createElement('i');
      var cls = kind === 'zzz' ? 'is-zzz'
        : (kind === 'spark' ? 'is-spark'
        : (kind === 'twin' ? (i % 2 === 0 ? 'is-heart' : 'is-heart-sky') : 'is-heart'));
      el.className = 'bp-bit ' + cls;
      el.textContent = kind === 'zzz' ? 'z'
        : (kind === 'spark' ? '✦'
        : (kind === 'twin' ? (i % 2 === 0 ? '♡' : '♥') : '♡'));
      el.style.left = Math.round(rand(entity.id === 'duo' ? 18 : 22, entity.id === 'duo' ? 82 : 70)) + '%';
      el.style.animationDelay = (i * 0.13) + 's';
      entity.hearts.appendChild(el);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1450);
      })(el);
    }
  }

  function say(entity, text, hold, isHint) {
    if (!entity || !entity.bubble || !text) return;
    entity.bubble.textContent = text;
    entity.bubble.classList.toggle('is-hint', !!isHint);
    var shift = computeFloatingShift(entity, entity.id === 'duo' ? 105 : 88);
    entity.bubble.style.setProperty('--bp-bubble-shift', shift + 'px');
    entity.bubble.classList.add('is-on');
    clearTimeout(entity.bubbleTimer);
    if (hold !== 0) {
      entity.bubbleTimer = setTimeout(function () {
        if (entity.bubble) {
          entity.bubble.classList.remove('is-on', 'is-hint');
        }
      }, hold || 2800);
    }
  }

  function hideBubble(entity) {
    if (!entity || !entity.bubble) return;
    clearTimeout(entity.bubbleTimer);
    entity.bubble.classList.remove('is-on', 'is-hint');
  }

  function closeAllMenus(exceptEntity) {
    [pets.bubu, pets.yier, duo].forEach(function (ent) {
      if (!ent || !ent.menu || ent === exceptEntity) return;
      if (!ent.menu.hidden) {
        ent.menu.hidden = true;
        if (ent.id === 'duo') syncDuoClasses();
        else syncSoloClasses(ent);
      }
    });
  }

  function toggleMenu(entity, show) {
    if (!entity || !entity.menu) return;
    var next = (typeof show === 'boolean') ? show : entity.menu.hidden;
    if (next) closeAllMenus(entity);
    entity.menu.hidden = !next;
    if (next) {
      var shift = computeFloatingShift(entity, 126);
      entity.menu.style.setProperty('--bp-menu-shift', shift + 'px');
    }
    if (entity.id === 'duo') syncDuoClasses();
    else syncSoloClasses(entity);
  }

  /* ---------------- 单熊动作状态机 ---------------- */
  function startStep(pet, step) {
    pet.actionSeq += 1;
    if (!step) {
      pet.actionName = 'idle';
      pet.anim = 'idle';
      pet.moving = false;
      pet.walkDir = 1;
      pet.stepUntil = 0;
      pet.frame = 0;
      pet.lastFrameAt = performance.now();
      syncSoloClasses(pet);
      applyBubu2DFrame(pet, 0, 0);
      return;
    }
    var animName = step.anim || 'idle';
    pet.anim = animName;
    pet.frame = 0;
    pet.lastFrameAt = performance.now();
    pet.stepUntil = step.ms ? (performance.now() + step.ms) : 0;
    pet.moving = !!step.move;
    pet.moveSpeed = step.speed || 1.35;
    if (pet.moving && !pet.pos && spaceHome) {
      var er = getEntityRectInSpace(pet);
      pet.pos = { left: er.left, top: er.top };
    }
    syncSoloClasses(pet);
    if (pet.id === 'bubu' && BUBU_ANIMS_2D[animName]) {
      applyBubu2DFrame(pet, BUBU_ANIMS_2D[animName].row, 0);
    }
  }

  function playAction(pet, actionObj) {
    if (!pet || !actionObj) return;
    pet.sleeping = false;
    pet.actionName = actionObj.name || 'idle';
    var q = [];
    if (actionObj.move) {
      pet.walkDir = Math.random() < 0.5 ? 1 : -1;
      q.push({ anim: actionObj.move, move: true, speed: actionObj.move === 'run' ? 2.3 : 1.32, ms: actionObj.ms || 2200 });
      if (actionObj.then) q = q.concat(actionObj.then);
    } else if (actionObj.seq && actionObj.seq.length) {
      pet.walkDir = 1;
      q = actionObj.seq.slice();
    }
    pet.queue = q;
    startStep(pet, pet.queue.shift());
  }

  function playByName(pet, name) {
    for (var i = 0; i < pet.actions.length; i += 1) {
      if (pet.actions[i].name === name) {
        playAction(pet, pet.actions[i]);
        return pet.actions[i];
      }
    }
    playAction(pet, pet.actions[0]);
    return pet.actions[0];
  }

  function setSleeping(pet, on) {
    pet.sleeping = !!on;
    pet.queue = [];
    pet.moving = false;
    pet.walkDir = 1;
    if (pet.sleeping) {
      pet.actionName = 'idle';
      pet.anim = 'idle';
      pet.stepUntil = 0;
      syncSoloClasses(pet);
      applyBubu2DFrame(pet, 0, 0);
    } else {
      playByName(pet, 'cheer');
    }
  }

  /* ---------------- 双熊联动模式切换 ---------------- */
  function ensureDuoMounted() {
    if (duo.pet3d || duo.mounting || !pet3dMod || !duo.sprite) return;
    duo.mounting = true;
    pet3dMod.mountPet3D(duo.sprite, function () {
      return {
        duoClip: duo.clip,
        actionSeq: duo.actionSeq
      };
    }, { petId: 'duo' }).then(function (inst) {
      duo.pet3d = inst;
      duo.pet3dReady = true;
      duo.mounting = false;
      syncDuoClasses();
    }).catch(function () {
      duo.mounting = false;
    });
  }

  function playDuoClipByIndex(idx, showLine) {
    var safeIdx = ((idx % DUO_CLIPS.length) + DUO_CLIPS.length) % DUO_CLIPS.length;
    duo.clipIndex = safeIdx;
    var item = DUO_CLIPS[safeIdx];
    duo.clip = item.clip;
    duo.actionSeq += 1;
    if (duo.pet3d && duo.pet3d.pulse) duo.pet3d.pulse();
    emitBits(duo, 'twin', 4);
    if (showLine !== false) {
      say(duo, pickLine(duo, item.lines), 2900);
    }
  }

  function enterDuoMode(midX, midY, preferredIndex) {
    if (!spaceHome || !duo.root) return;
    closeAllMenus();
    clearProximityVisuals();

    /* 停止两只单熊动作与睡眠状态，并隐藏以暂停其 WebGL 渲染节省 GPU */
    [pets.bubu, pets.yier].forEach(function (pet) {
      pet.sleeping = false;
      pet.queue = [];
      pet.moving = false;
      hideBubble(pet);
      startStep(pet, null);
      pet.root.hidden = true;
    });

    mode = 'duo';
    syncSoloClasses(pets.bubu);
    syncSoloClasses(pets.yier);

    var duoDims = getDuoDimensions();
    duo.pos = clampPosInSpace(midX - duoDims.w * 0.5, midY - duoDims.h * 0.5, duoDims.w, duoDims.h);
    duo.root.hidden = false;
    applyEntityPos(duo);
    syncDuoClasses();

    /* 同步更新双熊左右基准锚点位置（方便后续拆回单熊时不跳变） */
    var soloDims = getSoloDimensions();
    var duoCenterX = duo.pos.left + duoDims.w * 0.5;
    var duoCenterY = duo.pos.top + duoDims.h * 0.5;
    pets.bubu.pos = clampPosInSpace(duoCenterX - soloDims.w, duoCenterY - soloDims.h * 0.5, soloDims.w, soloDims.h);
    pets.yier.pos = clampPosInSpace(duoCenterX, duoCenterY - soloDims.h * 0.5, soloDims.w, soloDims.h);

    ensureDuoMounted();

    var nextIdx;
    if (typeof preferredIndex === 'number') {
      nextIdx = preferredIndex;
    } else if (!duo.hasPairedOnce) {
      nextIdx = 0; /* 首次靠近贴贴默认播放 Duo_Nuzzle */
    } else {
      nextIdx = (duo.clipIndex + 1) % DUO_CLIPS.length;
    }
    duo.hasPairedOnce = true;
    playDuoClipByIndex(nextIdx, true);
    announce('小布布和小一二贴贴啦，进入双熊联动模式：' + DUO_CLIPS[duo.clipIndex].label);
  }

  function separateDuoToSolo(spreadDistance) {
    if (mode !== 'duo') return;
    closeAllMenus();
    var hr = getSpaceRect();
    var dr = getEntityRectInSpace(duo);
    var soloDims = getSoloDimensions();
    var gap = typeof spreadDistance === 'number'
      ? spreadDistance
      : Math.max(getProximityThreshold() + 42, Math.min(240, hr.width * 0.34));
    var halfGap = gap * 0.5;

    var bubuLeft = dr.cx - halfGap - soloDims.w * 0.5;
    var yierLeft = dr.cx + halfGap - soloDims.w * 0.5;
    var soloTop = dr.cy - soloDims.h * 0.5;

    /* 若靠边缘导致间距过近，自动向另一侧展开保证分开后不在吸附阈值内 */
    if (bubuLeft < 8) {
      bubuLeft = 8;
      yierLeft = Math.min(hr.width - soloDims.w - 8, bubuLeft + gap);
    } else if (yierLeft > hr.width - soloDims.w - 8) {
      yierLeft = Math.max(8, hr.width - soloDims.w - 8);
      bubuLeft = Math.max(8, yierLeft - gap);
    }

    mode = 'solo';
    duo.root.hidden = true;
    hideBubble(duo);

    pets.bubu.root.hidden = false;
    pets.yier.root.hidden = false;
    pets.bubu.pos = clampPosInSpace(bubuLeft, soloTop, soloDims.w, soloDims.h);
    pets.yier.pos = clampPosInSpace(yierLeft, soloTop, soloDims.w, soloDims.h);
    applyEntityPos(pets.bubu);
    applyEntityPos(pets.yier);
    savePos(pets.bubu);
    savePos(pets.yier);
    startStep(pets.bubu, null);
    startStep(pets.yier, null);

    say(pets.bubu, pickLine(pets.bubu, BUBU_LINES.separate), 2200);
    say(pets.yier, pickLine(pets.yier, YIER_LINES.separate), 2200);
    announce('小布布和小一二已分开，恢复双独立互动模式');
  }

  function pairFromMenu(initiatorPet) {
    if (mode === 'duo') return;
    var a = getEntityRectInSpace(pets.bubu);
    var b = getEntityRectInSpace(pets.yier);
    var midX = (a.cx + b.cx) * 0.5;
    var midY = (a.cy + b.cy) * 0.5;
    enterDuoMode(midX, midY);
    if (initiatorPet && initiatorPet.root) {
      duo.suppressClickUntil = Date.now() + 200;
    }
  }

  function clearProximityVisuals() {
    [pets.bubu, pets.yier].forEach(function (pet) {
      if (!pet || !pet.root) return;
      pet.root.classList.remove('is-near-partner');
      if (pet.bubble && pet.bubble.classList.contains('is-hint')) {
        hideBubble(pet);
      }
    });
  }

  function updateProximityDuringDrag(draggedPet) {
    var dist = getDistanceBetweenPets();
    var isNear = dist <= getProximityThreshold();
    pets.bubu.root.classList.toggle('is-near-partner', isNear);
    pets.yier.root.classList.toggle('is-near-partner', isNear);
    if (isNear) {
      if (!activeDrag.wasNear) {
        say(draggedPet, '靠近贴贴 ♡', 0, true);
      }
    } else if (activeDrag.wasNear) {
      hideBubble(draggedPet);
    }
    activeDrag.wasNear = isNear;
  }

  /* ---------------- 交互事件处理 ---------------- */
  function handleSoloTap(pet) {
    if (mode !== 'solo') return;
    closeAllMenus();
    if (pet.pet3d && pet.pet3d.pulse) pet.pet3d.pulse();
    if (pet.sleeping) {
      setSleeping(pet, false);
      emitBits(pet, 'spark', 3);
      say(pet, pickLine(pet, pet.lines.wake), 2600);
      return;
    }
    var act = pickAction(pet);
    playAction(pet, act);
    var linePool = (act && act.lineKey && pet.lines[act.lineKey]) ? pet.lines[act.lineKey] : pet.lines.tap;
    emitBits(pet, Math.random() < 0.35 ? 'spark' : 'heart', 3);
    say(pet, pickLine(pet, linePool), 2500);
  }

  function handleSoloMenuAction(pet, act) {
    toggleMenu(pet, false);
    if (act === 'inspect') {
      if (pet3dMod && pet3dMod.openPet3DShowcase) {
        pet3dMod.openPet3DShowcase(pet.id);
      } else {
        say(pet, '3D 展示台加载中，稍等一下呀～', 2200);
      }
      return;
    }
    if (act === 'pair') {
      pairFromMenu(pet);
      return;
    }
    if (act === 'sleep') {
      if (pet.sleeping) {
        setSleeping(pet, false);
        say(pet, pickLine(pet, pet.lines.wake), 2400);
      } else {
        setSleeping(pet, true);
        emitBits(pet, 'zzz', 3);
        say(pet, pickLine(pet, pet.lines.sleep), 2600);
      }
      return;
    }
    if (pet.id === 'bubu') {
      if (act === 'feed') {
        pet.mood = Math.min(100, pet.mood + 10);
        try { global.localStorage.setItem(pet.moodKey, String(pet.mood)); } catch (e) { /* 忽略 */ }
        playByName(pet, 'cheer');
        emitBits(pet, 'heart', 4);
        say(pet, pickLine(pet, pet.lines.feed), 2600);
      } else if (act === 'dance') {
        playByName(pet, 'dance');
        emitBits(pet, 'spark', 4);
        say(pet, pickLine(pet, pet.lines.dance), 2600);
      } else if (act === 'walk') {
        playByName(pet, Math.random() < 0.5 ? 'stroll' : 'dash');
        say(pet, pickLine(pet, pet.lines.walk), 2200);
      } else {
        var picked = pickAction(pet);
        playAction(pet, picked);
        emitBits(pet, 'spark', 3);
        say(pet, pickLine(pet, pet.lines.tap), 2400);
      }
    } else {
      /* 一二专属动作菜单 */
      var yAct = playByName(pet, act);
      var pool = (yAct && yAct.lineKey && pet.lines[yAct.lineKey]) ? pet.lines[yAct.lineKey] : pet.lines.tap;
      emitBits(pet, act === 'pout' ? 'spark' : 'heart', 4);
      say(pet, pickLine(pet, pool), 2600);
    }
  }

  function handleDuoTap() {
    if (mode !== 'duo') return;
    closeAllMenus();
    playDuoClipByIndex(duo.clipIndex + 1, true);
  }

  function handleDuoMenuAction(act) {
    toggleMenu(duo, false);
    if (act === 'separate') {
      separateDuoToSolo();
      return;
    }
    if (act === 'inspect') {
      if (pet3dMod && pet3dMod.openPet3DShowcase) {
        pet3dMod.openPet3DShowcase('duo', duo.clip);
      } else {
        say(duo, '3D 展示台加载中，稍等一下呀～', 2200);
      }
      return;
    }
    for (var i = 0; i < DUO_CLIPS.length; i += 1) {
      if (DUO_CLIPS[i].clip === act) {
        playDuoClipByIndex(i, true);
        return;
      }
    }
  }

  /* ---------------- 统一文档级指针拖拽（单熊拖拽 + 双熊拆分无缝衔接） ---------------- */
  function startSoloDragVisual(pet) {
    pet.moving = false;
    pet.sleeping = false;
    pet.queue = [];
    pet.root.classList.remove('is-hold');
    pet.root.classList.add('is-dragging');
    var dragAnim = pet.id === 'yier' ? 'bounce' : 'jump';
    if (pet.anim !== dragAnim) {
      pet.actionName = dragAnim;
      pet.anim = dragAnim;
      pet.stepUntil = 0;
      syncSoloClasses(pet);
    }
  }

  function onDocumentPointerMove(e) {
    var d = activeDrag;
    if (!d || d.id !== e.pointerId) return;

    if (d.kind === 'duo') {
      var distMoved = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
      if (distMoved <= 12) return;

      /* 拖动超过 12px：立刻拆出对应那只熊进入单熊拖拽，另一只留在原位！ */
      clearTimeout(duo.longTimer);
      toggleMenu(duo, false);
      duo.root.classList.remove('is-hold');

      var hr = getSpaceRect();
      var dr = getEntityRectInSpace(duo);
      var soloDims = getSoloDimensions();

      pets.bubu.pos = clampPosInSpace(dr.cx - soloDims.w, dr.cy - soloDims.h * 0.5, soloDims.w, soloDims.h);
      pets.yier.pos = clampPosInSpace(dr.cx, dr.cy - soloDims.h * 0.5, soloDims.w, soloDims.h);

      mode = 'solo';
      duo.root.hidden = true;
      hideBubble(duo);

      pets.bubu.root.hidden = false;
      pets.yier.root.hidden = false;
      applyEntityPos(pets.bubu);
      applyEntityPos(pets.yier);

      var grabbedPet = pets[d.grabbedId];
      var partnerPet = pets[d.partnerId];
      startStep(partnerPet, null);
      syncSoloClasses(partnerPet);

      var gRect = grabbedPet.root.getBoundingClientRect();
      var offsetX = Math.max(12, Math.min(soloDims.w - 12, d.sx - gRect.left));
      var offsetY = Math.max(12, Math.min(soloDims.h - 12, d.sy - gRect.top));

      activeDrag = {
        kind: 'solo',
        pet: grabbedPet,
        id: d.id,
        sx: d.sx,
        sy: d.sy,
        lx: e.clientX,
        offsetX: offsetX,
        offsetY: offsetY,
        moved: true,
        fromDuo: true,
        wasNear: false
      };
      startSoloDragVisual(grabbedPet);
      grabbedPet.pos = {
        left: e.clientX - hr.left - offsetX,
        top: e.clientY - hr.top - offsetY
      };
      applyEntityPos(grabbedPet);
      updateProximityDuringDrag(grabbedPet);
      return;
    }

    /* 单熊拖拽中 */
    var pet = d.pet;
    var dx = e.clientX - d.sx;
    var dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;

    if (!d.moved) {
      d.moved = true;
      clearTimeout(pet.longTimer);
      closeAllMenus();
      startSoloDragVisual(pet);
      if (pet3dMod && pet3dMod.preloadPetModel) pet3dMod.preloadPetModel('duo');
    }

    var hr2 = getSpaceRect();
    var tilt = Math.max(-10, Math.min(10, (e.clientX - d.lx) * 0.7));
    d.lx = e.clientX;
    pet.dragTilt = tilt;
    pet.root.style.setProperty('--bp-tilt', tilt.toFixed(1) + 'deg');
    pet.pos = {
      left: e.clientX - hr2.left - d.offsetX,
      top: e.clientY - hr2.top - d.offsetY
    };
    applyEntityPos(pet);
    updateProximityDuringDrag(pet);
  }

  function finishActiveDrag(e, cancelled) {
    var d = activeDrag;
    if (!d) return;
    if (e && e.pointerId !== undefined && d.id !== e.pointerId) return;

    activeDrag = null;
    detachDocumentDragListeners();

    if (d.kind === 'duo') {
      clearTimeout(duo.longTimer);
      duo.root.classList.remove('is-hold');
      return;
    }

    var pet = d.pet;
    clearTimeout(pet.longTimer);
    pet.dragTilt = 0;
    pet.root.classList.remove('is-hold', 'is-dragging');
    pet.root.style.removeProperty('--bp-tilt');
    clearProximityVisuals();

    if (!d.moved) {
      syncSoloClasses(pet);
      return;
    }

    var now = Date.now();
    pet.suppressClickUntil = now + 320;
    duo.suppressClickUntil = now + 320;

    if (!cancelled && getDistanceBetweenPets() <= getProximityThreshold()) {
      var a = getEntityRectInSpace(pets.bubu);
      var b = getEntityRectInSpace(pets.yier);
      var nextIdx = d.fromDuo ? ((duo.clipIndex + 1) % DUO_CLIPS.length) : undefined;
      enterDuoMode((a.cx + b.cx) * 0.5, (a.cy + b.cy) * 0.5, nextIdx);
      return;
    }

    savePos(pet);
    if (d.fromDuo) {
      savePos(pets.bubu);
      savePos(pets.yier);
    }
    startStep(pet, null);
    say(pet, pickLine(pet, d.fromDuo ? pet.lines.separate : pet.lines.drag), 2200);
    announce(pet.displayName + (d.fromDuo ? '已与伙伴分开并停在当前位置' : '已移动到新位置'));
  }

  function onDocumentPointerUp(e) { finishActiveDrag(e, false); }
  function onDocumentPointerCancel(e) { finishActiveDrag(e, true); }

  function attachDocumentDragListeners() {
    document.addEventListener('pointermove', onDocumentPointerMove);
    document.addEventListener('pointerup', onDocumentPointerUp);
    document.addEventListener('pointercancel', onDocumentPointerCancel);
  }

  function detachDocumentDragListeners() {
    document.removeEventListener('pointermove', onDocumentPointerMove);
    document.removeEventListener('pointerup', onDocumentPointerUp);
    document.removeEventListener('pointercancel', onDocumentPointerCancel);
  }

  function handleKeyboardMove(entity, e) {
    if (e.target && e.target !== entity.root) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (entity.id === 'duo') handleDuoTap();
      else handleSoloTap(entity);
      return;
    }
    var step = 16;
    var dx = 0;
    var dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;

    e.preventDefault();
    var er = getEntityRectInSpace(entity);
    entity.pos = { left: er.left + dx, top: er.top + dy };
    applyEntityPos(entity);

    if (entity.id !== 'duo') {
      savePos(entity);
      if (getDistanceBetweenPets() <= getProximityThreshold()) {
        var a = getEntityRectInSpace(pets.bubu);
        var b = getEntityRectInSpace(pets.yier);
        enterDuoMode((a.cx + b.cx) * 0.5, (a.cy + b.cy) * 0.5);
        return;
      }
      announce(entity.displayName + '向' + (dx < 0 ? '左' : dx > 0 ? '右' : dy < 0 ? '上' : '下') + '移动');
    } else {
      announce('双熊向' + (dx < 0 ? '左' : dx > 0 ? '右' : dy < 0 ? '上' : '下') + '移动');
    }
  }

  function bindSoloEvents(pet) {
    pet.root.addEventListener('pointerdown', function (e) {
      if (mode !== 'solo') return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.bp-menu')) return;

      var pr = pet.root.getBoundingClientRect();
      pet.longFired = false;
      clearTimeout(pet.longTimer);
      pet.longTimer = setTimeout(function () {
        pet.longFired = true;
        toggleMenu(pet, true);
      }, 520);

      activeDrag = {
        kind: 'solo',
        pet: pet,
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        lx: e.clientX,
        offsetX: e.clientX - pr.left,
        offsetY: e.clientY - pr.top,
        moved: false,
        fromDuo: false,
        wasNear: false
      };
      pet.root.classList.add('is-hold');
      attachDocumentDragListeners();
      try { pet.root.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    });

    pet.root.addEventListener('lostpointercapture', function () {
      if (activeDrag && activeDrag.kind === 'solo' && activeDrag.pet === pet && !activeDrag.moved) {
        finishActiveDrag(null, true);
      }
    });

    pet.root.addEventListener('click', function (e) {
      e.stopPropagation();
      var menuBtn = e.target && e.target.closest ? e.target.closest('[data-bp-act]') : null;
      if (menuBtn) {
        handleSoloMenuAction(pet, menuBtn.getAttribute('data-bp-act'));
        return;
      }
      if (pet.longFired || Date.now() < pet.suppressClickUntil) {
        pet.longFired = false;
        return;
      }
      handleSoloTap(pet);
    });

    pet.root.addEventListener('dblclick', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu(pet);
    });

    pet.root.addEventListener('keydown', function (e) {
      handleKeyboardMove(pet, e);
    });
  }

  function bindDuoEvents() {
    duo.root.addEventListener('pointerdown', function (e) {
      if (mode !== 'duo') return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.bp-menu')) return;

      var dr = duo.root.getBoundingClientRect();
      var grabbedId = (e.clientX - dr.left) < (dr.width * 0.5) ? 'bubu' : 'yier';
      var partnerId = grabbedId === 'bubu' ? 'yier' : 'bubu';

      duo.longFired = false;
      clearTimeout(duo.longTimer);
      duo.longTimer = setTimeout(function () {
        duo.longFired = true;
        toggleMenu(duo, true);
      }, 520);

      activeDrag = {
        kind: 'duo',
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        lx: e.clientX,
        grabbedId: grabbedId,
        partnerId: partnerId
      };
      duo.root.classList.add('is-hold');
      attachDocumentDragListeners();
    });

    duo.root.addEventListener('click', function (e) {
      e.stopPropagation();
      var menuBtn = e.target && e.target.closest ? e.target.closest('[data-bp-act]') : null;
      if (menuBtn) {
        handleDuoMenuAction(menuBtn.getAttribute('data-bp-act'));
        return;
      }
      if (duo.longFired || Date.now() < duo.suppressClickUntil) {
        duo.longFired = false;
        return;
      }
      handleDuoTap();
    });

    duo.root.addEventListener('dblclick', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu(duo);
    });

    duo.root.addEventListener('keydown', function (e) {
      handleKeyboardMove(duo, e);
    });
  }

  /* ---------------- 60fps 主循环（双熊模式下暂停两只单熊 WebGL 渲染省 GPU） ---------------- */
  function stepSoloPet(pet, partner, now, dt, wallNow) {
    var isDraggingThis = !!(activeDrag && activeDrag.kind === 'solo' && activeDrag.pet === pet && activeDrag.moved);

    /* 自主溜达位移：自动避开另一只熊，防止自主散步误撞进双熊模式 */
    if (pet.moving && pet.pos && spaceHome && !isDraggingThis) {
      var hr = getSpaceRect();
      var dims = getSoloDimensions();
      var maxL = Math.max(8, hr.width - dims.w - 8);
      var nextLeft = pet.pos.left + pet.walkDir * pet.moveSpeed;

      var partnerRect = getEntityRectInSpace(partner);
      var selfRect = getEntityRectInSpace(pet);
      var nextCx = nextLeft + selfRect.width * 0.5;
      var safeGap = getProximityThreshold() + 26;
      var nextDist = Math.hypot(nextCx - partnerRect.cx, selfRect.cy - partnerRect.cy);

      if (nextDist < safeGap) {
        pet.walkDir = nextCx < partnerRect.cx ? -1 : 1;
        syncSoloClasses(pet);
      } else {
        pet.pos.left = nextLeft;
        if (pet.pos.left <= 8) { pet.pos.left = 8; pet.walkDir = 1; syncSoloClasses(pet); }
        if (pet.pos.left >= maxL) { pet.pos.left = maxL; pet.walkDir = -1; syncSoloClasses(pet); }
        applyEntityPos(pet);
      }
    }

    if (pet.stepUntil && now >= pet.stepUntil) {
      if (pet.queue.length) startStep(pet, pet.queue.shift());
      else startStep(pet, null);
    }

    if (pet.pet3d && pet.pet3dReady) {
      pet.pet3d.render(dt);
    } else if (pet.id === 'bubu') {
      var cfg = BUBU_ANIMS_2D[pet.anim] || BUBU_ANIMS_2D.idle;
      var stepMs = 1000 / cfg.fps;
      if (now - pet.lastFrameAt >= stepMs) {
        pet.lastFrameAt = now;
        pet.frame = (pet.frame + 1) % cfg.frames;
        applyBubu2DFrame(pet, cfg.row, pet.frame);
      }
    }

    /* 待机自主小动作 */
    if (!pet.sleeping && pet.anim === 'idle' && !activeDrag && wallNow >= pet.nextAutoAt) {
      pet.nextAutoAt = wallNow + rand(24000, 42000);
      if (isNightHour()) {
        setSleeping(pet, true);
      } else {
        playAction(pet, pickAction(pet));
      }
    }

    /* 低频随机自言自语（错开两只熊的说话节奏） */
    if (wallNow >= pet.nextTalkAt && !document.hidden && !activeDrag) {
      pet.nextTalkAt = wallNow + rand(115000, 210000);
      if (pet.sleeping) emitBits(pet, 'zzz', 2);
      else say(pet, pickLine(pet, isNightHour() ? pet.lines.night : pet.lines.day), 3000);
    }
  }

  function loop(now) {
    rafId = global.requestAnimationFrame(loop);
    if (!spaceHome || !phaseIsSpace()) return;

    var dt = lastLoopAt ? Math.min(0.05, Math.max(0.001, (now - lastLoopAt) / 1000)) : (1 / 60);
    lastLoopAt = now;
    var wallNow = Date.now();

    if (mode === 'duo') {
      if (duo.pet3d && duo.pet3dReady) {
        duo.pet3d.render(dt);
      }
      return;
    }

    stepSoloPet(pets.bubu, pets.yier, now, dt, wallNow);
    stepSoloPet(pets.yier, pets.bubu, now, dt, wallNow);
  }

  /* ---------------- 创建两只独立熊与双熊舞台 DOM ---------------- */
  function createSoloPet(cfg) {
    var el = document.createElement('div');
    el.className = 'baby-pet baby-pet-' + cfg.id;
    el.id = cfg.domId;
    el.setAttribute('data-pet', cfg.id);
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', cfg.ariaLabel);

    var menuHtml = cfg.menuItems.map(function (m) {
      return '<button type="button" data-bp-act="' + m.act + '">' + m.label + '</button>';
    }).join('');

    var fallbackHtml = cfg.id === 'yier'
      ? '<span class="bp-yier-fallback" aria-hidden="true"><span>一二</span></span>'
      : '';

    el.innerHTML = [
      '<span class="bp-bubble" aria-live="polite"></span>',
      '<div class="bp-menu" hidden role="menu" aria-label="' + cfg.displayName + '互动">' + menuHtml + '</div>',
      '<span class="bp-hearts" aria-hidden="true"></span>',
      '<span class="bp-shadow" aria-hidden="true"></span>',
      '<div class="bp-sprite" aria-hidden="true">' + fallbackHtml + '</div>'
    ].join('');

    spaceHome.appendChild(el);

    var pet = {
      id: cfg.id,
      displayName: cfg.displayName,
      posKey: cfg.posKey,
      moodKey: cfg.moodKey,
      actions: cfg.actions,
      lines: cfg.lines,
      root: el,
      sprite: el.querySelector('.bp-sprite'),
      bubble: el.querySelector('.bp-bubble'),
      hearts: el.querySelector('.bp-hearts'),
      menu: el.querySelector('.bp-menu'),
      pos: loadPos(cfg.posKey),
      longTimer: 0,
      longFired: false,
      suppressClickUntil: 0,
      actionName: 'idle',
      anim: 'idle',
      frame: 0,
      lastFrameAt: 0,
      stepUntil: 0,
      queue: [],
      sleeping: isNightHour(),
      moving: false,
      moveSpeed: 1.35,
      walkDir: 1,
      actionSeq: 0,
      dragTilt: 0,
      pet3d: null,
      pet3dReady: false,
      lastLine: '',
      lastPickedAction: '',
      nextAutoAt: Date.now() + cfg.firstAutoDelay,
      nextTalkAt: Date.now() + cfg.firstTalkDelay,
      bubbleTimer: 0,
      mood: 80
    };

    if (pet.pos) applyEntityPos(pet);
    startStep(pet, null);
    bindSoloEvents(pet);
    return pet;
  }

  function createDuoStage() {
    var el = document.createElement('div');
    el.className = 'baby-pet baby-pet-duo';
    el.id = 'babyPetDuo';
    el.setAttribute('data-pet', 'duo');
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', '小布布与小一二双熊联动，点一下切换互动，拖左半或右半分开，长按或双击打开菜单');
    el.hidden = true;

    el.innerHTML = [
      '<span class="bp-bubble" aria-live="polite"></span>',
      '<div class="bp-menu bp-menu-duo" hidden role="menu" aria-label="双熊联动互动">',
      '  <button type="button" data-bp-act="Duo_Nuzzle">贴贴</button>',
      '  <button type="button" data-bp-act="Duo_Hug">拥抱</button>',
      '  <button type="button" data-bp-act="Duo_HeadPat">摸头</button>',
      '  <button type="button" data-bp-act="Duo_HandHold">牵手</button>',
      '  <button type="button" data-bp-act="Duo_Dance">同步舞</button>',
      '  <button type="button" data-bp-act="separate">分开玩</button>',
      '  <button type="button" data-bp-act="inspect">3D赏玩</button>',
      '</div>',
      '<span class="bp-hearts" aria-hidden="true"></span>',
      '<span class="bp-shadow bp-shadow-duo" aria-hidden="true"></span>',
      '<div class="bp-sprite bp-sprite-duo" aria-hidden="true">',
      '  <span class="bp-duo-fallback" aria-hidden="true">布布 ♡ 一二</span>',
      '</div>'
    ].join('');

    spaceHome.appendChild(el);
    duo.root = el;
    duo.sprite = el.querySelector('.bp-sprite');
    duo.bubble = el.querySelector('.bp-bubble');
    duo.hearts = el.querySelector('.bp-hearts');
    duo.menu = el.querySelector('.bp-menu');
    bindDuoEvents();
  }

  function handleResize() {
    if (pets.bubu && pets.bubu.pos) applyEntityPos(pets.bubu);
    if (pets.yier && pets.yier.pos) applyEntityPos(pets.yier);
    if (mode === 'duo' && duo.pos) applyEntityPos(duo);
  }

  function mount3DModels() {
    try {
      var verMeta = document.querySelector('meta[name="app-version"]');
      var verQuery = (verMeta && verMeta.content) ? ('?v=' + encodeURIComponent(verMeta.content.trim())) : '';
      import('./baby-pet-3d.js' + verQuery).then(function (mod) {
        pet3dMod = mod;

        /* 并行挂载布布与一二单熊 3D 渲染器，互不阻塞 */
        mod.mountPet3D(pets.bubu.sprite, function () {
          return {
            anim: pets.bubu.anim,
            actionName: pets.bubu.actionName,
            actionSeq: pets.bubu.actionSeq,
            sleeping: pets.bubu.sleeping,
            walkDir: pets.bubu.walkDir,
            dragging: !!(activeDrag && activeDrag.kind === 'solo' && activeDrag.pet === pets.bubu && activeDrag.moved),
            dragTilt: pets.bubu.dragTilt || 0
          };
        }, { petId: 'bubu' }).then(function (inst) {
          pets.bubu.pet3d = inst;
          pets.bubu.pet3dReady = true;
          syncSoloClasses(pets.bubu);
        }).catch(function () { /* 无 WebGL 或离线异常时静默保留 2D 形象 */ });

        mod.mountPet3D(pets.yier.sprite, function () {
          return {
            anim: pets.yier.anim,
            actionName: pets.yier.actionName,
            actionSeq: pets.yier.actionSeq,
            sleeping: pets.yier.sleeping,
            walkDir: pets.yier.walkDir,
            dragging: !!(activeDrag && activeDrag.kind === 'solo' && activeDrag.pet === pets.yier && activeDrag.moved),
            dragTilt: pets.yier.dragTilt || 0
          };
        }, { petId: 'yier' }).then(function (inst) {
          pets.yier.pet3d = inst;
          pets.yier.pet3dReady = true;
          syncSoloClasses(pets.yier);
        }).catch(function () { /* 静默回退兜底外观 */ });

        /* 首屏稳定后静默预取双熊 GLB 缓存，首次贴贴瞬时显现 */
        setTimeout(function () {
          if (mod.preloadPetModel) mod.preloadPetModel('duo');
        }, 1200);
      }).catch(function () { /* 旧浏览器回退 2D */ });
    } catch (e) { /* 忽略 */ }
  }

  function exposeDebugHook() {
    global.__petDebug = {
      getState: function () {
        var bInfo = pets.bubu && pets.bubu.pet3d && pets.bubu.pet3d.getInfo ? pets.bubu.pet3d.getInfo() : null;
        var yInfo = pets.yier && pets.yier.pet3d && pets.yier.pet3d.getInfo ? pets.yier.pet3d.getInfo() : null;
        var dInfo = duo.pet3d && duo.pet3d.getInfo ? duo.pet3d.getInfo() : null;
        return {
          mode: mode,
          proximityThreshold: getProximityThreshold(),
          distance: (pets.bubu && pets.yier) ? Math.round(getDistanceBetweenPets()) : null,
          bubu: pets.bubu ? {
            pos: pets.bubu.pos ? { left: Math.round(pets.bubu.pos.left), top: Math.round(pets.bubu.pos.top) } : null,
            rect: getEntityRectInSpace(pets.bubu),
            anim: pets.bubu.anim,
            actionName: pets.bubu.actionName,
            sleeping: pets.bubu.sleeping,
            hidden: !!pets.bubu.root.hidden,
            pet3dReady: pets.bubu.pet3dReady,
            currentClip: bInfo ? bInfo.currentClip : null,
            clips: bInfo ? bInfo.clips : []
          } : null,
          yier: pets.yier ? {
            pos: pets.yier.pos ? { left: Math.round(pets.yier.pos.left), top: Math.round(pets.yier.pos.top) } : null,
            rect: getEntityRectInSpace(pets.yier),
            anim: pets.yier.anim,
            actionName: pets.yier.actionName,
            sleeping: pets.yier.sleeping,
            hidden: !!pets.yier.root.hidden,
            pet3dReady: pets.yier.pet3dReady,
            currentClip: yInfo ? yInfo.currentClip : null,
            clips: yInfo ? yInfo.clips : []
          } : null,
          duo: {
            pos: duo.pos ? { left: Math.round(duo.pos.left), top: Math.round(duo.pos.top) } : null,
            rect: duo.root && !duo.root.hidden ? getEntityRectInSpace(duo) : null,
            clip: duo.clip,
            clipIndex: duo.clipIndex,
            hidden: !!(duo.root && duo.root.hidden),
            pet3dReady: duo.pet3dReady,
            currentClip: dInfo ? dInfo.currentClip : null,
            clips: dInfo ? dInfo.clips : []
          },
          showcase: (pet3dMod && pet3dMod.getShowcaseDebug) ? pet3dMod.getShowcaseDebug() : null
        };
      },
      pairNow: function (clipName) {
        var idx;
        if (clipName) {
          for (var i = 0; i < DUO_CLIPS.length; i += 1) {
            if (DUO_CLIPS[i].clip === clipName) { idx = i; break; }
          }
        }
        var a = getEntityRectInSpace(pets.bubu);
        var b = getEntityRectInSpace(pets.yier);
        enterDuoMode((a.cx + b.cx) * 0.5, (a.cy + b.cy) * 0.5, idx);
      },
      separateNow: function () {
        separateDuoToSolo();
      },
      openShowcase: function (tabId, clipName) {
        if (pet3dMod && pet3dMod.openPet3DShowcase) {
          return pet3dMod.openPet3DShowcase(tabId || 'bubu', clipName);
        }
        return Promise.resolve();
      }
    };
  }

  function init() {
    if (inited) return;
    spaceHome = document.getElementById('spaceHome');
    if (!spaceHome) return;
    inited = true;

    liveRegion = document.createElement('div');
    liveRegion.id = 'babyPetLive';
    liveRegion.className = 'bp-sr-live';
    liveRegion.setAttribute('aria-live', 'polite');
    liveRegion.setAttribute('aria-atomic', 'true');
    spaceHome.appendChild(liveRegion);

    pets.bubu = createSoloPet({
      id: 'bubu',
      domId: 'babyPet',
      displayName: '小布布',
      posKey: 'catfish-baby-pos-v1',
      moodKey: 'catfish-baby-mood-v1',
      actions: BUBU_ACTIONS,
      lines: BUBU_LINES,
      firstAutoDelay: 26000,
      firstTalkDelay: 85000,
      ariaLabel: '小布布，点一下互动，拖向小一二可触发双熊贴贴，长按或双击打开小菜单，方向键可移动',
      menuItems: [
        { act: 'feed', label: '喂食' },
        { act: 'dance', label: '跳舞' },
        { act: 'walk', label: '散步' },
        { act: 'sleep', label: '睡觉' },
        { act: 'pair', label: '找一二' },
        { act: 'inspect', label: '3D赏玩' }
      ]
    });

    pets.yier = createSoloPet({
      id: 'yier',
      domId: 'babyPetYier',
      displayName: '小一二',
      posKey: 'catfish-yier-pos-v1',
      moodKey: 'catfish-yier-mood-v1',
      actions: YIER_ACTIONS,
      lines: YIER_LINES,
      firstAutoDelay: 35000,
      firstTalkDelay: 135000,
      ariaLabel: '小一二，点一下互动，拖向小布布可触发双熊贴贴，长按或双击打开小菜单，方向键可移动',
      menuItems: [
        { act: 'twirl', label: '转圈圈' },
        { act: 'hula', label: '草裙舞' },
        { act: 'pout', label: '傲娇跺脚' },
        { act: 'bounce', label: '蹦蹦跳' },
        { act: 'shy', label: '害羞' },
        { act: 'sleep', label: '睡觉' },
        { act: 'pair', label: '找布布' },
        { act: 'inspect', label: '3D赏玩' }
      ]
    });

    createDuoStage();
    ensureInitialSeparation();

    document.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest || !e.target.closest('#babyPet, #babyPetYier, #babyPetDuo')) {
        closeAllMenus();
      }
    });

    global.addEventListener('resize', handleResize);
    global.addEventListener('blur', function () { finishActiveDrag(null, true); });
    exposeDebugHook();

    lastLoopAt = performance.now();
    rafId = global.requestAnimationFrame(loop);
    mount3DModels();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);

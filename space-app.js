/* ============================================================
   情侣空间的「云同步业务层」
   ------------------------------------------------------------
   sync.js 负责搬运 JSON，这个文件负责定义存什么、怎么显示。
   所有两个人共享的内容都在这里：便签 / 提醒 / 愿望 / 回忆 /
   恋爱开始日期 / 番茄钟 / 空间密码。
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.Space;
  var CFG = global.LOVE_CONFIG || {};
  var IDENTITY_KEY = 'catfish-identity-v1';
  var NOTE_HIDDEN_KEY = 'catfish-note-hidden-v1';

  /* ---------------- 内存镜像 ---------------- */
  var LEGACY_DECIDE = ['吃火锅', '去散步', '看电影', '喝奶茶', '一起做饭', '吃甜品'];
  var DEFAULT_DECIDE = [
    /* 南京风景区与地标 */
    '音乐台喂白鸽', '美龄宫走梧桐大道', '玄武湖租小黄鸭船', '解放门城墙看日落',
    '老门东吃蒋有记锅贴', '秦淮河坐夜游画舫', '南京博物院逛民国馆', '南京眼吹江风看灯',
    '鱼嘴湿地灯塔追日落', '鸡鸣寺前拍紫峰同框', '灵谷寺夏夜寻萤火虫', '燕子矶看长江滚滚',
    '阅江楼登顶看江景', '栖霞山赏秋日红叶', '牛首山看佛顶宫穹顶', '紫金山坐索道上山',
    '紫金山天文台看夕阳', '莫愁湖喂锦鲤散步', '绿博园看风车草坪', '瞻园夜游赏江南园林',
    '甘熙宅第寻金陵古巷', '红山动物园看熊猫', '汤山泡一次暖暖私汤', '江心洲打卡粉黛草',
    '朝天宫红墙拍合影', '愚园听雨逛亭台楼阁', '幕燕滨江看樱花大道', '滨江公园坐小火车',
    '雨花台森林吸氧漫步', '浦口火车站拍复古照',
    /* 南京网红店、美食与文艺打卡 */
    '颐和路梧桐下Citywalk', '逛五台山先锋书店', '明瓦廊吃鸡蛋汉堡', '明瓦廊嗦一碗皮肚面',
    '丰富路吃热乎糖芋苗', '逛德基艺术博物馆', 'Uniuni喝冠军手冲', '沈举人巷Newsroom喝咖啡',
    '海豹蜀黎看高空日落', '金陵饭店55层下午茶', '逛陶谷新村买手小店', '二条商店淘可爱食器',
    '艺术金陵红墙拍大片', '六朝博物馆看光影竹林', '科巷买一盒红豆元宵', '夫子庙吃鸭血粉丝汤',
    '南湖东路复古街区探店', '百家湖坐摩天轮看夜景', '熙南里吃甜品听晚风', '大报恩寺看琉璃宝塔',
    '银杏湖公园坐旋转木马', '欢乐谷一起坐过山车', '金牛湖大草坪野餐', '珍珠泉喂天鹅划竹筏',
    '桦墅村骑行看稻田', '石塘竹海喝竹筒茶', '六合平山森林采茶', '1865创意园逛小店',
    '锦创书城深夜看会儿书', '水木秦淮沿河夜跑', '逛大马路民国老街', '南艺后街淘黑胶手作',
    '打卡巷子里的法式甜品', '花神湖看一次日落晚霞', '找一家安静清吧微醺',
    /* 具体又有仪式感的小事 */
    '互相给对方挑一套衣服', '逛一次超大进口超市', '去抓娃娃机抓一只公仔', '拍一组四格大头贴',
    '挑一家猫咖一起撸猫', '在家开投影看老电影', '菜市场买菜回家煮火锅', '晚上骑共享单车兜风',
    '互写一张手写明信片', '周末睡懒觉点早午餐', '去电玩城飙双人赛车', '一起拼一幅500片拼图',
    '阳台吹风吃冰镇西瓜', '戴同一副耳机听歌', '去花鸟市场挑一盆绿植', '一起做手工银戒或陶艺',
    '找深夜豆浆油条吃夜宵', '在江边长椅并排发呆', '挑战一次双人密室逃脱', '下雨天撑一把伞踩水',
    '一起去滑冰场或轮滑', '去KTV唱两小时情歌', '互相拍一组胶片感写真', '逛一次热闹夜市小吃摊',
    '叠一百颗幸运星放罐子', '早起看一次城市日出', '去书店给彼此挑一本书', '公园草坪铺野餐垫躺平',
    '一起研究做一道拿手菜', '找家老字号吃广式早茶', '去汤泉馆吃水果躺平', '晚上牵手数路灯散步',
    '一起整理相册洗十张照', '给彼此画Q版简笔头像', '坐一趟随机终点站公交'
  ];
  function isLegacyDecide(arr) {
    if (!Array.isArray(arr) || arr.length !== LEGACY_DECIDE.length) return false;
    return arr.every(function (x) { return LEGACY_DECIDE.indexOf(x) >= 0; });
  }
  var MOOD_LIST = [
    ['✨', '开心'], ['💗', '想你'], ['🫂', '求抱抱'],
    ['☀️', '元气'], ['😴', '困困'], ['🍵', '摸鱼'],
    ['🍓', '嘴馋'], ['🎧', '听歌中'], ['📚', '认真搬砖'],
    ['🌧️', '小委屈'], ['🥳', '期待见面'], ['🌙', '准备晚安']
  ];
  var WISH_IDEAS = [
    { cat: '去玩', text: '一起看一次鱼嘴湿地长江日落' },
    { cat: '去玩', text: '去红山动物园看熊猫和杜杜' },
    { cat: '美食', text: '周末逛菜市场回家煮热乎火锅' },
    { cat: '日常', text: '攒满一本属于我们的拍立得相册' },
    { cat: '去玩', text: '去汤山泡一次暖暖的私汤温泉' }
  ];
  var NOTE_PHRASES = [
    ['想你', '今天也在想你呀'],
    ['早安', '早安，记得好好吃早饭'],
    ['晚安', '晚安，梦里也要见'],
    ['抱抱', '隔空给你一个大大的抱抱'],
    ['散步', '晚上一起去吹风散步吧'],
    ['充电', '辛苦啦，给你充满电 ♡']
  ];
  var quoteOffset = 0;

  var state = {
    profile: { startDate: '', title: '' },
    notes: [], reminders: [], wishes: [], memories: [],
    access: null,
    timer: { running: false, mode: 'focus', endsAt: 0, duration: 1500, startedAt: 0, elapsed: 0, by: '' },
    mood: { missCount: 0, lastMissBy: '', lastMissAt: 0, moods: {}, decide: DEFAULT_DECIDE.slice() }
  };

  var currentPanel = '';
  var currentBody = null;
  var wishFilter = 'all';
  var wishDraftCat = '日常';
  var noteDraftColor = 'yellow';
  var decidePicked = '';
  var decideExpanded = false;

  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function toast(message) {
    var el = $('spaceToast');
    if (!el) return;
    el.classList.remove('has-action');
    el.textContent = message;
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('is-visible'); }, 2600);
  }
  /* 带按钮的提示（用于「撤销」），默认停留 5 秒 */
  function toastAction(message, label, onAction, ms) {
    var el = $('spaceToast');
    if (!el) return;
    el.textContent = '';
    var span = document.createElement('span');
    span.textContent = message;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = label;
    el.appendChild(span);
    el.appendChild(btn);
    el.classList.add('has-action');
    el.classList.remove('is-visible');
    void el.offsetWidth;
    el.classList.add('is-visible');
    clearTimeout(toast._t);
    var done = false;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (done) return;
      done = true;
      clearTimeout(toast._t);
      el.classList.remove('is-visible', 'has-action');
      onAction();
    });
    toast._t = setTimeout(function () {
      done = true;
      el.classList.remove('is-visible');
      setTimeout(function () { if (!el.classList.contains('is-visible')) el.classList.remove('has-action'); }, 300);
    }, ms || 5000);
  }
  /* 轻微震动反馈（安卓手机 / App 内有效，其它环境静默忽略） */
  function haptic(ms) {
    try { if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(ms || 12); } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 乐观更新 ----------------
     所有交互先改本机，界面立刻响应；云端在后台写。
     写失败才提示，成功什么都不做。 */
  var syncFailAt = 0;
  function watchSync(p) {
    if (p && p.synced) {
      p.synced.then(function (res) {
        if (!res || res.ok !== false) return;
        var now = Date.now();
        if (now - syncFailAt < 2500) return;
        syncFailAt = now;
        var reason = (res.error && (res.error.message || res.error)) || '网络不通';
        if (/Failed to fetch|NetworkError|Load failed|net::/i.test(String(reason))) reason = '网络不通';
        toast('没同步上：' + reason + ' · 已存本机，联网后补传');
      });
    }
    return p;
  }
  function optimistic(key, updater) {
    if (typeof S.apply === 'function') return watchSync(S.apply(key, updater));
    return S.mutate(key, updater);
  }
  /* 删除 + 5 秒内可撤销（恢复到原来的位置） */
  function undoableDelete(key, id, panel, label) {
    var removed = null;
    var index = -1;
    optimistic(key, function (doc) {
      var items = Array.isArray(doc.items) ? doc.items : [];
      for (var i = 0; i < items.length; i++) {
        if (items[i] && items[i].id === id) { index = i; removed = items[i]; break; }
      }
      return { items: items.filter(function (it) { return it.id !== id; }) };
    }).then(function () {
      renderPanel(panel, currentBody);
      if (key === 'notes') renderHomeNote();
      renderStats();
      if (!removed) return;
      haptic(10);
      toastAction('已删除' + label, '撤销', function () {
        var back = removed;
        optimistic(key, function (doc) {
          var items = Array.isArray(doc.items) ? doc.items.slice() : [];
          var exists = items.some(function (it) { return it && it.id === back.id; });
          if (!exists) items.splice(Math.max(0, Math.min(index, items.length)), 0, back);
          return { items: items };
        }).then(function () {
          haptic(10);
          refreshUI();
          toast('已恢复');
        });
      });
    });
  }

  /* ---------------- 身份（谁写的） ---------------- */
  var IDENTITIES = { cat: '小猫', fish: '小鱼', us: '我们' };
  function identity() {
    var v = '';
    try { v = global.localStorage.getItem(IDENTITY_KEY) || ''; } catch (e) { v = ''; }
    return IDENTITIES[v] ? v : 'us';
  }
  function identityLabel(key) {
    if (!key) return '';
    return IDENTITIES[key] || String(key);
  }
  function setIdentity(key) {
    try { global.localStorage.setItem(IDENTITY_KEY, key); } catch (e) { /* 忽略 */ }
  }
  function stamp() {
    return { id: uid(), by: identity(), at: Date.now() };
  }
  /* 友好的时间：刚刚 / 5 分钟前 / 今天 14:20 / 昨天 21:03 / 明天 09:00 / 3月8日 10:00 */
  function when(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var diff = now.getTime() - d.getTime();
    if (diff >= 0 && diff < 60000) return '刚刚';
    if (diff >= 60000 && diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    var day0 = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var dayDiff = Math.round((day0(d) - day0(now)) / 86400000);
    if (dayDiff === 0) return '今天 ' + hm;
    if (dayDiff === -1) return '昨天 ' + hm;
    if (dayDiff === 1) return '明天 ' + hm;
    var sameYear = d.getFullYear() === now.getFullYear();
    return (sameYear ? '' : d.getFullYear() + '年') + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
  }

  /* ---------------- 从 Space 拉进内存 ---------------- */
  function pullDoc(key, fallback) {
    var v = S.get(key);
    if (v && typeof v === 'object') return v;
    return fallback;
  }
  function pullAll() {
    var profile = pullDoc('profile', {});
    state.profile = {
      startDate: typeof profile.startDate === 'string' ? profile.startDate : '',
      title: typeof profile.title === 'string' ? profile.title : ''
    };
    state.notes = listOf('notes');
    state.reminders = listOf('reminders');
    state.wishes = listOf('wishes');
    state.memories = listOf('memories');
    var access = pullDoc('access', null);
    state.access = (access && (access.hash || access.password)) ? access : null;
    var timer = pullDoc('timer', {});
    var tMode = (timer.mode === 'break' || timer.mode === 'countup') ? timer.mode : 'focus';
    state.timer = {
      running: !!timer.running,
      mode: tMode,
      endsAt: Number(timer.endsAt) || 0,
      duration: Number(timer.duration) || 1500,
      startedAt: Number(timer.startedAt) || 0,
      elapsed: Number(timer.elapsed) || 0,
      by: typeof timer.by === 'string' ? timer.by : ''
    };
    var mood = pullDoc('mood', {});
    state.mood = {
      missCount: Number(mood.missCount) || 0,
      lastMissBy: typeof mood.lastMissBy === 'string' ? mood.lastMissBy : '',
      lastMissAt: Number(mood.lastMissAt) || 0,
      moods: (mood.moods && typeof mood.moods === 'object') ? mood.moods : {},
      decide: (Array.isArray(mood.decide) && mood.decide.length && !isLegacyDecide(mood.decide)) ? mood.decide.slice() : DEFAULT_DECIDE.slice()
    };
  }
  function listOf(key) {
    var doc = pullDoc(key, {});
    var items = Array.isArray(doc.items) ? doc.items : [];
    return items.filter(function (it) { return it && typeof it === 'object'; });
  }

  /* ---------------- 首页：恋爱天数 + 便签 ---------------- */
  function daysSince() {
    if (!state.profile.startDate) return 0;
    var parts = String(state.profile.startDate).split('-');
    if (parts.length !== 3) return 0;
    var start = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(start.getTime())) return 0;
    var today = new Date();
    var t0 = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    var t1 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.max(0, Math.round((t1 - t0) / 86400000) + 1);
  }
  var DAYS_HTML = null;
  function renderDays() {
    var line = document.querySelector('.space-days');
    if (!line) return;
    if (DAYS_HTML === null) DAYS_HTML = line.innerHTML;
    var n = daysSince();
    if (!n) {
      line.innerHTML = '把开始在一起的那天写下来，这里就会每天长大 <strong>—</strong>';
      return;
    }
    line.innerHTML = DAYS_HTML;
    var strong = line.querySelector('strong');
    if (strong) strong.textContent = String(n);
  }

  function topNote() {
    if (!state.notes.length) return null;
    var pinned = state.notes.filter(function (n) { return n.pin; });
    var pool = pinned.length ? pinned : state.notes.slice();
    pool.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return pool[0] || null;
  }
  function renderHomeNote() {
    var widget = $('bubuNoteWidget');
    var textEl = $('bubuNoteText');
    if (!widget || !textEl) return;
    var note = topNote();
    var hiddenId = '';
    try { hiddenId = global.localStorage.getItem(NOTE_HIDDEN_KEY) || ''; } catch (e) { hiddenId = ''; }
    if (!note || !String(note.text || '').trim() || note.id === hiddenId) {
      widget.hidden = true;
      return;
    }
    textEl.textContent = note.text;
    widget.setAttribute('data-color', note.color || 'yellow');
    widget.hidden = false;
  }
  function hideHomeNote() {
    var note = topNote();
    try { global.localStorage.setItem(NOTE_HIDDEN_KEY, note ? note.id : 'none'); } catch (e) { /* 忽略 */ }
    renderHomeNote();
  }

  /* ---------------- 首页信息条：纪念日 / 最近回忆 / 今天想对你说 ---------------- */
  function startDateObj() {
    var s = String(state.profile.startDate || '');
    var p = s.split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function nextMilestone() {
    var start = startDateObj();
    var days = daysSince();
    if (!start || !days) return null;
    var today = new Date();
    var t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var cands = [];

    /* 下一个整百天（今天正好是整百天就算今天） */
    var hundred = (days % 100 === 0) ? days : Math.ceil(days / 100) * 100;
    cands.push({
      date: new Date(start.getFullYear(), start.getMonth(), start.getDate() + (hundred - 1)),
      label: '第 ' + hundred + ' 天'
    });

    /* 下一个周年 */
    var years = t0.getFullYear() - start.getFullYear();
    var anniv = new Date(start.getFullYear() + years, start.getMonth(), start.getDate());
    if (anniv.getTime() < t0.getTime()) {
      years += 1;
      anniv = new Date(start.getFullYear() + years, start.getMonth(), start.getDate());
    }
    cands.push({ date: anniv, label: years + ' 周年' });

    cands.sort(function (a, b) { return a.date.getTime() - b.date.getTime(); });
    var pick = cands[0];
    var diff = Math.round((new Date(pick.date.getFullYear(), pick.date.getMonth(), pick.date.getDate()) - t0) / 86400000);
    return { label: pick.label, days: diff };
  }

  function dailyQuote() {
    var list = (CFG.quotes && CFG.quotes.length) ? CFG.quotes : [];
    if (!list.length) return '';
    var today = new Date();
    var dayIndex = Math.floor(new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() / 86400000);
    return String(list[(dayIndex + quoteOffset) % list.length]);
  }
  function nextQuote() {
    var list = (CFG.quotes && CFG.quotes.length) ? CFG.quotes : [];
    if (list.length < 2) return;
    quoteOffset = (quoteOffset + 1) % list.length;
    var quoteEl = $('statQuote');
    if (quoteEl) {
      quoteEl.style.opacity = '0.35';
      quoteEl.textContent = dailyQuote();
      setTimeout(function () { if (quoteEl) quoteEl.style.opacity = '1'; }, 120);
    }
  }
  function renderTimeGreeting() {
    var el = document.querySelector('.space-eyebrow');
    if (!el) return;
    var h = new Date().getHours();
    var text = '小鱼和小猫 · 一直在一起';
    if (h >= 5 && h < 11) text = '早安，小鱼和小猫 · 新的一天也要开心';
    else if (h >= 11 && h < 14) text = '午安，小鱼和小猫 · 记得好好吃午饭';
    else if (h >= 14 && h < 18) text = '下午好，小鱼和小猫 · 慢慢收集心动';
    else if (h >= 18 && h < 22) text = '傍晚好，小鱼和小猫 · 晚风在替我想你';
    else text = '夜深了，小鱼和小猫 · 早点休息做好梦';
    el.textContent = text;
  }
  function renderToolBadges() {
    var setSub = function (tool, txt) {
      var el = document.querySelector('[data-space-tool="' + tool + '"] .tool-copy small');
      if (el) el.textContent = txt;
    };
    var wTotal = state.wishes.length;
    var wDone = state.wishes.filter(function (w) { return w.done; }).length;
    setSub('wishes', wTotal ? ('已实现 ' + wDone + ' / ' + wTotal + ' 个愿望') : '想一起去做的事');
    setSub('notes', state.notes.length ? ('已攒下 ' + state.notes.length + ' 张温暖便签') : '留一句给彼此的话');
    var pendingRem = state.reminders.filter(function (r) { return !r.done; }).length;
    if (state.timer.running) {
      setSub('utilities', state.timer.mode === 'countup' ? '正向计时正在运行中' : '番茄钟专注进行中');
    } else {
      setSub('utilities', pendingRem ? (pendingRem + ' 条待办提醒 · 番茄钟') : '番茄钟与重要小事');
    }
    var decLen = (state.mood.decide && state.mood.decide.length) ? state.mood.decide.length : DEFAULT_DECIDE.length;
    setSub('decide', decLen + ' 支约会签 · 今天去哪玩');
  }

  function renderStats() {
    renderTimeGreeting();
    renderToolBadges();
    var msEl = $('statMilestone');
    var msSub = $('statMilestoneSub');
    var memEl = $('statMemory');
    var memSub = $('statMemorySub');
    var quoteEl = $('statQuote');
    if (!msEl && !memEl && !quoteEl) return;

    var ms = nextMilestone();
    if (msEl) msEl.textContent = ms ? ms.label : '还没设置';
    if (msSub) {
      if (!ms) msSub.textContent = '去「设置」里填开始日期';
      else if (ms.days === 0) msSub.textContent = '就是今天 🎉';
      else msSub.textContent = '还有 ' + ms.days + ' 天';
    }

    var latest = gallery()[0];
    if (memEl) memEl.textContent = latest ? (latest.title || '一段回忆') : '还没有';
    if (memSub) memSub.textContent = latest ? when(latest.at) : '去「我们的回忆」放一张';

    if (quoteEl) {
      var q = dailyQuote();
      quoteEl.textContent = q || '';
      var card = quoteEl.parentNode;
      if (card) card.hidden = !q;
    }
    renderHomeMood();
  }

  function renderHomeMood() {
    var missEl = $('missCount');
    if (missEl) {
      var mc = state.mood.missCount || 0;
      missEl.textContent = mc ? ('已想彼此 ' + mc + ' 次') : '点一下告诉 TA';
    }
    var emojiEl = $('moodEmoji');
    var textEl = $('moodText');
    if (emojiEl && textEl) {
      var map = state.mood.moods || {};
      var latest = null;
      Object.keys(map).forEach(function (k) {
        var m = map[k];
        if (m && m.label && (!latest || (m.at || 0) > (latest.at || 0))) {
          latest = { who: k, emoji: m.emoji || '✨', label: m.label, at: m.at || 0 };
        }
      });
      if (latest) {
        emojiEl.textContent = latest.emoji;
        textEl.textContent = identityLabel(latest.who) + '：' + latest.label;
      } else {
        emojiEl.textContent = '✨';
        textEl.textContent = '今日心情';
      }
    }
  }

  function triggerMiss() {
    optimistic('mood', function (doc) {
      var next = (doc && typeof doc === 'object') ? doc : {};
      next.missCount = (Number(next.missCount) || 0) + 1;
      next.lastMissBy = identity();
      next.lastMissAt = Date.now();
      return next;
    }).then(function () {
      renderHomeMood();
      toast('已把想念传给 TA 啦（共 ' + state.mood.missCount + ' 次）');
    });
  }

  /* ---------------- 同步状态 ---------------- */
  function statusText() {
    var st = S.status();
    if (!st.configured) return '只存在这台设备';
    if (!st.secure) return '这个浏览器不支持加密';
    if (st.locked) return st.writable ? '等待空间密码' : '本机模式 · 还没贴写入密钥';
    if (!st.online) return st.pending ? '离线 · ' + st.pending + ' 条待上传' : '离线中';
    if (st.pending) return '待上传 ' + st.pending + ' 条';
    if (!st.lastSync) return '正在连接';
    var d = new Date(st.lastSync);
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return '已同步 · ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function renderSyncChip() {
    var chip = $('syncChip');
    if (!chip) return;
    var st = S.status();
    /* 没有接云端的时候标签就藏起来，别占地方 */
    if (!st.configured) {
      chip.hidden = true;
      chip.textContent = '';
      return;
    }
    chip.hidden = false;
    chip.textContent = statusText();
    chip.classList.toggle('is-offline', !st.online || st.locked);
    chip.title = st.locked
      ? '输入空间密码后才会解密云端内容'
      : '内容加密存在 GitHub 仓库，两台设备看到的是同一份';
  }

  /* ---------------- 回忆：照片来自 GitHub 仓库的 photos/ 文件夹 ----------------
     照片本身就是线上资源，所以「回忆」= 仓库里的照片 + 本地给它们配的文字。 */
  function photoStore() {
    return global.PhotoStore || null;
  }

  function gallery() {
    var ps = photoStore();
    var photos = (ps && ps.enabled) ? ps.cached() : [];
    var byPhoto = {};
    state.memories.forEach(function (r) { if (r && r.photoName) byPhoto[r.photoName] = r; });

    var items = photos.map(function (p) {
      var r = byPhoto[p.name];
      return {
        key: p.name,
        name: p.name,
        sha: p.sha,
        photo: p.url,
        title: (r && r.title) || '',
        text: (r && r.text) || '',
        at: (r && r.at) || p.at,
        by: (r && r.by) || ''
      };
    });

    /* 只有文字、没有照片的回忆也要显示；
       照片还在上传（索引里还没有）的回忆也要显示，用本机那张图顶住 */
    var known = {};
    photos.forEach(function (p) { known[p.name] = true; });
    state.memories.forEach(function (r) {
      if (!r.photoName) {
        items.push({ key: r.id, id: r.id, name: '', sha: '', photo: '', title: r.title, text: r.text, at: r.at, by: r.by });
        return;
      }
      if (known[r.photoName]) return;                       /* 索引里有，上面已经放过了 */
      var preview = ps && ps.preview ? ps.preview(r.photoName) : '';
      if (!preview) return;                                 /* 真没有图就等它传完再说 */
      items.push({
        key: r.photoName,
        name: r.photoName,
        sha: '',
        photo: preview,
        pending: true,
        title: r.title,
        text: r.text,
        at: r.at,
        by: r.by
      });
    });

    items.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return items;
  }

  /* ---------------- 面板渲染 ---------------- */
  function intro(title, sub) {
    return '<div class="drawer-intro"><span>' + esc(title) + '</span><small>' + esc(sub) + '</small></div>';
  }
  function empty(icon, title, copy) {
    return '<div class="panel-empty"><span class="panel-empty-icon">' + icon + '</span><b>' + esc(title) + '</b><p>' + esc(copy) + '</p></div>';
  }

  function renderWishes() {
    var total = state.wishes.length;
    var done = state.wishes.filter(function (w) { return w.done; }).length;
    var pct = total ? Math.round((done / total) * 100) : 0;
    var html = '<div class="wish-progress-card">' +
      '<div class="wish-progress-top"><b>想和你一起做的事</b><span>' + done + ' / ' + total + ' 已实现</span></div>' +
      '<div class="wish-progress-bar"><div class="wish-progress-fill" style="width:' + pct + '%"></div></div>' +
      '</div>';
    html += '<div class="wish-compose"><div class="panel-inline-form"><input class="bubu-field" id="wishInput" type="text" maxlength="60" placeholder="写一件想一起做的小事">' +
      '<button class="bubu-primary" type="button" data-wish-add>加上</button></div>' +
      '<div class="wish-cats">' +
      ['日常', '去玩', '美食'].map(function (c) {
        return '<button type="button" class="wish-cat-pill' + (wishDraftCat === c ? ' is-on' : '') + '" data-wish-cat="' + c + '">' + c + '</button>';
      }).join('') +
      '</div>' +
      '<div class="wish-ideas"><span>灵感：</span>' +
      WISH_IDEAS.map(function (idea) {
        return '<button type="button" data-wish-idea="' + esc(idea.cat + '|' + idea.text) + '">' + esc(idea.text) + '</button>';
      }).join('') +
      '</div></div>';

    var counts = { all: total, '去玩': 0, '美食': 0, '日常': 0, done: done };
    state.wishes.forEach(function (w) {
      var c = w.cat || '日常';
      if (counts[c] !== undefined) counts[c] += 1;
    });
    html += '<div class="wish-filters">' +
      [['all', '全部'], ['去玩', '去玩'], ['美食', '美食'], ['日常', '日常'], ['done', '已实现']].map(function (pair) {
        return '<button type="button" class="wish-filter-chip' + (wishFilter === pair[0] ? ' is-on' : '') + '" data-wish-filter="' + pair[0] + '">' + pair[1] + ' <b>' + counts[pair[0]] + '</b></button>';
      }).join('') +
      '</div>';

    if (!total) {
      html += empty('✦', '清单还是空的', '「去看一次海」「学会做那道菜」，随便写一件。');
    } else {
      var items = state.wishes.filter(function (w) {
        if (wishFilter === 'all') return true;
        if (wishFilter === 'done') return !!w.done;
        return (w.cat || '日常') === wishFilter;
      }).sort(function (a, b) {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        return (b.at || 0) - (a.at || 0);
      });
      if (!items.length) {
        html += empty('✦', '这一类还没有愿望', '切回「全部」看看，或者先写一个。');
      } else {
        html += '<ul class="wish-list">';
        items.forEach(function (item) {
          var cat = item.cat || '日常';
          html += '<li class="wish-row' + (item.done ? ' is-done' : '') + '">' +
            '<button class="wish-check" type="button" data-wish-toggle="' + esc(item.id) + '" aria-label="标记完成">' + (item.done ? '✓' : '') + '</button>' +
            '<div class="wish-main"><span class="wish-text">' + esc(item.text) + '</span>' +
            '<div class="wish-meta"><span class="wish-badge">' + esc(cat) + '</span>' +
            '<small class="wish-by">' + esc(item.done ? ((identityLabel(item.doneBy) || identityLabel(item.by)) + ' · 已实现') : (identityLabel(item.by) + (item.at ? ' · ' + when(item.at) : ''))) + '</small></div></div>' +
            (item.done ? '<button class="wish-mem-btn" type="button" data-wish-to-memory="' + esc(item.text) + '" title="记进回忆">记回忆</button>' : '') +
            '<button class="panel-del" type="button" data-wish-del="' + esc(item.id) + '" aria-label="删除">×</button>' +
            '</li>';
        });
        html += '</ul>';
      }
    }
    return html;
  }

  function renderNotes() {
    var html = intro('便签', '写下的便签会立刻出现在对方的首页');
    html += '<div class="note-compose"><textarea class="bubu-field bubu-note-field" id="noteInput" rows="4" maxlength="200" placeholder="写下今天想说的话……"></textarea>' +
      '<div class="note-quick-bar"><div class="note-colors">' +
      [['yellow', '奶油黄'], ['pink', '樱花粉'], ['blue', '晴空蓝'], ['mint', '薄荷绿']].map(function (c) {
        return '<button type="button" class="note-color-dot note-c-' + c[0] + (noteDraftColor === c[0] ? ' is-on' : '') + '" data-note-color="' + c[0] + '" title="' + c[1] + '" aria-label="' + c[1] + '"></button>';
      }).join('') +
      '</div><div class="note-moods">' +
      NOTE_PHRASES.map(function (pair) {
        return '<button type="button" class="note-mood-btn" data-note-mood="' + esc(pair[1]) + '">' + esc(pair[0]) + '</button>';
      }).join('') +
      '</div></div>' +
      '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-note-save>贴到首页</button>' +
      '<span class="panel-count">共 <b>' + state.notes.length + '</b> 张</span></div></div>';
    if (!state.notes.length) {
      html += empty('✎', '还没有便签', '第一张便签贴在首页，对方一进来就能看见。');
    } else {
      var items = state.notes.slice().sort(function (a, b) {
        if (!!a.pin !== !!b.pin) return a.pin ? -1 : 1;
        return (b.at || 0) - (a.at || 0);
      });
      html += '<ul class="note-list">';
      items.forEach(function (item) {
        var c = item.color || 'yellow';
        html += '<li class="note-row note-c-' + esc(c) + (item.pin ? ' is-pinned' : '') + '">' +
          '<div class="note-body"><p>' + esc(item.text) + '</p><small>' + esc(when(item.at)) + (item.by ? ' · ' + esc(identityLabel(item.by)) : '') + '</small></div>' +
          '<div class="note-tools"><button type="button" data-note-pin="' + esc(item.id) + '" aria-label="' + (item.pin ? '取消置顶' : '置顶') + '">' + (item.pin ? '★' : '☆') + '</button>' +
          '<button class="panel-del" type="button" data-note-del="' + esc(item.id) + '" aria-label="删除">×</button></div>' +
          '</li>';
      });
      html += '</ul>';
    }
    return html;
  }

  function renderReminders() {
    var html = intro('温柔提醒', '提醒也存在云端，谁都可以加、都可以删');
    html += '<div class="bubu-reminder-form">' +
      '<input class="bubu-field" id="reminderText" type="text" maxlength="60" placeholder="提醒内容">' +
      '<input class="bubu-field" id="reminderTime" type="datetime-local">' +
      '<div class="quick-pills">' +
      '<button type="button" data-rem-quick="1h">1 小时后</button>' +
      '<button type="button" data-rem-quick="tonight">今晚 21:00</button>' +
      '<button type="button" data-rem-quick="tomorrow">明天 09:00</button>' +
      '</div>' +
      '<button class="bubu-primary" type="button" data-reminder-add>添加提醒</button></div>';
    if (!state.reminders.length) {
      html += empty('♧', '还没有提醒', '给未来的你们留一句话吧。');
      return html;
    }
    var items = state.reminders.slice().sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      return (a.at || 0) - (b.at || 0);
    });
    html += '<div class="bubu-reminder-list">';
    items.forEach(function (item) {
      var overdue = !item.done && Number(item.at) <= Date.now();
      html += '<div class="bubu-reminder-row' + (item.done ? ' is-done' : '') + (overdue ? ' is-overdue' : '') + '">' +
        '<button class="wish-check" type="button" data-reminder-toggle="' + esc(item.id) + '" aria-label="标记完成">' + (item.done ? '✓' : '') + '</button>' +
        '<span>' + esc(item.text) + '<small>' + esc(when(item.at)) + (item.done ? ' · 已完成' : (overdue ? ' · 已到时间' : '')) + (item.by ? ' · ' + esc(identityLabel(item.by)) : '') + '</small></span>' +
        '<button class="panel-del" type="button" data-reminder-del="' + esc(item.id) + '" aria-label="删除提醒">×</button>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  function timerRemaining() {
    if (!state.timer.running) return 0;
    return Math.max(0, Math.ceil((state.timer.endsAt - Date.now()) / 1000));
  }
  function timerElapsed() {
    var base = Math.max(0, Number(state.timer.elapsed) || 0);
    if (!state.timer.running || !state.timer.startedAt) return base;
    return Math.max(0, base + Math.floor((Date.now() - state.timer.startedAt) / 1000));
  }
  function fmt(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0));
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    if (s >= 3600) {
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      return pad(h) + ':' + pad(m) + ':' + pad(s % 60);
    }
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }
  function renderTimer() {
    var isCountup = state.timer.mode === 'countup';
    var html = intro('一起专注一会儿', '倒计时与正向计时状态都在云端，另一边也看得到');
    html += '<div class="timer-kind-tabs">' +
      '<button type="button" class="' + (!isCountup ? 'is-on' : '') + '" data-timer-kind="countdown">倒计时</button>' +
      '<button type="button" class="' + (isCountup ? 'is-on' : '') + '" data-timer-kind="countup">正向计时</button>' +
      '</div>';

    if (isCountup) {
      var elapsed = timerElapsed();
      var secPct = state.timer.running ? Math.round(((elapsed % 60) / 60) * 100) : 0;
      html += '<div class="bubu-timer-card">' +
        '<span class="bubu-timer-mode">' + (state.timer.running ? '正向计时中' : (elapsed > 0 ? '已暂停' : '准备开始')) + '</span>' +
        '<strong id="panelTimerClock">' + fmt(elapsed) + '</strong>' +
        '<div class="timer-bar"><div class="timer-bar-fill" id="panelTimerBar" style="width:' + secPct + '%"></div></div>' +
        '<p class="timer-countup-hint">从 00:00 开始累计，适合不限时学习、看书或一起发呆</p>' +
        '</div>';
      html += '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-timer-toggle>' +
        (state.timer.running ? '暂停' : (elapsed > 0 ? '继续' : '开始计时')) + '</button><button type="button" data-timer-reset>清零</button></div>';
      if (state.timer.running && state.timer.by) {
        html += '<p class="panel-note">这一轮正向计时是 ' + esc(identityLabel(state.timer.by)) + ' 开的。</p>';
      }
      return html;
    }

    var remaining = timerRemaining();
    var totalSec = state.timer.duration || 1500;
    var pct = state.timer.running ? Math.max(0, Math.min(100, Math.round(((totalSec - remaining) / totalSec) * 100))) : 0;
    var mode = state.timer.mode === 'break' ? '休息' : '专注';
    html += '<div class="bubu-timer-card">' +
      '<span class="bubu-timer-mode">' + (state.timer.running ? mode + '中' : '还没开始') + '</span>' +
      '<strong id="panelTimerClock">' + (state.timer.running ? fmt(remaining) : fmt(totalSec)) + '</strong>' +
      '<div class="timer-bar"><div class="timer-bar-fill" id="panelTimerBar" style="width:' + pct + '%"></div></div>' +
      '<div class="quick-pills">' +
      '<button type="button" data-timer-preset="15">15 分钟</button>' +
      '<button type="button" data-timer-preset="25">25 分钟</button>' +
      '<button type="button" data-timer-preset="45">45 分钟</button>' +
      '<button type="button" data-timer-preset="5-break">休息 5 分</button>' +
      '</div>' +
      '<label>自定义分钟 <input class="bubu-number" id="timerMinutes" type="number" min="1" max="120" value="' +
      Math.max(1, Math.round(totalSec / 60)) + '"></label></div>';
    html += '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-timer-toggle>' +
      (state.timer.running ? '暂停' : '开始') + '</button><button type="button" data-timer-reset>重置</button></div>';
    if (state.timer.running && state.timer.by) {
      html += '<p class="panel-note">这一轮是 ' + esc(identityLabel(state.timer.by)) + ' 开的，' + fmt(remaining) + ' 之后结束。</p>';
    }
    return html;
  }

  /* 照片仓库的状态（异步，渲染完再填） */
  function fillPhotoStats() {
    var el = $('photoStats');
    if (!el) return;
    var ps = photoStore();
    if (!ps || !ps.enabled) {
      el.textContent = 'config.js 里还没配 storage.repo，照片没地方放';
      return;
    }
    if (!S.hasKey || !S.hasKey()) {
      el.textContent = '还没解锁：输入空间密码后照片才会解密';
      return;
    }
    var rows = ps.cached();
    el.textContent = (ps.hasToken() ? '可以上传' : '只读（没贴写入密钥）') +
      ' · 仓库里已有 ' + rows.length + ' 张照片' +
      (ps.lastError() ? ' · ' + ps.lastError() : '');
  }

  function renderSettings() {
    var ms = nextMilestone();
    var days = daysSince();
    var html = '<div class="setting-card"><div class="setting-block"><b>我是</b><div class="identity-row">';
    [['cat', '小猫'], ['fish', '小鱼'], ['us', '我们']].forEach(function (pair) {
      html += '<button type="button" class="identity-chip' + (identity() === pair[0] ? ' is-active' : '') + '" data-identity="' + pair[0] + '">' + pair[1] + '</button>';
    });
    html += '</div><small>只影响这台设备上显示的署名</small></div>' +
      '<div class="setting-block" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--sp-line);"><b>恋爱开始日期</b>' +
      '<div class="panel-inline-form"><input class="bubu-field" id="startDate" type="date" value="' + esc(state.profile.startDate || '') + '">' +
      '<button class="bubu-primary" type="button" data-profile-save>保存</button></div>' +
      '<small>' + (days && ms ? '已经在一起第 ' + days + ' 天 · 下一个里程碑「' + esc(ms.label) + '」还有 ' + ms.days + ' 天' : '首页的「一起走过第几天」和纪念日都按这一天算') + '</small></div></div>';

    var ps = photoStore();
    var hasTok = !!(ps && ps.hasToken && ps.hasToken());
    html += '<div class="setting-card"><div class="setting-block"><b>云端写入权限</b>' +
      '<p class="panel-note" id="photoStats">正在检查…</p>' +
      '<details style="margin-top:8px;"><summary style="cursor:pointer;font-size:11px;color:var(--sp-muted);">' +
      (hasTok ? '已由空间密码自动解锁 · 点此可更换密钥' : '手动填写 GitHub 写入密钥（可选）') + '</summary>' +
      '<div style="margin-top:8px;">' +
      '<input class="bubu-field" id="ghToken" type="password" autocomplete="off" spellcheck="false" placeholder="GitHub 写入密钥（保存后自动加密同步给所有设备）">' +
      '<div class="bubu-form-actions">' +
      '<button class="bubu-primary" type="button" data-photo-token-save>保存密钥</button>' +
      '<button type="button" data-photo-refresh>立即同步</button>' +
      '<button type="button" data-photo-token-clear>清除</button></div>' +
      '</div></details>' +
      '<small>' + (ps && ps.enabled
        ? '输对空间密码后即可直接同步到 <code>' + esc(ps.repo) + '</code> 的 <code>' + esc(S.config.branch) + '</code> 分支'
        : '先在 config.js 里配好 storage.repo') + '</small></div>' +
      '<div class="setting-block" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--sp-line);"><b>空间密码</b>' +
      '<input class="bubu-field" id="oldPassword" type="password" autocomplete="current-password" placeholder="现在的密码">' +
      '<input class="bubu-field" id="newPassword" type="password" autocomplete="new-password" placeholder="新密码（至少 4 位）">' +
      '<input class="bubu-field" id="newPassword2" type="password" autocomplete="new-password" placeholder="再输一次新密码">' +
      '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-password-save>改密码</button></div>' +
      '<small>只换包裹密钥的那一层，仓库里的文件不会重新上传；改完两台设备都要用新密码</small></div>';

    if (S.configured) {
      html += '<div class="setting-block" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--sp-line);"><b>同步与自检</b>' +
        '<p class="panel-note" id="syncDetail">' + esc(statusText()) + ' · ' + esc(S.config.repo + ' · ' + S.config.branch) + '</p>' +
        '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-sync-now>立即同步</button>' +
        '<button type="button" data-sync-test>云端自检</button></div>' +
        '<div class="selftest-out" id="selftestOut" hidden></div></div>';
    }
    html += '</div>';

    html += '<div class="setting-card"><div class="setting-block"><b>布布与本机偏好</b>' +
      '<p class="panel-note" style="margin:4px 0 10px;">声音、泡泡特效、自动换动作与安静模式保存在当前设备。</p>' +
      '<div class="bubu-form-actions" style="margin-top:0;"><button type="button" data-open-drawer="bubu">调整布布偏好</button>' +
      '<button type="button" data-open-drawer="actions">打开动作库</button></div></div></div>';

    if (global.AppUpdater && global.AppUpdater.renderCard) {
      html += global.AppUpdater.renderCard();
    }

    return html;
  }

  function renderMood() {
    var map = state.mood.moods || {};
    var mine = map[identity()] || null;
    var html = intro('今天的心情', '选一个此刻的状态，另一台设备打开就能看见');
    html += '<div class="mood-grid">';
    MOOD_LIST.forEach(function (pair) {
      var on = mine && mine.label === pair[1];
      html += '<button type="button" class="mood-choice' + (on ? ' is-on' : '') + '" data-mood-pick="' + esc(pair[0] + '|' + pair[1]) + '">' +
        '<span>' + pair[0] + '</span><b>' + pair[1] + '</b></button>';
    });
    html += '</div>';
    var pairs = [['cat', '小猫'], ['fish', '小鱼'], ['us', '我们']].filter(function (p) { return map[p[0]] && map[p[0]].label; });
    if (pairs.length) {
      html += '<div class="mood-board">';
      pairs.forEach(function (p) {
        var m = map[p[0]];
        html += '<div class="mood-board-row"><span>' + esc(m.emoji || '✨') + '</span><b>' + p[1] + ' · ' + esc(m.label) + '</b><small>' + esc(when(m.at)) + '</small></div>';
      });
      html += '</div>';
    }
    html += '<div class="mood-miss-summary">累计心动想念：<b>' + (state.mood.missCount || 0) + '</b> 次' +
      (state.mood.lastMissAt ? (' · 最近 ' + esc(identityLabel(state.mood.lastMissBy)) + ' ' + esc(when(state.mood.lastMissAt))) : '') + '</div>';
    return html;
  }

  function renderDecide() {
    var opts = state.mood.decide && state.mood.decide.length ? state.mood.decide : DEFAULT_DECIDE;
    var html = intro('心动抽签', '不知道吃什么或去哪玩时，交给小转盘决定吧');
    html += '<div class="decide-stage">' +
      '<span class="decide-kicker">TODAY\'S PICK</span>' +
      '<strong id="decideResult">' + esc(decidePicked || '点下面抽一个') + '</strong>' +
      '<div class="decide-actions">' +
      '<button class="bubu-primary decide-spin-btn" type="button" data-decide-spin>✦ 帮我们选一个</button>' +
      (decidePicked ? '<button type="button" data-decide-wish>加入愿望清单</button>' : '') +
      '</div></div>';
    html += '<div class="panel-inline-form" style="margin:14px 0 10px;"><input class="bubu-field" id="decideInput" type="text" maxlength="24" placeholder="加一个备选（如：看夜景）">' +
      '<button class="bubu-primary" type="button" data-decide-add>添加</button></div>';
    html += '<div class="decide-bar">' +
      '<span>当前签筒共 ' + opts.length + ' 支签</span>' +
      '<div class="decide-bar-btns">' +
      '<button type="button" data-decide-toggle>' + (decideExpanded ? '收起签筒' : '查看全部签') + '</button>' +
      '<button type="button" data-decide-reset>补充100签</button>' +
      '</div></div>';
    if (decideExpanded) {
      html += '<div class="decide-tags">';
      opts.forEach(function (opt, idx) {
        html += '<span class="decide-tag"><b>' + esc(opt) + '</b><button type="button" data-decide-del="' + idx + '" aria-label="删除">×</button></span>';
      });
      html += '</div>';
    }
    return html;
  }

  /* ---------------- 面板入口 ---------------- */
  function renderPanel(name, el) {
    if (!el) return false;
    currentPanel = name;
    currentBody = el;
    var html = null;
    if (name === 'wishes') html = renderWishes();
    else if (name === 'notes') html = renderNotes();
    else if (name === 'reminders') html = renderReminders();
    else if (name === 'timer') html = renderTimer();
    else if (name === 'mood') html = renderMood();
    else if (name === 'decide') html = renderDecide();
    else if (name === 'settings') html = renderSettings();
    if (html === null) return false;
    el.innerHTML = html;
    if (name === 'settings') fillPhotoStats();
    var title = document.getElementById('drawerTitle');
    if (title) {
      var names = {
        notes: '日常便签', wishes: '愿望清单', mood: '今日心情', decide: '心动抽签',
        reminders: '重要提醒', timer: '番茄钟', settings: '空间设置'
      };
      title.textContent = names[name] || '日常工具';
    }
    return true;
  }

  /* 云端来的变化：只有当前打开着的页或抽屉才重绘 */
  function refreshUI() {
    pullAll();
    renderDays();
    renderHomeNote();
    renderStats();
    renderSyncChip();
    var wishesPage = $('wishesPage');
    var settingsPage = $('settingsPage');
    var drawer = $('spaceDrawer');
    var active = document.activeElement;
    var targetBody = null;
    var targetName = '';
    if (wishesPage && !wishesPage.hidden) { targetName = 'wishes'; targetBody = $('wishesPageBody'); }
    else if (settingsPage && !settingsPage.hidden) { targetName = 'settings'; targetBody = $('settingsPageBody'); }
    else if (drawer && !drawer.hidden && currentPanel) { targetName = currentPanel; targetBody = currentBody; }
    if (!targetBody || !targetName) return;
    var typingInPanel = active && targetBody.contains(active) && /input|textarea|select/i.test(active.tagName);
    if (typingInPanel) return;
    renderPanel(targetName, targetBody);
  }

  /* ---------------- 各模块的写操作 ---------------- */
  /* 新增一条回忆：本地立刻出现，云端在后台写（S.apply 就是这个语义） */
  function addMemory(draft) {
    var item = stamp();
    item.title = draft.title;
    item.text = draft.text;
    item.photoName = draft.photoName || '';
    return S.apply('memories', function (doc) {
      var items = Array.isArray(doc.items) ? doc.items : [];
      items.push(item);
      return { items: items };
    });
  }

  function handleClick(e, root) {
    var target = e.target;
    if (!target || !target.closest) return false;
    var hit = function (sel) { return target.closest(sel); };

    /* 心情 & 抽签 */
    var moodPick = hit('[data-mood-pick]');
    if (moodPick) {
      var parts = moodPick.getAttribute('data-mood-pick').split('|');
      var me = identity();
      optimistic('mood', function (doc) {
        var next = (doc && typeof doc === 'object') ? doc : {};
        var map = (next.moods && typeof next.moods === 'object') ? next.moods : {};
        map[me] = { emoji: parts[0] || '✨', label: parts[1] || '开心', at: Date.now() };
        next.moods = map;
        return next;
      }).then(function () {
        haptic(12);
        renderHomeMood();
        renderPanel('mood', currentBody);
        toast('心情已更新：' + (parts[0] || '') + ' ' + (parts[1] || ''));
      });
      return true;
    }
    if (hit('[data-decide-spin]')) {
      var pool = state.mood.decide && state.mood.decide.length ? state.mood.decide : DEFAULT_DECIDE;
      if (!pool.length) return true;
      var chosen = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && chosen === decidePicked) {
        chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
      }
      if (handleClick._spinTimer) { clearTimeout(handleClick._spinTimer); handleClick._spinTimer = 0; }
      haptic(8);
      var resEl = $('decideResult');
      if (resEl && pool.length > 1) {
        var steps = 9;
        var stepIdx = 0;
        var delays = [45, 50, 55, 65, 75, 90, 105, 125, 145];
        resEl.classList.remove('is-pop');
        resEl.classList.add('is-rolling');
        (function tick() {
          var liveEl = $('decideResult');
          if (!liveEl) { decidePicked = chosen; return; }
          if (stepIdx < steps) {
            liveEl.textContent = pool[Math.floor(Math.random() * pool.length)];
            handleClick._spinTimer = setTimeout(tick, delays[stepIdx++]);
          } else {
            handleClick._spinTimer = 0;
            decidePicked = chosen;
            haptic(18);
            renderPanel('decide', currentBody);
            var finalEl = $('decideResult');
            if (finalEl) {
              finalEl.classList.add('is-pop');
              setTimeout(function () { if (finalEl) finalEl.classList.remove('is-pop'); }, 520);
            }
          }
        })();
      } else {
        decidePicked = chosen;
        haptic(16);
        renderPanel('decide', currentBody);
      }
      return true;
    }
    if (hit('[data-decide-wish]') && decidePicked) {
      var wItem = stamp();
      wItem.text = decidePicked;
      wItem.cat = '去玩';
      wItem.done = false;
      optimistic('wishes', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.push(wItem);
        return { items: items };
      }).then(function () { toast('已把「' + decidePicked + '」加入愿望清单'); });
      return true;
    }
    if (hit('[data-decide-toggle]')) {
      decideExpanded = !decideExpanded;
      renderPanel('decide', currentBody);
      return true;
    }
    if (hit('[data-decide-reset]')) {
      optimistic('mood', function (doc) {
        var next = (doc && typeof doc === 'object') ? doc : {};
        var cur = Array.isArray(next.decide) ? next.decide : [];
        var merged = DEFAULT_DECIDE.slice();
        cur.forEach(function (x) {
          if (x && LEGACY_DECIDE.indexOf(x) < 0 && merged.indexOf(x) < 0) merged.push(x);
        });
        next.decide = merged;
        return next;
      }).then(function () {
        toast('已补充 100 支精选约会签');
        renderPanel('decide', currentBody);
      });
      return true;
    }
    if (hit('[data-decide-add]')) {
      var di = $('decideInput');
      var dText = di ? di.value.trim() : '';
      if (!dText) { toast('先写一个备选项'); return true; }
      optimistic('mood', function (doc) {
        var next = (doc && typeof doc === 'object') ? doc : {};
        var list = (Array.isArray(next.decide) && next.decide.length && !isLegacyDecide(next.decide)) ? next.decide.slice() : DEFAULT_DECIDE.slice();
        if (list.indexOf(dText) < 0) list.push(dText);
        next.decide = list;
        return next;
      }).then(function () { renderPanel('decide', currentBody); });
      return true;
    }
    var decDel = hit('[data-decide-del]');
    if (decDel) {
      var dIdx = Number(decDel.getAttribute('data-decide-del'));
      optimistic('mood', function (doc) {
        var next = (doc && typeof doc === 'object') ? doc : {};
        var list = (Array.isArray(next.decide) && next.decide.length && !isLegacyDecide(next.decide)) ? next.decide.slice() : DEFAULT_DECIDE.slice();
        if (!isNaN(dIdx)) list.splice(dIdx, 1);
        next.decide = list;
        return next;
      }).then(function () { renderPanel('decide', currentBody); });
      return true;
    }

    /* 愿望 */
    var wishIdeaBtn = hit('[data-wish-idea]');
    if (wishIdeaBtn) {
      var parts = (wishIdeaBtn.getAttribute('data-wish-idea') || '').split('|');
      if (parts[0]) wishDraftCat = parts[0];
      var iText = parts.slice(1).join('|');
      renderPanel('wishes', currentBody);
      var wiIdea = $('wishInput');
      if (wiIdea) {
        wiIdea.value = iText;
        try { wiIdea.focus(); } catch (e) { /* 忽略 */ }
      }
      return true;
    }
    var wishCatBtn = hit('[data-wish-cat]');
    if (wishCatBtn) {
      wishDraftCat = wishCatBtn.getAttribute('data-wish-cat') || '日常';
      var val = ($('wishInput') && $('wishInput').value) || '';
      renderPanel('wishes', currentBody);
      if ($('wishInput')) $('wishInput').value = val;
      return true;
    }
    var wishFilterBtn = hit('[data-wish-filter]');
    if (wishFilterBtn) {
      wishFilter = wishFilterBtn.getAttribute('data-wish-filter') || 'all';
      renderPanel('wishes', currentBody);
      return true;
    }
    var wishMemBtn = hit('[data-wish-to-memory]');
    if (wishMemBtn) {
      if (global.Memories && global.Memories.open) {
        global.Memories.open();
        toast('在回忆里记下「' + wishMemBtn.getAttribute('data-wish-to-memory') + '」吧');
      }
      return true;
    }
    if (hit('[data-wish-add]')) {
      var wi = $('wishInput');
      var text = wi ? wi.value.trim() : '';
      if (!text) { toast('写一件想一起做的事'); return true; }
      var wish = stamp();
      wish.text = text;
      wish.cat = wishDraftCat || '日常';
      wish.done = false;
      optimistic('wishes', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.push(wish);
        return { items: items };
      }).then(function () { toast('加进清单啦'); renderPanel('wishes', currentBody); });
      return true;
    }
    var wishToggle = hit('[data-wish-toggle]');
    if (wishToggle) {
      var wid = wishToggle.getAttribute('data-wish-toggle');
      var becameDone = false;
      optimistic('wishes', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.forEach(function (it) {
          if (it.id !== wid) return;
          it.done = !it.done;
          becameDone = !!it.done;
          it.doneAt = it.done ? Date.now() : 0;
          it.doneBy = it.done ? identity() : '';
        });
        return { items: items };
      }).then(function () {
        haptic(becameDone ? 16 : 8);
        renderPanel('wishes', currentBody);
        if (becameDone) toast('又一起实现了一个小愿望 ✨');
      });
      return true;
    }
    var wishDel = hit('[data-wish-del]');
    if (wishDel) {
      undoableDelete('wishes', wishDel.getAttribute('data-wish-del'), 'wishes', '这条愿望');
      return true;
    }

    /* 便签 */
    var noteColorBtn = hit('[data-note-color]');
    if (noteColorBtn) {
      noteDraftColor = noteColorBtn.getAttribute('data-note-color') || 'yellow';
      var nVal = ($('noteInput') && $('noteInput').value) || '';
      renderPanel('notes', currentBody);
      if ($('noteInput')) $('noteInput').value = nVal;
      return true;
    }
    var noteMoodBtn = hit('[data-note-mood]');
    if (noteMoodBtn) {
      var niMood = $('noteInput');
      var moodWord = noteMoodBtn.getAttribute('data-note-mood') || '';
      if (niMood && moodWord) {
        niMood.value = niMood.value ? (niMood.value + ' ' + moodWord) : moodWord;
        try { niMood.focus(); } catch (e) { /* 忽略 */ }
      }
      return true;
    }
    if (hit('[data-note-save]')) {
      var ni = $('noteInput');
      var noteText = ni ? ni.value.trim() : '';
      if (!noteText) { toast('便签还是空的'); return true; }
      var note = stamp();
      note.text = noteText;
      note.color = noteDraftColor || 'yellow';
      note.pin = true;
      optimistic('notes', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.forEach(function (it) { it.pin = false; });
        items.push(note);
        return { items: items };
      }).then(function () {
        try { global.localStorage.removeItem(NOTE_HIDDEN_KEY); } catch (e) { /* 忽略 */ }
        toast('便签贴好了，对方刷新就能看到');
        renderPanel('notes', currentBody);
      });
      return true;
    }
    var pinBtn = hit('[data-note-pin]');
    if (pinBtn) {
      var nid = pinBtn.getAttribute('data-note-pin');
      optimistic('notes', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        var turnOn = true;
        items.forEach(function (it) {
          if (it.id === nid) { turnOn = !it.pin; it.pin = turnOn; } else if (turnOn) it.pin = false;
        });
        return { items: items };
      }).then(function () { renderPanel('notes', currentBody); renderHomeNote(); });
      return true;
    }
    var noteDel = hit('[data-note-del]');
    if (noteDel) {
      undoableDelete('notes', noteDel.getAttribute('data-note-del'), 'notes', '这张便签');
      return true;
    }

    /* 提醒 */
    var remQuickBtn = hit('[data-rem-quick]');
    if (remQuickBtn) {
      var qType = remQuickBtn.getAttribute('data-rem-quick');
      var rtInput = $('reminderTime');
      if (rtInput) {
        var dt = new Date();
        if (qType === '1h') dt = new Date(Date.now() + 3600000);
        else if (qType === 'tonight') { dt.setHours(21, 0, 0, 0); if (dt.getTime() <= Date.now()) dt.setDate(dt.getDate() + 1); }
        else if (qType === 'tomorrow') { dt.setDate(dt.getDate() + 1); dt.setHours(9, 0, 0, 0); }
        var p2 = function (n) { return n < 10 ? '0' + n : String(n); };
        rtInput.value = dt.getFullYear() + '-' + p2(dt.getMonth() + 1) + '-' + p2(dt.getDate()) + 'T' + p2(dt.getHours()) + ':' + p2(dt.getMinutes());
      }
      return true;
    }
    var remToggle = hit('[data-reminder-toggle]');
    if (remToggle) {
      var ridToggle = remToggle.getAttribute('data-reminder-toggle');
      optimistic('reminders', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.forEach(function (it) {
          if (it.id === ridToggle) { it.done = !it.done; it.doneAt = it.done ? Date.now() : 0; }
        });
        return { items: items };
      }).then(function () { renderPanel('reminders', currentBody); });
      return true;
    }
    if (hit('[data-reminder-add]')) {
      var rt = $('reminderText'), rtTime = $('reminderTime');
      if (!rt || !rt.value.trim() || !rtTime || !rtTime.value) { toast('把内容和时间都填好哦'); return true; }
      var rem = stamp();
      rem.text = rt.value.trim();
      rem.at = new Date(rtTime.value).getTime();
      rem.done = false;
      optimistic('reminders', function (doc) {
        var items = Array.isArray(doc.items) ? doc.items : [];
        items.push(rem);
        return { items: items };
      }).then(function () { toast('提醒已经存到云端'); renderPanel('reminders', currentBody); });
      return true;
    }
    var remDel = hit('[data-reminder-del]');
    if (remDel) {
      undoableDelete('reminders', remDel.getAttribute('data-reminder-del'), 'reminders', '这条提醒');
      return true;
    }

    /* 番茄钟 */
    var kindBtn = hit('[data-timer-kind]');
    if (kindBtn) {
      var kind = kindBtn.getAttribute('data-timer-kind');
      if (kind === 'countup' && state.timer.mode !== 'countup') {
        watchSync(S.set('timer', { running: false, mode: 'countup', endsAt: 0, duration: 0, startedAt: 0, elapsed: 0, by: identity() }))
          .then(function () { renderPanel('timer', currentBody); });
      } else if (kind === 'countdown' && state.timer.mode === 'countup') {
        watchSync(S.set('timer', { running: false, mode: 'focus', endsAt: 0, duration: 1500, startedAt: 0, elapsed: 0, by: identity() }))
          .then(function () { renderPanel('timer', currentBody); });
      }
      return true;
    }
    var presetBtn = hit('[data-timer-preset]');
    if (presetBtn) {
      var pVal = presetBtn.getAttribute('data-timer-preset') || '25';
      var isBreak = pVal.indexOf('break') >= 0;
      var mins = parseInt(pVal, 10) || 25;
      watchSync(S.set('timer', { running: true, mode: isBreak ? 'break' : 'focus', endsAt: Date.now() + mins * 60000, duration: mins * 60, startedAt: 0, elapsed: 0, by: identity() }))
        .then(function () { toast((isBreak ? '休息 ' : '专注 ') + mins + ' 分钟开始'); renderPanel('timer', currentBody); });
      return true;
    }
    if (hit('[data-timer-toggle]')) {
      if (state.timer.mode === 'countup') {
        if (state.timer.running) {
          var curElapsed = timerElapsed();
          watchSync(S.set('timer', { running: false, mode: 'countup', endsAt: 0, duration: 0, startedAt: 0, elapsed: curElapsed, by: identity() }))
            .then(function () { renderPanel('timer', currentBody); });
        } else {
          watchSync(S.set('timer', { running: true, mode: 'countup', endsAt: 0, duration: 0, startedAt: Date.now(), elapsed: state.timer.elapsed || 0, by: identity() }))
            .then(function () { toast('正向计时开始，另一边也会看到'); renderPanel('timer', currentBody); });
        }
        return true;
      }
      if (state.timer.running) {
        var left = timerRemaining();
        watchSync(S.set('timer', { running: false, mode: state.timer.mode, endsAt: 0, duration: left || state.timer.duration, startedAt: 0, elapsed: 0, by: identity() }))
          .then(function () { renderPanel('timer', currentBody); });
      } else {
        var minutesEl = $('timerMinutes');
        var minutes = minutesEl ? Math.min(120, Math.max(1, Number(minutesEl.value) || 25)) : 25;
        watchSync(S.set('timer', { running: true, mode: 'focus', endsAt: Date.now() + minutes * 60000, duration: minutes * 60, startedAt: 0, elapsed: 0, by: identity() }))
          .then(function () { toast('专注开始，另一边也会看到'); renderPanel('timer', currentBody); });
      }
      return true;
    }
    if (hit('[data-timer-reset]')) {
      var resetMode = state.timer.mode === 'countup' ? 'countup' : 'focus';
      var resetDur = resetMode === 'countup' ? 0 : 1500;
      watchSync(S.set('timer', { running: false, mode: resetMode, endsAt: 0, duration: resetDur, startedAt: 0, elapsed: 0, by: identity() }))
        .then(function () { renderPanel('timer', currentBody); });
      return true;
    }

    /* 设置 */
    if (hit('[data-apk-check]')) {
      if (global.AppUpdater && global.AppUpdater.check) global.AppUpdater.check(false);
      return true;
    }
    if (hit('[data-apk-download]')) {
      if (global.AppUpdater && global.AppUpdater.startDownload) global.AppUpdater.startDownload();
      return true;
    }
    var idChip = hit('[data-identity]');
    if (idChip) {
      setIdentity(idChip.getAttribute('data-identity'));
      renderPanel('settings', currentBody);
      return true;
    }
    if (hit('[data-profile-save]')) {
      var sd = $('startDate');
      var value = sd ? sd.value : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) { toast('先选一个日期'); return true; }
      optimistic('profile', function (doc) {
        doc.startDate = value;
        return doc;
      }).then(function () {
        toast('开始日期记住啦');
        renderDays();
        renderStats();
        renderPanel('settings', currentBody);
      });
      return true;
    }
    if (hit('[data-photo-token-save]')) {
      var tk = $('ghToken');
      var value = tk ? tk.value.trim() : '';
      if (!value) { toast('先把密钥粘进来'); return true; }
      if (!photoStore() || !photoStore().enabled) { toast('config.js 里还没配 storage.repo'); return true; }
      toast('正在验证并加密同步新密钥…');
      var saveJob = (typeof S.updateToken === 'function')
        ? S.updateToken(value)
        : Promise.resolve().then(function () { photoStore().setToken(value); return { ok: true, syncedCloud: false }; });
      saveJob.then(function (res) {
        if (tk) tk.value = '';
        fillPhotoStats();
        renderPanel('settings', currentBody);
        /* 这台设备还没解锁过云端：贴好密钥后要重新输一次密码，才能建立 / 打开云端空间 */
        if (S.configured && (!S.hasKey || !S.hasKey())) {
          relockForPassword('密钥验证通过，再输一次空间密码：会把这台设备的内容与密钥加密同步到云端。');
          return;
        }
        toast(res && res.syncedCloud
          ? '新密钥已加密同步至云端，所有设备输密码即可自动生效'
          : '密钥验证通过，正在同步…');
        S.refresh().then(function () { refreshUI(); }, function () { /* 网络不好就算了 */ });
      }, function (err) {
        toast('保存密钥失败：' + ((err && err.message) || '请检查密钥是否有效'));
      });
      return true;
    }
    if (hit('[data-photo-token-clear]')) {
      if (photoStore()) photoStore().clearToken();
      toast('密钥已清除，这台设备只能看，不能改');
      renderPanel('settings', currentBody);
      return true;
    }
    if (hit('[data-photo-refresh]')) {
      var ps3 = photoStore();
      if (!ps3 || !ps3.enabled) { toast('config.js 里还没配 storage.repo'); return true; }
      toast('正在同步…');
      ps3.list(true).then(function (rows) {
        toast('同步完成，仓库里现在有 ' + rows.length + ' 张照片');
        renderStats();
        if (currentPanel === 'memories') renderPanel('memories', currentBody);
        else renderPanel('settings', currentBody);
      }).catch(function (err) {
        toast('同步失败：' + ((err && err.message) || '网络'));
      });
      return true;
    }
    if (hit('[data-password-save]')) {
      var oldEl = $('oldPassword'), newEl = $('newPassword'), new2El = $('newPassword2');
      var oldPwd = oldEl ? oldEl.value : '';
      var newPwd = newEl ? newEl.value : '';
      var newPwd2 = new2El ? new2El.value : '';
      if (newPwd.length < 4) { toast('新密码至少 4 位'); return true; }
      if (newPwd !== newPwd2) { toast('两次输入的新密码不一样'); return true; }
      SpaceApp.verifyPassword(oldPwd).then(function (ok) {
        if (!ok) { toast('现在的密码不对'); return; }
        var salt = S.makeSalt();
        var doc = { enabled: true, salt: salt, hash: S.hashPassword(newPwd, salt), at: Date.now() };
        /* 先把本机票据换成新的，否则“旧票据失效”的检查会把自己踢出去 */
        S.writeTicket(doc.hash.slice(0, 12));
        /* 云端：用新密码重新包裹数据密钥（文件本身不用重传） */
        var rewrap = (S.configured && S.changePassword) ? S.changePassword(newPwd) : Promise.resolve(true);
        return rewrap.then(function () {
          return S.mutate('access', function () { return doc; });
        }).then(function () {
          toast('密码改好了，另一台设备也要用新密码进来');
          renderPanel('settings', currentBody);
        }, function (err) {
          toast('改密码失败：' + ((err && err.message) || '网络'));
        });
      });
      return true;
    }
    if (hit('[data-sync-now]')) {
      toast('正在同步……');
      S.refresh().then(function (ok) {
        toast(ok ? '同步完成' : '同步失败，检查网络或云端密钥');
        refreshUI();
      });
      return true;
    }
    if (hit('[data-sync-test]')) {
      var out = $('selftestOut');
      if (out) { out.hidden = false; out.innerHTML = '<p class="panel-note">正在自检……</p>'; }
      S.selfTest().then(function (report) {
        if (!out) return;
        out.innerHTML = report.steps.map(function (s) {
          return '<p class="selftest-row ' + (s.ok ? 'is-ok' : 'is-bad') + '"><b>' + (s.ok ? '✓' : '×') + ' ' + esc(s.name) + '</b><span>' + esc(s.detail) + '</span></p>';
        }).join('');
      });
      return true;
    }
    return false;
  }

  function handleChange() {
    return false;
  }

  /* ---------------- 密码门 ---------------- */
  function accessDoc() {
    return state.access;
  }

  /* 密码同时是解密钥匙：先解锁云端（解开 meta 里的数据密钥），再比对密码哈希 */
  var unlockHint = '';
  function verifyPassword(input) {
    var fallback = String((CFG.access && CFG.access.password) || '');
    var st = S.status();
    var open;
    unlockHint = '';
    if (!S.configured || !st.secure) {
      /* 本机模式 / 浏览器不支持加密：只做密码门 */
      open = Promise.resolve(true);
    } else {
      open = S.hasSpace().then(function (exists) {
        if (!exists) {
          /* 云端还没有空间：第一次只能用 config.js 里那个密码把它建起来，
             这样两台设备第一次进来用的密码一定是同一个 */
          if (!fallback || String(input) !== fallback) return false;
          if (!S.hasToken() && !(CFG.storage && CFG.storage.encryptedToken)) {
            /* 还没有写入密钥：先按本机模式用，等贴了密钥、再解锁一次就会建立云端空间 */
            unlockHint = '';
            return true;
          }
          return S.createSpace(input).then(function () { return true; }, function (err) {
            unlockHint = '建立云端空间失败：' + ((err && err.message) || '网络不通');
            return false;
          });
        }
        return S.unlock(input).then(function () { return true; }, function () { return false; });
      }, function () {
        /* 读不到 meta（断网）：先按本机缓存进来，等有网再说 */
        return true;
      });
    }
    return open.then(function (ok) {
      if (!ok) return false;
      /* 解密成功就等于密码对了：先放人进门，云端最新内容在后台拉，
         不然要多等两三个来回（这正是「输完密码要愣一会儿」的来源） */
      var cached = state.access;
      if (cached && cached.hash) {
        if (S.hashPassword(input, cached.salt) !== cached.hash) return false;
        S.writeTicket(cached.hash.slice(0, 12));
      }
      pullAll();
      renderSyncChip();
      refreshUI();
      S.refresh().then(function () {
        pullAll();
        renderSyncChip();
        refreshUI();
        seedAccess(input);
      }, function () {
        seedAccess(input);
      });
      return true;
    });
  }

  /* 云端还没有密码记录时补一条。必须是「只创建、不覆盖」：
     两台设备同时首次进入时，后到的那台不能把对方刚设好的密码改掉。 */
  function seedAccess(input) {
    if (state.access && state.access.hash) return Promise.resolve(state.access);
    var fallback = String((CFG.access && CFG.access.password) || '');
    if (!fallback || String(input) !== fallback) return Promise.resolve(null);
    var salt = S.makeSalt();
    var seeded = { enabled: true, salt: salt, hash: S.hashPassword(fallback, salt), at: Date.now() };
    return S.mutate('access', function (remote) {
      if (remote && remote.hash) return null;
      return seeded;
    }).then(function (finalDoc) {
      var use = (finalDoc && finalDoc.hash) ? finalDoc : seeded;
      state.access = use;
      if (use.hash) S.writeTicket(use.hash.slice(0, 12));
      renderSyncChip();
      return use;
    }, function () {
      state.access = seeded;
      return seeded;
    });
  }
  /* 把密码门重新盖上来：贴好写入密钥后需要再解锁一次 */
  function relockForPassword(hint) {
    document.body.classList.remove('access-unlocked');
    var gate = $('accessGate');
    if (gate) {
      gate.classList.remove('is-unlocked');
      gate.removeAttribute('aria-hidden');
    }
    var appEl = $('app');
    if (appEl) appEl.setAttribute('aria-hidden', 'true');
    var errEl = $('accessError');
    if (errEl) errEl.textContent = hint || '请输入空间密码。';
    var pwd = $('accessPassword');
    if (pwd) {
      pwd.value = '';
      try { pwd.focus(); } catch (e) { /* 忽略 */ }
    }
  }

  function ticketMatches() {
    var ticket = S.readTicket();
    var doc = state.access;
    if (!ticket) return false;
    if (!doc || !doc.hash) return true;      /* 云端还没有密码时，旧票据继续有效 */
    return ticket === doc.hash.slice(0, 12);
  }

  /* ---------------- 提醒到点检查 ---------------- */
  function checkDueReminders() {
    var now = Date.now();
    var due = state.reminders.filter(function (it) { return !it.done && Number(it.at) <= now; });
    if (!due.length) return;
    var ids = due.map(function (it) { return it.id; });
    toast('提醒时间到：' + due[0].text);
    optimistic('reminders', function (doc) {
      var items = Array.isArray(doc.items) ? doc.items : [];
      items.forEach(function (it) {
        if (ids.indexOf(it.id) >= 0) { it.done = true; it.doneAt = now; }
      });
      return { items: items };
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    pullAll();
    renderDays();
    renderHomeNote();
    renderStats();
    renderSyncChip();

    /* 第一次打开：把 config.js 里的开始日期写进云端，之后以云端为准 */
    if (!state.profile.startDate && CFG.couple && CFG.couple.startDate) {
      var seedDate = String(CFG.couple.startDate);
      if (/^\d{4}-\d{2}-\d{2}$/.test(seedDate) && S.configured) {
        S.mutate('profile', function (doc) {
          if (!doc.startDate) doc.startDate = seedDate;
          return doc;
        });
      }
    }

    S.on('change', function (detail) {
      refreshUI();
      if (detail && detail.key === 'reminders') checkDueReminders();
    });
    S.on('status', function () { renderSyncChip(); });

    S.ready.then(function () {
      pullAll();
      refreshUI();
      checkDueReminders();
      /* 仓库里的照片：有就拿来展示，没有也不影响其他功能 */
      var ps = photoStore();
      if (ps && ps.enabled) {
        ps.list().then(function () {
          refreshUI();
        }).catch(function () { /* 网络不行就先不显示相册 */ });
      }
    });

    /* 番茄钟倒计时 / 正向计时：只刷新面板里的数字与进度条 */
    setInterval(function () {
      if (!state.timer.running) return;
      var isCu = state.timer.mode === 'countup';
      var sec = isCu ? timerElapsed() : timerRemaining();
      var text = fmt(sec);
      var clock = $('panelTimerClock');
      if (clock) clock.textContent = text;
      var bar = $('panelTimerBar');
      if (bar) {
        if (isCu) {
          bar.style.width = Math.round(((sec % 60) / 60) * 100) + '%';
        } else {
          var tot = state.timer.duration || 1500;
          bar.style.width = Math.max(0, Math.min(100, Math.round(((tot - sec) / tot) * 100))) + '%';
        }
      }
      var chip = $('bubuCountdown');
      if (chip && !chip.hidden) {
        var c = $('bubuCountdownClock');
        if (c) c.textContent = text;
      }
    }, 1000);

    var noteClose = $('bubuNoteClose');
    if (noteClose) noteClose.addEventListener('click', function (e) { e.preventDefault(); hideHomeNote(); });
  }

  function handleKeydown(e, root) {
    if (!e || e.key !== 'Enter' || e.isComposing) return false;
    var t = e.target;
    if (!t || !t.id) return false;
    var map = {
      wishInput: '[data-wish-add]',
      decideInput: '[data-decide-add]',
      reminderText: '[data-reminder-add]'
    };
    var sel = map[t.id];
    if (!sel) return false;
    var btn = (root || document).querySelector(sel);
    if (!btn) return false;
    e.preventDefault();
    btn.click();
    return true;
  }

  global.SpaceApp = {
    init: init,
    renderPanel: renderPanel,
    handleClick: handleClick,
    handleChange: handleChange,
    handleKeydown: handleKeydown,
    refreshUI: refreshUI,
    nextQuote: nextQuote,
    haptic: haptic,
    verifyPassword: verifyPassword,
    unlockHint: function () { return unlockHint; },
    ticketMatches: ticketMatches,
    daysSince: daysSince,
    state: state,
    toast: toast,
    statusText: statusText,
    triggerMiss: triggerMiss
  };
})(window);

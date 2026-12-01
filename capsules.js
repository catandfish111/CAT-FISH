/* ============================================================
   时光胶囊 & 恋爱里程碑（#/capsules）
   ------------------------------------------------------------
   · 写给未来的加密信件：设定解锁日期，到期前封印隐藏正文，到期自动启封
   · 支持 6 秒撤销删除、多行换行保留、首页卡片状态提示
   · 恋爱里程碑：根据开始日期自动计算 50/100/520/1000/1314 天与周年纪念日
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.Space;
  var IDENTITIES = { cat: '小猫', fish: '小鱼', us: '我们' };
  var IDENTITY_KEY = 'catfish-identity-v1';

  var activeTab = 'capsules';
  var composing = false;
  var quickPreset = '30d';
  var openedIds = {};
  var lastDeleted = null;
  var undoTimer = 0;

  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function identity() {
    try {
      var v = global.localStorage.getItem(IDENTITY_KEY) || '';
      return IDENTITIES[v] ? v : 'us';
    } catch (e) { return 'us'; }
  }
  function whoLabel(k) { return IDENTITIES[k] || '我们'; }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) {
    var p = String(s || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }
  function todayZero() {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  function daysBetween(a, b) {
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function items() {
    var doc = (S && S.get && S.get('capsules')) || {};
    var arr = Array.isArray(doc.items) ? doc.items : [];
    return arr.filter(function (c) { return c && typeof c === 'object'; }).sort(function (a, b) {
      return String(a.unlockAt || '').localeCompare(String(b.unlockAt || ''));
    });
  }

  function toast(msg) {
    if (global.SpaceApp && global.SpaceApp.toast) global.SpaceApp.toast(msg);
  }

  function futureDateStr(addDays, addYears) {
    var d = todayZero();
    if (addYears) d.setFullYear(d.getFullYear() + addYears);
    if (addDays) d.setDate(d.getDate() + addDays);
    return dateStr(d);
  }

  function updateHomeBadge() {
    var el = document.querySelector('.space-tool-capsule .tool-copy small');
    if (!el) return;
    var list = items();
    if (!list.length) {
      el.textContent = '写给未来的信，到日子再一起拆开';
      return;
    }
    var today = todayZero();
    var unlocked = 0;
    var sealed = 0;
    list.forEach(function (c) {
      var uDate = parseDate(c.unlockAt);
      var left = uDate ? daysBetween(today, uDate) : 0;
      if (left <= 0) unlocked += 1; else sealed += 1;
    });
    if (unlocked > 0) {
      el.textContent = unlocked + ' 颗已启封' + (sealed ? (' · ' + sealed + ' 颗封存中') : '，快去拆开看看');
    } else {
      el.textContent = sealed + ' 颗胶囊正在时光里慢慢长大';
    }
  }

  function clearUndo() {
    if (undoTimer) { clearTimeout(undoTimer); undoTimer = 0; }
    lastDeleted = null;
  }

  function renderCapsulesTab() {
    var list = items();
    var today = todayZero();
    var unlockedCount = 0;
    var sealedCount = 0;
    list.forEach(function (c) {
      var uDate = parseDate(c.unlockAt);
      var left = uDate ? daysBetween(today, uDate) : 0;
      if (left <= 0) unlockedCount += 1; else sealedCount += 1;
    });

    var html = '<div class="cap-top-bar">' +
      '<p class="cap-tip">写给未来的悄悄话，在解锁日之前会被温柔封印起来。</p>' +
      '<button class="bubu-primary" type="button" data-cap-compose>' + (composing ? '收起' : '＋ 埋下胶囊') + '</button>' +
      '</div>';

    if (lastDeleted) {
      html += '<div class="cap-undo-bar">' +
        '<span>已移除「' + esc(lastDeleted.title || '时光胶囊') + '」</span>' +
        '<button type="button" data-cap-undo>撤销</button>' +
        '</div>';
    }

    if (composing) {
      var presetVal = quickPreset === '1y' ? futureDateStr(0, 1) : (quickPreset === '100d' ? futureDateStr(100, 0) : futureDateStr(30, 0));
      html += '<div class="cap-form">' +
        '<div class="cap-prompts"><span>写作灵感：</span>' +
        '  <button type="button" data-cap-prompt="给一年后的我们|一年后的小鱼和小猫，那时候的你们正牵着手在哪里散步呢？记得当时写下这封信的时候……">写给一年后</button>' +
        '  <button type="button" data-cap-prompt="此刻最开心的小事|今天有一件特别想留给未来再回味的小事：">今日开心小事</button>' +
        '  <button type="button" data-cap-prompt="一个小约定|等这颗胶囊启封的时候，我们一定要一起去完成这个约定：">未来的约定</button>' +
        '</div>' +
        '<input class="bubu-field" id="capTitle" type="text" maxlength="40" placeholder="给这颗胶囊起个名字（如：一周年快乐）">' +
        '<textarea class="bubu-field" id="capBody" rows="4" maxlength="500" placeholder="写下想对未来的你们说的话……"></textarea>' +
        '<label class="cap-date-label">解锁日期' +
        '  <input class="bubu-field" id="capDate" type="date" min="' + dateStr(today) + '" value="' + presetVal + '">' +
        '</label>' +
        '<div class="quick-pills" style="justify-content:flex-start;">' +
        '  <button type="button" class="' + (quickPreset === '30d' ? 'is-on' : '') + '" data-cap-quick="30d">30 天后</button>' +
        '  <button type="button" class="' + (quickPreset === '100d' ? 'is-on' : '') + '" data-cap-quick="100d">100 天后</button>' +
        '  <button type="button" class="' + (quickPreset === '1y' ? 'is-on' : '') + '" data-cap-quick="1y">明年今天</button>' +
        '</div>' +
        '<div class="bubu-form-actions"><button class="bubu-primary" type="button" data-cap-save>封存进云端</button>' +
        '<button type="button" data-cap-compose>取消</button></div>' +
        '</div>';
    }

    if (!list.length) {
      html += '<div class="panel-empty"><span class="panel-empty-icon">⏳</span>' +
        '<b>还没有时光胶囊</b><p>试着给 100 天后或明年今日的彼此写一段话吧。</p></div>';
      return html;
    }

    html += '<div class="cap-summary">共 ' + list.length + ' 颗 · ' + unlockedCount + ' 颗已启封 · ' + sealedCount + ' 颗封存中</div>';
    html += '<div class="cap-list">';
    list.forEach(function (c) {
      var uDate = parseDate(c.unlockAt);
      var left = uDate ? daysBetween(today, uDate) : 0;
      var unlocked = left <= 0;
      var isOpen = unlocked && !!openedIds[c.id];
      var badgeText = left > 0 ? ('🔒 还有 ' + left + ' 天') : (left === 0 ? '🎉 今天启封' : '💌 已启封');
      html += '<article class="cap-card ' + (unlocked ? 'is-unlocked' : 'is-sealed') + '">' +
        '<div class="cap-card-head">' +
        '  <span class="cap-badge">' + badgeText + '</span>' +
        '  <small>' + esc(c.unlockAt || '') + ' 解锁</small>' +
        '  <button class="panel-del" type="button" data-cap-del="' + esc(c.id) + '" aria-label="删除">×</button>' +
        '</div>' +
        '<h3>' + esc(c.title || '一封给未来的信') + '</h3>' +
        '<p class="cap-meta">' + esc(whoLabel(c.by)) + ' 封存于 ' + esc(c.createdAt ? dateStr(new Date(c.createdAt)) : '') + '</p>';
      if (!unlocked) {
        html += '<div class="cap-sealed-box"><span>到达解锁日当天自动开启</span></div>';
      } else if (isOpen) {
        html += '<div class="cap-open-box"><p>' + esc(c.text || '') + '</p>' +
          '<button type="button" class="cap-toggle-btn" data-cap-open="' + esc(c.id) + '">收起</button></div>';
      } else {
        html += '<button type="button" class="cap-unlock-btn" data-cap-open="' + esc(c.id) + '">轻触拆开这颗时光胶囊</button>';
      }
      html += '</article>';
    });
    html += '</div>';
    return html;
  }

  function renderMilestonesTab() {
    var startStr = (global.SpaceApp && SpaceApp.state && SpaceApp.state.profile && SpaceApp.state.profile.startDate) || '';
    var start = parseDate(startStr);
    if (!start) {
      return '<div class="panel-empty"><span class="panel-empty-icon">📅</span>' +
        '<b>还没设置恋爱开始日期</b><p>填好开始日期后，这里会自动算出你们的每一个百天、520 天和周年纪念日。</p>' +
        '<button class="bubu-primary" type="button" data-cap-go-settings style="margin-top:12px;">去设置日期</button></div>';
    }
    var today = todayZero();
    var days = daysBetween(start, today) + 1;
    var defs = [
      { label: '第 50 天', addDays: 49 },
      { label: '第 100 天', addDays: 99 },
      { label: '第 200 天', addDays: 199 },
      { label: '第 300 天', addDays: 299 },
      { label: '1 周年', addYears: 1 },
      { label: '第 520 天', addDays: 519 },
      { label: '2 周年', addYears: 2 },
      { label: '第 1000 天', addDays: 999 },
      { label: '3 周年', addYears: 3 },
      { label: '第 1314 天', addDays: 1313 },
      { label: '4 周年', addYears: 4 },
      { label: '5 周年', addYears: 5 },
      { label: '10 周年', addYears: 10 }
    ];
    var rows = defs.map(function (def) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      if (def.addYears) d.setFullYear(d.getFullYear() + def.addYears);
      if (def.addDays) d.setDate(d.getDate() + def.addDays);
      var diff = daysBetween(today, d);
      return { label: def.label, date: dateStr(d), diff: diff };
    }).sort(function (a, b) {
      if ((a.diff >= 0) !== (b.diff >= 0)) return a.diff >= 0 ? -1 : 1;
      return a.diff >= 0 ? (a.diff - b.diff) : (b.diff - a.diff);
    });

    var nextMarked = false;
    var html = '<div class="ms-hero-card"><span>在一起已经</span><strong>第 ' + Math.max(1, days) + ' 天</strong><small>从 ' + esc(startStr) + ' 开始</small></div>';
    html += '<div class="ms-list">';
    rows.forEach(function (r) {
      var isNext = false;
      if (r.diff > 0 && !nextMarked) {
        isNext = true;
        nextMarked = true;
      }
      var stateText = r.diff === 0 ? '就是今天 🎉' : (r.diff > 0 ? ('还有 ' + r.diff + ' 天') : ('已走过 ' + Math.abs(r.diff) + ' 天'));
      html += '<div class="ms-row ' + (r.diff === 0 ? 'is-today' : (r.diff > 0 ? 'is-upcoming' : 'is-past')) + '">' +
        '<div><b>' + esc(r.label) + (isNext ? '<em class="ms-next-pill">即将到来</em>' : '') + '</b><small>' + esc(r.date) + '</small></div>' +
        '<span>' + esc(stateText) + '</span>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  function render() {
    updateHomeBadge();
    var body = $('capsulesPageBody');
    if (!body) return;
    var tabs = '<div class="cap-tabs">' +
      '<button type="button" class="' + (activeTab === 'capsules' ? 'is-on' : '') + '" data-cap-tab="capsules">时光胶囊</button>' +
      '<button type="button" class="' + (activeTab === 'milestones' ? 'is-on' : '') + '" data-cap-tab="milestones">纪念日</button>' +
      '</div>';
    body.innerHTML = tabs + (activeTab === 'milestones' ? renderMilestonesTab() : renderCapsulesTab());
  }

  function bind() {
    var page = $('capsulesPage');
    if (!page || page._capBound) return;
    page._capBound = true;
    page.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var tab = t.closest('[data-cap-tab]');
      if (tab) { activeTab = tab.getAttribute('data-cap-tab'); render(); return; }
      if (t.closest('[data-cap-compose]')) { composing = !composing; render(); return; }
      var promptBtn = t.closest('[data-cap-prompt]');
      if (promptBtn) {
        var parts = (promptBtn.getAttribute('data-cap-prompt') || '').split('|');
        var tEl = $('capTitle');
        var bEl = $('capBody');
        if (tEl && parts[0]) tEl.value = parts[0];
        if (bEl && parts[1]) {
          bEl.value = parts[1];
          try { bEl.focus(); } catch (err) { /* 忽略 */ }
        }
        return;
      }
      if (t.closest('[data-cap-go-settings]') && global.SpaceRouter) { global.SpaceRouter.go('settings'); return; }
      var q = t.closest('[data-cap-quick]');
      if (q) {
        var val = q.getAttribute('data-cap-quick');
        quickPreset = val;
        var dEl = $('capDate');
        if (dEl) {
          dEl.value = val === '1y' ? futureDateStr(0, 1) : (val === '100d' ? futureDateStr(100, 0) : futureDateStr(30, 0));
        }
        var pills = page.querySelectorAll('[data-cap-quick]');
        for (var i = 0; i < pills.length; i++) {
          pills[i].classList.toggle('is-on', pills[i].getAttribute('data-cap-quick') === val);
        }
        return;
      }
      if (t.closest('[data-cap-save]')) {
        var title = ($('capTitle') && $('capTitle').value.trim()) || '';
        var text = ($('capBody') && $('capBody').value.trim()) || '';
        var unlockAt = ($('capDate') && $('capDate').value) || '';
        if (!text) { toast('写下想对未来说的话吧'); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(unlockAt)) { toast('请选择解锁日期'); return; }
        var item = {
          id: uid(),
          title: title || '给未来的一封信',
          text: text,
          unlockAt: unlockAt,
          by: identity(),
          createdAt: Date.now()
        };
        if (S && S.apply) {
          S.apply('capsules', function (doc) {
            var arr = Array.isArray(doc.items) ? doc.items.slice() : [];
            arr.push(item);
            return { items: arr };
          });
        }
        composing = false;
        clearUndo();
        render();
        toast('时光胶囊已封存进云端');
        return;
      }
      var openBtn = t.closest('[data-cap-open]');
      if (openBtn) {
        var oid = openBtn.getAttribute('data-cap-open');
        openedIds[oid] = !openedIds[oid];
        render();
        return;
      }
      if (t.closest('[data-cap-undo]')) {
        if (!lastDeleted) return;
        var restore = lastDeleted;
        clearUndo();
        if (S && S.apply) {
          S.apply('capsules', function (doc) {
            var arr = Array.isArray(doc.items) ? doc.items.slice() : [];
            if (!arr.some(function (x) { return x && x.id === restore.id; })) arr.push(restore);
            return { items: arr };
          });
        }
        render();
        toast('已恢复这颗时光胶囊');
        return;
      }
      var delBtn = t.closest('[data-cap-del]');
      if (delBtn) {
        var did = delBtn.getAttribute('data-cap-del');
        var found = items().filter(function (x) { return x && x.id === did; })[0] || null;
        if (S && S.apply) {
          S.apply('capsules', function (doc) {
            var arr = Array.isArray(doc.items) ? doc.items : [];
            return { items: arr.filter(function (x) { return x && x.id !== did; }) };
          });
        }
        clearUndo();
        if (found) {
          lastDeleted = found;
          undoTimer = setTimeout(function () {
            lastDeleted = null;
            undoTimer = 0;
            render();
          }, 6000);
        }
        render();
        toast('胶囊已移除');
      }
    });
    page.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'capDate') {
        quickPreset = '';
        var pills = page.querySelectorAll('[data-cap-quick]');
        for (var i = 0; i < pills.length; i++) pills[i].classList.remove('is-on');
      }
    });
  }

  if (S && S.on) {
    S.on('change', function (detail) {
      if (!detail || !detail.key || detail.key === 'capsules') updateHomeBadge();
      var p = $('capsulesPage');
      if (!p || p.hidden) return;
      if (detail && detail.key && detail.key !== 'capsules' && detail.key !== 'profile') return;
      render();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateHomeBadge);
  } else {
    updateHomeBadge();
  }

  global.CapsulesPage = {
    setTab: function (tab) { activeTab = (tab === 'milestones' ? 'milestones' : 'capsules'); },
    render: function () { bind(); render(); }
  };
})(window);

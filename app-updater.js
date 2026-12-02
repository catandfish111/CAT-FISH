/* ============================================================
   手机 APK 应用内自动检测与一键更新模块
   ------------------------------------------------------------
   · 在安卓 APK 内通过 window.CatFishAndroid 与原生下载安装器通信
   · 从 GitHub 仓库 apk/latest.json（自动双通道回退）检测新版本
   · 在浏览器内打开时，也提供直接下载最新 APK 的入口
   ============================================================ */
(function (global) {
  'use strict';

  var CFG = global.LOVE_CONFIG || {};
  var REPO = (CFG.storage && CFG.storage.repo) || 'catandfish111/CAT-FISH';
  var OWNER = REPO.split('/')[0] || 'catandfish111';
  var REPO_NAME = REPO.split('/')[1] || 'CAT-FISH';
  var PAGES_MANIFEST = 'https://' + OWNER + '.github.io/' + REPO_NAME + '/apk/latest.json';
  var API_MANIFEST = 'https://api.github.com/repos/' + REPO + '/contents/apk/latest.json';
  var RELEASES_URL = 'https://github.com/' + REPO + '/releases';

  var state = {
    checking: false,
    downloading: false,
    progress: 0,
    progressText: '',
    error: '',
    latest: null,
    checkedAt: 0
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function nativeBridge() {
    return (global.CatFishAndroid && typeof global.CatFishAndroid.getAppVersion === 'function')
      ? global.CatFishAndroid : null;
  }

  function isNative() { return !!nativeBridge(); }

  function currentVersion() {
    var nb = nativeBridge();
    if (!nb) return { versionCode: 0, versionName: '网页版' };
    try {
      var parsed = JSON.parse(nb.getAppVersion());
      return {
        versionCode: Number(parsed.versionCode) || 1,
        versionName: String(parsed.versionName || '1.0.0')
      };
    } catch (e) {
      return { versionCode: 1, versionName: '1.0.0' };
    }
  }

  function hasUpdate() {
    if (!state.latest) return false;
    var cur = currentVersion();
    if (!isNative()) return true;
    return Number(state.latest.versionCode || 0) > cur.versionCode;
  }

  function toast(msg) {
    if (global.SpaceApp && global.SpaceApp.toast) global.SpaceApp.toast(msg);
  }

  function refreshSettingsView() {
    var body = document.getElementById('settingsPageBody');
    var page = document.getElementById('settingsPage');
    if (body && page && !page.hidden && global.SpaceApp && global.SpaceApp.renderPanel) {
      global.SpaceApp.renderPanel('settings', body);
    }
    updateNavBadge();
  }

  function updateNavBadge() {
    var btn = document.querySelector('.space-nav-item[data-space-tool="settings"]');
    if (!btn) return;
    btn.classList.toggle('has-update-dot', isNative() && hasUpdate());
  }

  function fetchWithTimeout(url, opts, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, ms || 8000) : 0;
    var merged = Object.assign({ cache: 'no-store' }, opts || {});
    if (ctrl) merged.signal = ctrl.signal;
    return fetch(url, merged).finally(function () { if (timer) clearTimeout(timer); });
  }

  function decodeBase64Utf8(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function fetchManifest() {
    /* 优先走 GitHub API（手机端对 api.github.com 连通性更稳），失败再回退 Pages */
    return fetchWithTimeout(API_MANIFEST + '?t=' + Date.now(), {
      headers: { Accept: 'application/vnd.github+json' }
    }, 8000).then(function (r) {
      if (!r.ok) throw new Error('API HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j || !j.content) throw new Error('empty manifest');
      return JSON.parse(decodeBase64Utf8(j.content));
    }).catch(function () {
      return fetchWithTimeout(PAGES_MANIFEST + '?t=' + Date.now(), {}, 8000).then(function (r) {
        if (!r.ok) throw new Error('Pages HTTP ' + r.status);
        return r.json();
      });
    });
  }

  function check(silent) {
    if (state.checking) return Promise.resolve(null);
    state.checking = true;
    state.error = '';
    if (!silent) refreshSettingsView();
    return fetchManifest().then(function (manifest) {
      state.checking = false;
      state.checkedAt = Date.now();
      state.latest = manifest || null;
      refreshSettingsView();
      if (hasUpdate()) {
        if (isNative()) {
          toast('发现新版本 v' + manifest.versionName + '，可前往「设置」一键更新');
        } else if (!silent) {
          toast('检测到最新安卓安装包 v' + manifest.versionName);
        }
      } else if (!silent) {
        toast('当前已是最新版本 v' + currentVersion().versionName);
      }
      return { hasUpdate: hasUpdate(), current: currentVersion(), latest: state.latest };
    }).catch(function (err) {
      state.checking = false;
      state.error = '暂时连不上 GitHub，请稍后再试';
      if (!silent) {
        refreshSettingsView();
        toast('检查更新失败，请检查网络连接');
      }
      return null;
    });
  }

  function startDownload() {
    var latest = state.latest;
    if (!latest || (!latest.apkUrl && !latest.fallbackUrl)) {
      return check(false).then(function (res) {
        if (res && res.latest && (res.latest.apkUrl || res.latest.fallbackUrl)) {
          if (isNative() && !res.hasUpdate) return;
          startDownload();
        }
      });
    }
    var nb = nativeBridge();
    if (nb && typeof nb.downloadAndInstall === 'function') {
      state.downloading = true;
      state.progress = 0;
      state.progressText = '正在连接 GitHub 下载新版本…';
      state.error = '';
      refreshSettingsView();
      try {
        nb.downloadAndInstall(
          String(latest.apkUrl || ''),
          String(latest.fallbackUrl || ''),
          String(latest.versionName || 'latest')
        );
      } catch (e) {
        state.downloading = false;
        state.error = '启动下载失败：' + (e.message || e);
        refreshSettingsView();
      }
      return;
    }
    var url = latest.fallbackUrl || latest.apkUrl || RELEASES_URL;
    global.open(url, '_blank', 'noopener');
    toast('已开始下载 v' + (latest.versionName || '') + ' 安卓安装包');
  }

  /* 原生 Android 下载进度回调 */
  global.__onApkUpdateProgress = function (pct, statusText, isDone, isError) {
    state.progress = Math.max(0, Math.min(100, Number(pct) || 0));
    state.progressText = String(statusText || '');
    if (isError) {
      state.downloading = false;
      state.error = state.progressText || '下载失败，请重试';
      toast(state.error);
    } else if (isDone) {
      state.downloading = false;
      toast(state.progressText || '下载完成，正在拉起系统安装…');
    } else {
      state.downloading = true;
    }
    var bar = document.getElementById('apkProgressFill');
    var label = document.getElementById('apkProgressText');
    if (bar && label && state.downloading) {
      bar.style.width = state.progress + '%';
      label.textContent = state.progressText || ('正在下载… ' + state.progress + '%');
    } else {
      refreshSettingsView();
    }
  };

  /* 安卓实体返回键桥接：先关子页/抽屉，首页再交给系统双击退出 */
  global.__catfishBack = function () {
    var mem = document.getElementById('memoriesPage');
    if (mem && !mem.hidden && global.SpaceRouter) { global.SpaceRouter.back(); return true; }
    var subIds = ['wishesPage', 'settingsPage', 'capsulesPage', 'gamesPage'];
    for (var i = 0; i < subIds.length; i++) {
      var el = document.getElementById(subIds[i]);
      if (el && !el.hidden && global.SpaceRouter) { global.SpaceRouter.back(); return true; }
    }
    var drawer = document.getElementById('spaceDrawer');
    if (drawer && !drawer.hidden) {
      var closeBtn = document.getElementById('drawerClose');
      if (closeBtn) closeBtn.click();
      return true;
    }
    var app = document.getElementById('app');
    if (app && app.dataset.phase && app.dataset.phase !== 'space') {
      var backBtn = document.getElementById('spaceBack');
      if (backBtn) backBtn.click();
      return true;
    }
    return false;
  };

  function renderCard() {
    var cur = currentVersion();
    var native = isNative();
    var latest = state.latest;
    var canUpgrade = hasUpdate();
    var statusHtml = '';

    if (state.checking) {
      statusHtml = '<p class="panel-note">正在连接 GitHub 检查最新版本…</p>';
    } else if (state.error) {
      statusHtml = '<p class="panel-note" style="color:#c85675;">' + esc(state.error) + '</p>';
    } else if (latest) {
      if (native && !canUpgrade) {
        statusHtml = '<p class="panel-note">已是最新版本（v' + esc(latest.versionName) + '）</p>';
      } else {
        statusHtml = '<div class="apk-release-box">' +
          '<b>' + (native ? ('发现新版本 v' + esc(latest.versionName)) : ('最新安卓安装包 v' + esc(latest.versionName))) + '</b>' +
          (latest.publishedAt ? '<small>发布日期：' + esc(latest.publishedAt) + '</small>' : '') +
          (latest.notes ? '<p>' + esc(latest.notes) + '</p>' : '') +
          '</div>';
      }
    } else {
      statusHtml = '<p class="panel-note">' + (native ? '后续推出新版本 APK 后，点下方按钮即可自动联网更新。' : '可以把情侣空间安装成独立安卓手机 App，支持离线秒开与应用内一键更新。') + '</p>';
    }

    var progressHtml = '';
    if (state.downloading) {
      progressHtml = '<div class="apk-progress-wrap">' +
        '<div class="timer-bar"><div class="timer-bar-fill" id="apkProgressFill" style="width:' + state.progress + '%"></div></div>' +
        '<small id="apkProgressText">' + esc(state.progressText || ('正在下载… ' + state.progress + '%')) + '</small>' +
        '</div>';
    }

    var actionsHtml = '<div class="bubu-form-actions">';
    if (native) {
      actionsHtml += '<button class="' + (canUpgrade ? '' : 'bubu-primary') + '" type="button" data-apk-check ' + (state.checking || state.downloading ? 'disabled' : '') + '>' + (state.checking ? '检查中…' : '检查更新') + '</button>';
      if (canUpgrade && !state.downloading) {
        actionsHtml += '<button class="bubu-primary" type="button" data-apk-download>一键下载并更新</button>';
      }
    } else {
      actionsHtml += '<button class="bubu-primary" type="button" data-apk-download>' + (latest ? ('下载 v' + esc(latest.versionName) + ' 安装包') : '获取安卓安装包') + '</button>';
      actionsHtml += '<button type="button" data-apk-check ' + (state.checking ? 'disabled' : '') + '>' + (state.checking ? '检查中…' : '检查版本') + '</button>';
    }
    actionsHtml += '</div>';

    return '<div class="setting-card"><div class="setting-block">' +
      '<div class="apk-card-head"><b>手机 App 与更新</b><span class="apk-ver-pill">' + (native ? ('v' + esc(cur.versionName)) : '网页版') + '</span></div>' +
      statusHtml + progressHtml + actionsHtml +
      '<small>安装包与版本清单托管在 GitHub 仓库，更新时数据与空间密码会完整保留。</small>' +
      '</div></div>';
  }

  /* 在手机 App 内启动后 4 秒静默检查一次新版本 */
  if (isNative()) {
    setTimeout(function () { check(true); }, 4000);
  }

  global.AppUpdater = {
    isNative: isNative,
    currentVersion: currentVersion,
    check: check,
    startDownload: startDownload,
    renderCard: renderCard
  };
})(window);

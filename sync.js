/* ============================================================
   云端数据层：GitHub 仓库 + 空间密码加密
   ------------------------------------------------------------
   数据存在哪里：
     仓库 <owner>/<repo> 的 data 分支（另开一个分支，不触发 Pages 构建）
       data/v1/meta.json          加密参数 + 用密码包起来的密钥
       data/v1/docs/<名字>.json   每类内容一个文件（都是密文）
       data/v1/media/<文件名>     照片（也是密文）

   为什么这么做：
     静态站没有服务器，浏览器要写回 GitHub 只能带一个写入密钥。
     密钥被看到也只能「乱写」，看不到内容 —— 内容用空间密码派生的密钥加密，
     真正的密码不会出现在任何文件里。

   加密：
     密码 --PBKDF2-SHA256(150000)--> KEK --包裹--> DEK(随机 32 字节)
     文件全部用 DEK 加密（AES-256-GCM + 随机 IV）。
     换密码只需要用新密码重新包裹 DEK，不用重新加密所有文件。

   并发：
     GitHub Contents API 的 sha 就是版本号：sha 对不上 → 409，
     此时重新读远端、重新套用这次改动、再写一次（最多 3 次），
     所以两个人同时加东西不会互相覆盖。
   ============================================================ */
(function (global) {
  'use strict';

  var CACHE_KEY = 'catfish-space-cache-v3';
  var LEGACY_CACHE_KEY = 'catfish-space-cache-v2';
  var QUEUE_KEY = 'catfish-space-queue-v3';
  var TICKET_KEY = 'catfish-space-unlocked-v1';
  var DEK_KEY = 'catfish-space-dek-v1';
  var TOKEN_KEY = 'catfish-gh-token';          /* 和 photo-store 共用同一个令牌 */
  var TIMEOUT = 12000;
  var POLL_MS = 45000;

  /* ---------------- 配置 ---------------- */
  function readConfig() {
    var raw = (global.LOVE_CONFIG && global.LOVE_CONFIG.storage) || {};
    var repo = String(raw.repo || '').trim();
    var parts = repo.split('/');
    return {
      repo: repo,
      owner: parts[0] || '',
      name: parts[1] || '',
      branch: String(raw.branch || 'data').trim(),
      dir: String(raw.path || 'data/v1').replace(/^\/+|\/+$/g, ''),
      apiBase: String(raw.apiBase || 'https://api.github.com').replace(/\/+$/, ''),
      rawBase: String(raw.rawBase || 'https://raw.githubusercontent.com').replace(/\/+$/, ''),
      token: String(raw.token || '').trim(),
      encryptedToken: (raw.encryptedToken && typeof raw.encryptedToken === 'object') ? raw.encryptedToken : null,
      iterations: Number(raw.iterations) || 150000,
      docs: (raw.docs && raw.docs.length) ? raw.docs.slice() : ['profile', 'notes', 'reminders', 'wishes', 'memories', 'timer', 'mood', 'capsules', 'access', 'media']
    };
  }

  var CFG = readConfig();
  var configured = !!(CFG.repo && CFG.owner && CFG.name);

  /* ---------------- 运行时状态 ---------------- */
  var docs = {};          /* key -> { payload, rev, updatedAt, sha } */
  var queue = [];         /* [{ key, payload }] 网络失败时暂存，下次补发 */
  var pendingSeed = [];   /* 旧版本存在本机的数据，解锁后补传到云端 */
  var lastSync = 0;
  var lastError = '';
  var online = (typeof global.navigator === 'undefined') ? true : global.navigator.onLine !== false;
  var listeners = [];
  var chains = {};
  var META = null;        /* { v, kdf, iter, salt, wrap, sha, tokenAt } */
  var DEK = null;         /* 解密用的 CryptoKey */
  var lastMetaSha = '';   /* 记录上次同步时的 meta.json sha，用于自动察觉云端密钥轮换 */
  var branchState = 0;    /* 0 未知、1 已存在 */
  var polling = false;

  var subtle = (global.crypto && global.crypto.subtle) || null;
  var SECURE = !!subtle;

  /* ---------------- 本地缓存 ---------------- */
  function storage() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }

  function loadCache() {
    var ls = storage();
    if (!ls) return;
    var raw = null;
    try { raw = ls.getItem(CACHE_KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.docs && typeof parsed.docs === 'object') docs = parsed.docs;
        if (parsed && typeof parsed.lastSync === 'number') lastSync = parsed.lastSync;
        if (parsed && Array.isArray(parsed.pendingSeed)) pendingSeed = parsed.pendingSeed;
        if (parsed && typeof parsed.lastMetaSha === 'string') lastMetaSha = parsed.lastMetaSha;
      } catch (e) { /* 数据坏了就从空开始 */ }
    } else {
      /* 从旧版本（本机模式）搬一次数据上来 */
      try {
        var legacy = JSON.parse(ls.getItem(LEGACY_CACHE_KEY) || 'null');
        var old = legacy && legacy.docs;
        if (old && typeof old === 'object') {
          Object.keys(old).forEach(function (key) {
            var row = old[key];
            if (!row || !row.payload) return;
            docs[key] = { payload: row.payload, rev: 1, updatedAt: '', sha: '' };
            if (key !== 'access') pendingSeed.push(key);
          });
          if (pendingSeed.length) saveCache();
        }
      } catch (e2) { /* 忽略 */ }
    }
    try {
      var q = ls.getItem(QUEUE_KEY);
      if (q) { var arr = JSON.parse(q); if (Array.isArray(arr)) queue = arr; }
    } catch (e3) { queue = []; }
  }

  function saveCache() {
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(CACHE_KEY, JSON.stringify({ docs: docs, lastSync: lastSync, pendingSeed: pendingSeed, lastMetaSha: lastMetaSha })); } catch (e) { /* 配额满了就忽略 */ }
  }

  function saveQueue() {
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch (e) { /* 忽略 */ }
  }

  /* 还没解锁（本机模式）时写的东西：记下来，等云端空间建好后补传 */
  function markPending(key) {
    if (!configured || key === 'access') return;
    if (pendingSeed.indexOf(key) < 0) pendingSeed.push(key);
  }

  /* ---------------- 事件 ---------------- */
  function emit(name, detail) {
    for (var i = 0; i < listeners.length; i += 1) {
      try {
        if (listeners[i].name === name) listeners[i].fn(detail);
      } catch (e) { /* 一个监听器出错不影响其它 */ }
    }
  }
  function on(name, fn) { listeners.push({ name: name, fn: fn }); }

  function status() {
    return {
      configured: configured,
      locked: configured && !DEK,
      secure: SECURE,
      online: online,
      pending: queue.length,
      lastSync: lastSync,
      lastError: lastError,
      repo: CFG.repo,
      branch: CFG.branch,
      writable: hasToken()
    };
  }

  /* ---------------- 编码 / 加密 ---------------- */
  function utf8Bytes(text) { return new global.TextEncoder().encode(String(text == null ? '' : text)); }
  function utf8Text(bytes) { return new global.TextDecoder().decode(bytes); }

  function toB64(bytes) {
    var arr = (bytes instanceof Uint8Array) ? bytes : new Uint8Array(bytes);
    var out = '';
    for (var i = 0; i < arr.length; i += 0x8000) {
      out += String.fromCharCode.apply(null, arr.subarray(i, i + 0x8000));
    }
    return global.btoa(out);
  }
  function fromB64(text) {
    var bin = global.atob(String(text || '').replace(/\s+/g, ''));
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function randomBytes(n) {
    var arr = new Uint8Array(n);
    global.crypto.getRandomValues(arr);
    return arr;
  }

  function needKey() {
    if (!DEK) {
      var err = new Error('先输入空间密码');
      err.locked = true;
      throw err;
    }
    return DEK;
  }

  function deriveKek(password, saltBytes, iterations) {
    if (!SECURE) return Promise.reject(new Error('这台浏览器不支持加密（要 https 或 localhost）'));
    return subtle.importKey('raw', utf8Bytes(password), { name: 'PBKDF2' }, false, ['deriveKey'])
      .then(function (base) {
        return subtle.deriveKey({
          name: 'PBKDF2',
          salt: saltBytes,
          iterations: Math.max(10000, Number(iterations) || 150000),
          hash: 'SHA-256'
        }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
  }

  function importDek(rawBytes) {
    return subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  }

  function aesEncrypt(key, bytes) {
    var iv = randomBytes(12);
    return subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes).then(function (ct) {
      var buf = new Uint8Array(12 + ct.byteLength);
      buf.set(iv, 0);
      buf.set(new Uint8Array(ct), 12);
      return buf;
    });
  }

  function aesDecrypt(key, buf) {
    var bytes = (buf instanceof Uint8Array) ? buf : new Uint8Array(buf);
    if (bytes.length < 13) return Promise.reject(new Error('密文损坏'));
    return subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12))
      .then(function (plain) { return new Uint8Array(plain); });
  }

  function encryptText(text) {
    return Promise.resolve().then(function () {
      return aesEncrypt(needKey(), utf8Bytes(text));
    }).then(function (buf) {
      return JSON.stringify({ v: 2, b: toB64(buf) });
    });
  }

  function decryptText(text) {
    return Promise.resolve().then(function () {
      var box = JSON.parse(String(text || ''));
      if (!box || !box.b) throw new Error('数据格式不对');
      return aesDecrypt(needKey(), fromB64(box.b));
    }).then(function (bytes) { return utf8Text(bytes); });
  }

  /* ---------------- HTTP ---------------- */
  function authHeaders(tokOverride) {
    var h = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (tokOverride === false) return h;
    var tk = (typeof tokOverride === 'string') ? tokOverride : (hasToken() ? token() : '');
    if (tk) h['Authorization'] = 'Bearer ' + tk;
    return h;
  }

  function request(url, opt) {
    if (typeof global.fetch !== 'function') return Promise.reject(new Error('这个浏览器不支持 fetch'));
    var options = Object.assign({}, opt || {});
    options.cache = 'no-store';
    if (!options.signal && typeof global.AbortSignal !== 'undefined' && typeof global.AbortSignal.timeout === 'function') {
      options.signal = global.AbortSignal.timeout(TIMEOUT);
      return global.fetch(url, options).then(function (res) {
        online = true;
        return res;
      }, function (err) {
        var isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
        online = false;
        lastError = isTimeout ? '请求超时' : ((err && err.message) || '网络未连通');
        emit('status', status());
        throw new Error(lastError, { cause: err });
      });
    }
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        online = false;
        lastError = '请求超时';
        emit('status', status());
        reject(new Error('请求超时'));
      }, TIMEOUT);
      global.fetch(url, options).then(function (res) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        online = true;
        resolve(res);
      }, function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        online = false;
        lastError = (err && err.message) || '网络未连通';
        emit('status', status());
        reject(new Error(lastError));
      });
    });
  }

  function isAuthErr(err) {
    return !!(err && (err.status === 401 || err.status === 403));
  }

  function authErrorMessage(err) {
    var e = new Error('云端写入密钥已过期或权限不足，请在设置里更新一次密钥', { cause: err });
    e.status = err && err.status;
    e.authFailed = true;
    return e;
  }

  function verifyToken(tok) {
    var clean = String(tok == null ? '' : tok).trim();
    if (!clean) return Promise.resolve({ ok: false, status: 0, message: '密钥为空' });
    return request(CFG.apiBase + '/repos/' + CFG.repo, { headers: authHeaders(clean) }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          return { ok: false, status: res.status, message: (data && data.message) || ('GitHub ' + res.status) };
        }
        var canPush = !!(data && data.permissions && data.permissions.push);
        return { ok: canPush, status: res.status, message: canPush ? 'ok' : '这枚密钥没有仓库写入权限' };
      });
    }, function (err) {
      return { ok: false, status: 0, offline: true, message: (err && err.message) || '网络未连通' };
    });
  }

  function gh(method, url, body) {
    if (method === 'GET' && !hasToken()) return Promise.reject(new Error('没有读取密钥'));
    var opt = { method: method, headers: authHeaders() };
    if (body !== undefined && body !== null) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    return request(url, opt).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (res.ok) {
          online = true;
          lastError = '';
          apiBrokenAt = 0;
          return data;
        }
        var err = new Error((data && data.message) || ('GitHub ' + res.status));
        err.status = res.status;
        err.data = data;
        if (res.status >= 500) {
          online = false;
          lastError = err.message;
          emit('status', status());
        }
        throw err;
      });
    });
  }

  function encodePath(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
  }
  function apiUrl(path) { return CFG.apiBase + '/repos/' + CFG.repo + '/contents/' + encodePath(path); }
  function rawUrl(path) {
    return CFG.rawBase + '/' + CFG.repo + '/' + encodeURIComponent(CFG.branch) + '/' + encodePath(path) + '?t=' + Date.now();
  }

  /* ---------------- 密钥（写入令牌） ---------------- */
  function token() {
    /* 本机贴的优先：这样即使 config.js 里写了 token，也可以在某台设备上换掉 */
    var ls = storage();
    if (ls) {
      try {
        var local = ls.getItem(TOKEN_KEY) || '';
        if (local) return local;
      } catch (e) { /* 忽略 */ }
    }
    return CFG.token;
  }
  function setToken(value) {
    var v = String(value == null ? '' : value).trim();
    var ls = storage();
    if (ls) {
      try {
        if (v) ls.setItem(TOKEN_KEY, v);
        else ls.removeItem(TOKEN_KEY);
      } catch (e) { /* 忽略 */ }
    }
    emit('status', status());
    return hasToken();
  }
  function hasToken() { return !!token(); }

  /* ---------------- 分支 ---------------- */
  function ensureBranch() {
    if (!hasToken()) return Promise.reject(new Error('这台设备没有写入密钥'));
    if (branchState === 1) return Promise.resolve(true);
    return request(CFG.apiBase + '/repos/' + CFG.repo + '/git/ref/heads/' + encodeURIComponent(CFG.branch), { headers: authHeaders() })
      .then(function (res) {
        if (res.ok) { branchState = 1; return true; }
        if (res.status !== 404 && res.status !== 409 && res.status !== 422) {
          var err = new Error('仓库访问失败 ' + res.status);
          err.status = res.status;
          throw err;
        }
        return createBranch();
      });
  }

  function createBranch() {
    /* 不能用空 tree（GitHub 会 422 Invalid tree info）：
       先建一个占位文件，做成没有父提交的孤儿分支，数据分支就干干净净 */
    var base = CFG.apiBase + '/repos/' + CFG.repo;
    return gh('POST', base + '/git/blobs', { content: 'catfish-space\n', encoding: 'utf-8' }).then(function (blob) {
      return gh('POST', base + '/git/trees', {
        tree: [{ path: '.gitkeep', mode: '100644', type: 'blob', sha: blob && blob.sha }]
      });
    }).then(function (tree) {
      return gh('POST', base + '/git/commits', {
        message: 'space: 初始化数据分支',
        tree: tree && tree.sha,
        parents: []
      });
    }).then(function (commit) {
      return gh('POST', base + '/git/refs', {
        ref: 'refs/heads/' + CFG.branch,
        sha: commit && commit.sha
      });
    }).then(function () {
      branchState = 1;
      return true;
    }, function (err) {
      /* 只有「分支已经存在」才算成功，别的 422 要报出来，不能吞掉 */
      var msg = (err && err.data && err.data.message) || (err && err.message) || '';
      if (err && (err.status === 422 || err.status === 409) && /already exists/i.test(msg)) {
        branchState = 1;
        return true;
      }
      throw err;
    });
  }

  /* ---------------- 文件读写 ---------------- */
  /* 走 api.github.com 读一个文件；如果本机旧 token 报 401/403，立刻降级匿名再读一次，
     确保过期密钥永远不会把读取 meta.json 或公开加密文档一起锁死 */
  function apiGetWithAnonFallback(url) {
    var usedAuth = hasToken();
    return request(url, { headers: authHeaders() }).then(function (res) {
      if (usedAuth && (res.status === 401 || res.status === 403)) {
        return request(url, { headers: authHeaders(false) });
      }
      return res;
    });
  }

  function apiTextFile(path) {
    return apiGetWithAnonFallback(apiUrl(path) + '?ref=' + encodeURIComponent(CFG.branch)).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) {
        var err = new Error('读取失败 ' + res.status);
        err.status = res.status;
        throw err;
      }
      return res.json().then(function (data) {
        if (!data || !data.content) return null;
        return { sha: data.sha || '', text: utf8Text(fromB64(data.content)) };
      });
    });
  }

  function apiBinaryFile(path) {
    return apiGetWithAnonFallback(apiUrl(path) + '?ref=' + encodeURIComponent(CFG.branch)).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) {
        var err = new Error('读取失败 ' + res.status);
        err.status = res.status;
        throw err;
      }
      return res.json().then(function (data) {
        if (!data || !data.content) return null;
        return { sha: data.sha || '', bytes: fromB64(data.content) };
      });
    });
  }

  /* raw.githubusercontent.com 连不上 / API 被限流时的时间戳，10 分钟内换另一条路 */
  var rawBrokenAt = 0;
  var apiBrokenAt = 0;

  function rawUsable() { return (Date.now() - rawBrokenAt) > 10 * 60 * 1000; }
  function apiUsable() { return (Date.now() - apiBrokenAt) > 10 * 60 * 1000; }

  function rawTextFile(path) {
    return request(rawUrl(path), {}).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) {
        var err = new Error('读取失败 ' + res.status);
        err.status = res.status;
        throw err;
      }
      return res.text().then(function (text) { return { sha: '', text: text }; });
    });
  }

  function rawBinaryFile(path) {
    return request(rawUrl(path), {}).then(function (res) {
      if (res.status === 404) return null;
      if (!res.ok) {
        var err = new Error('读取失败 ' + res.status);
        err.status = res.status;
        throw err;
      }
      return res.arrayBuffer().then(function (buf) { return { sha: '', bytes: new Uint8Array(buf) }; });
    });
  }

  /* 读文件：优先走 api.github.com（更稳，带不带 token 都行），
     只有在被限流或连不上时才换 raw.githubusercontent.com。
     反过来会很坑：raw 被墙时第一个请求要等到超时，进空间就变成「几十秒没反应」。 */
  function readTextFile(path) {
    if (!apiUsable()) return rawTextFile(path);
    return apiTextFile(path).catch(function (err) {
      if (err && err.status && err.status !== 401 && err.status !== 403 && err.status !== 429) throw err;
      if (err && !err.status) apiBrokenAt = Date.now();
      if (!rawUsable()) throw err;
      return rawTextFile(path).then(null, function () {
        rawBrokenAt = Date.now();
        throw err;
      });
    });
  }

  function readBinaryFile(path) {
    if (!apiUsable()) return rawBinaryFile(path);
    return apiBinaryFile(path).catch(function (err) {
      if (err && err.status && err.status !== 401 && err.status !== 403 && err.status !== 429) throw err;
      if (err && !err.status) apiBrokenAt = Date.now();
      if (!rawUsable()) throw err;
      return rawBinaryFile(path).then(null, function () {
        rawBrokenAt = Date.now();
        throw err;
      });
    });
  }

  function getMeta(path) {
    if (!hasToken()) return Promise.resolve(null);
    return gh('GET', apiUrl(path) + '?ref=' + encodeURIComponent(CFG.branch))
      .then(function (data) { return (data && data.sha) ? { sha: data.sha } : null; })
      .catch(function (err) { if (err && err.status === 404) return null; throw err; });
  }

  /* 写一个文件；遇到 401/403 时自动从云端 meta.json 拉取最新轮换密钥并无感重试一次 */
  function putFile(path, base64, message, shaHint, _retriedAuth) {
    function runWrite() {
      if (!hasToken()) return Promise.reject(new Error('这台设备没有写入密钥'));

      function send(sha) {
        var body = { message: message, content: base64, branch: CFG.branch };
        if (sha) body.sha = sha;
        return gh('PUT', apiUrl(path), body);
      }

      return ensureBranch().then(function () {
        return send(shaHint);
      }).catch(function (err) {
        /* 409/422 常见于：本地 sha 过期，或者刚才走 raw 读到内容但没有 sha。
           重新问一次当前文件的 sha，再写一次。 */
        if (err && (err.status === 409 || err.status === 422)) {
          return getMeta(path).then(function (meta) {
            if (!meta || !meta.sha) throw err;
            return send(meta.sha);
          });
        }
        throw err;
      });
    }

    var start = hasToken()
      ? runWrite()
      : (!_retriedAuth && DEK
        ? syncTokenFromCloud(true).then(function (changed) {
          if (!changed && !hasToken()) throw new Error('这台设备没有写入密钥');
          return runWrite();
        })
        : Promise.reject(new Error('这台设备没有写入密钥')));

    return start.catch(function (err) {
      if (!_retriedAuth && isAuthErr(err) && DEK && path !== metaPath()) {
        return syncTokenFromCloud(true).then(function (changed) {
          if (changed) return putFile(path, base64, message, shaHint, true);
          throw authErrorMessage(err);
        });
      }
      if (isAuthErr(err)) throw authErrorMessage(err);
      throw err;
    }).then(function (res) {
      dropTree();                                    /* 本地刚写过，清单作废 */
      return (res && res.content && res.content.sha) || '';
    }, function (err) {
      if (err && (err.status === 409 || err.status === 422)) err.conflict = true;
      throw err;
    });
  }

  function deleteFile(path, message, _retriedAuth) {
    if (!hasToken()) return Promise.reject(new Error('这台设备没有写入密钥'));
    return getMeta(path).then(function (meta) {
      if (!meta) return false;
      return gh('DELETE', apiUrl(path), { message: message, sha: meta.sha, branch: CFG.branch }).then(function () {
        dropTree();
        return true;
      });
    }).catch(function (err) {
      if (!_retriedAuth && isAuthErr(err) && DEK) {
        return syncTokenFromCloud(true).then(function (changed) {
          if (changed) return deleteFile(path, message, true);
          throw authErrorMessage(err);
        });
      }
      if (isAuthErr(err)) throw authErrorMessage(err);
      throw err;
    });
  }

  /* 一次拿到 data 分支的文件清单（旧 token 过期时自动退回匿名读取，绝不锁死） */
  function treeMap() {
    return apiGetWithAnonFallback(CFG.apiBase + '/repos/' + CFG.repo + '/git/trees/' + encodeURIComponent(CFG.branch) + '?recursive=1')
      .then(function (res) {
        if (res.status === 404 || res.status === 409) return {};
        if (res.status === 401 || res.status === 403) { apiBrokenAt = Date.now(); return null; }
        if (!res.ok) return null;
        return res.json().then(function (data) {
          var map = {};
          ((data && data.tree) || []).forEach(function (node) {
            if (node && node.path) map[node.path] = node.sha;
          });
          return map;
        });
      })
      .catch(function () { return null; });
  }

  /* 把「取文件清单」这一步和「密码派生」并行起来，省掉一个来回。
     注意清单会过期：自己写过东西、或者清单太旧，都必须重新取一次，
     否则「密码还没输的这段时间里对方刚加的文件」会被漏掉。 */
  var treePrefetch = null;
  var treePrefetchAt = 0;
  var treeDirty = false;

  function prefetchTree() {
    if (!configured || treePrefetch) return;
    treePrefetchAt = Date.now();
    treePrefetch = treeMap();
    treePrefetch.then(function () { }, function () { });   /* 别留未处理的 rejection */
  }

  function dropTree() {
    treePrefetch = null;
    treeDirty = true;
  }

  function takeTree() {
    var p = treePrefetch;
    treePrefetch = null;
    var fresh = p && !treeDirty && (Date.now() - treePrefetchAt) < 120000;
    treeDirty = false;
    return fresh ? p : treeMap();
  }

  /* ---------------- 空间的建立 / 解锁 ---------------- */
  function metaPath() { return CFG.dir + '/meta.json'; }

  function readMeta(force) {
    /* 刚读过就复用：省掉一次往返（首次进空间时最明显） */
    if (!force && META && META._at && (Date.now() - META._at) < 60000) return Promise.resolve(META);
    return readTextFile(metaPath()).then(function (file) {
      if (!file) return null;
      var meta = null;
      try { meta = JSON.parse(file.text); } catch (e) { meta = null; }
      if (!meta || !meta.salt || !meta.wrap) return null;
      meta.sha = file.sha;
      meta._at = Date.now();
      return meta;
    });
  }

  function rememberDek(key, rawBytes) {
    DEK = key;
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(DEK_KEY, toB64(rawBytes)); } catch (e) { /* 忽略 */ }
  }

  function restoreDek() {
    var ls = storage();
    if (!ls) return Promise.resolve(false);
    var raw = '';
    try { raw = ls.getItem(DEK_KEY) || ''; } catch (e) { raw = ''; }
    if (!raw) return Promise.resolve(false);
    return importDek(fromB64(raw)).then(function (key) { DEK = key; return true; }, function () { return false; });
  }

  function clearKey() {
    DEK = null;
    var ls = storage();
    if (ls) {
      try { ls.removeItem(DEK_KEY); } catch (e) { /* 忽略 */ }
    }
    emit('status', status());
  }

  function unlockTokenFromConfig(password) {
    var enc = CFG.encryptedToken;
    if (!enc || !enc.salt || !enc.ct || !SECURE || !password) return Promise.resolve('');
    return deriveKek(password, fromB64(enc.salt), enc.iter || CFG.iterations).then(function (kek) {
      return aesDecrypt(kek, fromB64(enc.ct)).then(function (bytes) {
        return utf8Text(bytes).trim();
      });
    }).catch(function () { return ''; });
  }

  function wrapTokenWithDek(dekKey, tok) {
    if (!dekKey || !tok || !SECURE) return Promise.resolve('');
    return aesEncrypt(dekKey, utf8Bytes(tok)).then(function (bytes) { return toB64(bytes); }).catch(function () { return ''; });
  }

  function unwrapTokenWithDek(dekKey, wrapped) {
    if (!dekKey || !wrapped || !SECURE) return Promise.resolve('');
    return aesDecrypt(dekKey, fromB64(wrapped)).then(function (bytes) { return utf8Text(bytes).trim(); }).catch(function () { return ''; });
  }

  function cleanMetaPayload(meta) {
    return {
      v: meta.v || 2,
      kdf: meta.kdf || 'PBKDF2-SHA256',
      iter: meta.iter || CFG.iterations,
      salt: meta.salt,
      wrap: meta.wrap,
      wrappedToken: meta.wrappedToken || '',
      tokenAt: Number(meta.tokenAt) || Date.now(),
      at: Number(meta.at) || Date.now()
    };
  }

  function persistWrappedTokenToMeta(dekKey, tok, metaHint) {
    if (!dekKey || !tok || !SECURE) return Promise.resolve(false);
    var loadMeta = metaHint ? Promise.resolve(metaHint) : readMeta(true);
    return loadMeta.then(function (meta) {
      if (!meta || !meta.salt || !meta.wrap) return false;
      return wrapTokenWithDek(dekKey, tok).then(function (wt) {
        if (!wt) return false;
        var nextMeta = cleanMetaPayload(meta);
        nextMeta.wrappedToken = wt;
        nextMeta.tokenAt = Date.now();
        return putFile(metaPath(), toB64(utf8Bytes(JSON.stringify(nextMeta))), 'space: 同步加密写入凭证', meta.sha || '', true)
          .then(function (newSha) {
            nextMeta.sha = newSha || meta.sha || '';
            nextMeta._at = Date.now();
            META = nextMeta;
            if (nextMeta.sha) { lastMetaSha = nextMeta.sha; saveCache(); }
            return true;
          });
      });
    }).catch(function () { return false; });
  }

  /* 从云端 meta.json 自动同步最新写入密钥（支持另一台设备或部署脚本轮换后无感接管） */
  var tokenSyncing = null;
  function syncTokenFromCloud(force) {
    if (!DEK || !configured) return Promise.resolve(false);
    if (tokenSyncing) return tokenSyncing;
    tokenSyncing = readMeta(!!force).then(function (meta) {
      if (!meta) return false;
      META = meta;
      if (meta.sha && meta.sha !== lastMetaSha) {
        lastMetaSha = meta.sha;
        saveCache();
      }
      if (!meta.wrappedToken) return false;
      return unwrapTokenWithDek(DEK, meta.wrappedToken).then(function (fresh) {
        if (!fresh) return false;
        var current = token();
        if (fresh !== current) {
          setToken(fresh);
          branchState = 0;
          apiBrokenAt = 0;
          return true;
        }
        return false;
      });
    }).catch(function () { return false; }).then(function (changed) {
      tokenSyncing = null;
      return changed;
    });
    return tokenSyncing;
  }

  /* 按优先级在多个候选密钥中挑出实际具备仓库写权限的那一枚 */
  function pickWorkingToken(candidates) {
    var unique = [];
    for (var i = 0; i < candidates.length; i += 1) {
      var t = String(candidates[i] || '').trim();
      if (t && unique.indexOf(t) < 0) unique.push(t);
    }
    if (!unique.length) return Promise.resolve('');
    if (unique.length === 1) return Promise.resolve(unique[0]);
    var idx = 0;
    function next() {
      if (idx >= unique.length) return Promise.resolve(unique[0]);
      var cand = unique[idx++];
      return verifyToken(cand).then(function (res) {
        if (res.ok || res.offline) return cand;
        return next();
      });
    }
    return next();
  }

  function openWithMeta(meta, password) {
    /* 密码派生要几百毫秒，这段时间和「取文件清单」没有依赖关系，并行做掉 */
    prefetchTree();
    return deriveKek(password, fromB64(meta.salt), meta.iter).then(function (kek) {
      return aesDecrypt(kek, fromB64(meta.wrap)).then(function (dekBytes) {
        return importDek(dekBytes).then(function (key) {
          META = meta;
          META._at = Date.now();
          if (meta.sha) lastMetaSha = meta.sha;
          rememberDek(key, dekBytes);
          saveCache();
          /* 自动汇聚三路候选密钥（云端 meta.wrappedToken / config.encryptedToken / 本机已存密钥）：
             无论密钥在哪一端更新过，只要密码正确，自动选出有效可写的那一枚并回写云端 meta.json！ */
          return Promise.all([
            meta.wrappedToken ? unwrapTokenWithDek(key, meta.wrappedToken) : Promise.resolve(''),
            unlockTokenFromConfig(password)
          ]).then(function (pair) {
            var tokMeta = pair[0] || '';
            var tokCfg = pair[1] || '';
            var tokLocal = token() || '';
            var metaAt = Number(meta.tokenAt || meta.at) || 0;
            var cfgAt = Number(CFG.encryptedToken && CFG.encryptedToken.at) || 0;
            var ordered = (tokCfg && cfgAt > metaAt)
              ? [tokCfg, tokMeta, tokLocal]
              : [tokMeta, tokCfg, tokLocal];
            return pickWorkingToken(ordered).then(function (chosen) {
              if (chosen) {
                setToken(chosen);
                branchState = 0;
                apiBrokenAt = 0;
                if (chosen !== tokMeta) {
                  persistWrappedTokenToMeta(key, chosen, meta);
                }
              }
              emit('status', status());
              return true;
            });
          });
        });
      });
    }).then(null, function () {
      var err = new Error('密码不对');
      err.wrongPassword = true;
      throw err;
    });
  }

  /* 手动更换写入密钥：先验证写权限，再同步加密写回云端 meta.json，让所有设备输入密码即可自动生效 */
  function updateToken(newValue) {
    var clean = String(newValue == null ? '' : newValue).trim();
    if (!clean) return Promise.reject(new Error('先把密钥粘进来'));
    return verifyToken(clean).then(function (res) {
      if (!res.ok) {
        throw new Error(res.status === 401
          ? '这枚密钥无效或已过期（401），请重新生成 GitHub 写入密钥'
          : (res.message || '密钥验证未通过'));
      }
      setToken(clean);
      branchState = 0;
      apiBrokenAt = 0;
      if (!DEK) return { ok: true, syncedCloud: false };
      return persistWrappedTokenToMeta(DEK, clean).then(function (synced) {
        return flushQueue().then(function () {
          emit('status', status());
          return { ok: true, syncedCloud: !!synced };
        });
      });
    });
  }

  function createSpace(password) {
    if (!SECURE) return Promise.reject(new Error('这台浏览器不支持加密（要 https 或 localhost）'));
    var ensureTok = hasToken()
      ? Promise.resolve(token())
      : unlockTokenFromConfig(password).then(function (tok) { if (tok) setToken(tok); return tok; });
    return ensureTok.then(function () {
      if (!hasToken()) return Promise.reject(new Error('第一次建立云端空间需要先在设置里贴写入密钥'));
      var salt = toB64(randomBytes(16));
      var dekBytes = randomBytes(32);
      var meta = {
        v: 2,
        kdf: 'PBKDF2-SHA256',
        iter: CFG.iterations,
        salt: salt,
        wrap: '',
        wrappedToken: '',
        at: Date.now()
      };
      return deriveKek(password, fromB64(salt), CFG.iterations).then(function (kek) {
        return aesEncrypt(kek, dekBytes);
      }).then(function (wrapped) {
        meta.wrap = toB64(wrapped);
        return importDek(dekBytes).then(function (key) {
          return wrapTokenWithDek(key, token()).then(function (wt) {
            if (wt) meta.wrappedToken = wt;
            return putFile(metaPath(), toB64(utf8Bytes(JSON.stringify(meta))), 'space: 建立加密空间').then(function (sha) {
              meta.sha = sha;
              meta._at = Date.now();
              META = meta;
              rememberDek(key, dekBytes);
              emit('status', status());
              return true;
            });
          });
        });
      }).catch(function (err) {
        /* 两个人同时第一次打开：别人已经建好了，就用同一密码打开 */
        if (err && err.conflict) {
          return readMeta().then(function (meta2) {
            if (!meta2) throw err;
            return openWithMeta(meta2, password);
          });
        }
        throw err;
      });
    });
  }

  function hasSpace() {
    if (!configured) return Promise.resolve(false);
    return readMeta().then(function (meta) {
      META = meta;
      return !!meta;
    }).catch(function () { return false; });
  }

  function unlock(password) {
    if (!configured) return Promise.resolve(true);
    return readMeta().then(function (meta) {
      if (!meta) return createSpace(password);
      return openWithMeta(meta, password);
    });
  }

  function changePassword(newPassword) {
    if (!DEK) return Promise.reject(new Error('先输入现在的密码'));
    return subtle.exportKey('raw', DEK).then(function (raw) {
      var salt = toB64(randomBytes(16));
      return deriveKek(newPassword, fromB64(salt), CFG.iterations).then(function (kek) {
        return aesEncrypt(kek, new Uint8Array(raw)).then(function (wrapped) {
          return readMeta().then(function (old) {
            var meta = {
              v: 2,
              kdf: 'PBKDF2-SHA256',
              iter: CFG.iterations,
              salt: salt,
              wrap: toB64(wrapped),
              wrappedToken: (old && old.wrappedToken) ? old.wrappedToken : '',
              tokenAt: (old && old.tokenAt) ? old.tokenAt : Date.now(),
              at: (old && old.at) ? old.at : Date.now()
            };
            var ensureWt = (!meta.wrappedToken && hasToken())
              ? wrapTokenWithDek(DEK, token()).then(function (wt) { if (wt) meta.wrappedToken = wt; })
              : Promise.resolve();
            return ensureWt.then(function () {
              return putFile(metaPath(), toB64(utf8Bytes(JSON.stringify(meta))), 'space: 换密码', old ? old.sha : '');
            }).then(function (sha) {
                meta.sha = sha;
                META = meta;
                return true;
              });
          });
        });
      });
    });
  }

  /* ---------------- 文档 ---------------- */
  function docPath(key) { return CFG.dir + '/docs/' + key + '.json'; }

  function readDoc(key) {
    return readTextFile(docPath(key)).then(function (file) {
      if (!file) return null;
      return decryptText(file.text).then(function (plain) {
        var obj = null;
        try { obj = JSON.parse(plain); } catch (e) { obj = null; }
        return {
          sha: file.sha,
          rev: Number(obj && obj.rev) || 0,
          updatedAt: (obj && obj.updatedAt) || '',
          payload: (obj && obj.payload && typeof obj.payload === 'object') ? obj.payload : {}
        };
      });
    });
  }

  function writeDoc(key, row, shaHint) {
    return encryptText(JSON.stringify({ rev: row.rev, updatedAt: row.updatedAt, payload: row.payload }))
      .then(function (text) {
        return putFile(docPath(key), toB64(utf8Bytes(text)), 'space: ' + key, shaHint);
      });
  }

  function syncDoc(key, map) {
    var path = docPath(key);
    var known = docs[key];
    if (map) {
      var sha = map[path];
      if (sha === undefined) return Promise.resolve();                 /* 远端还没有这个文件 */
      if (known && known.sha && known.sha === sha) return Promise.resolve();  /* 没变，不用读 */
    }
    return readDoc(key).then(function (row) {
      if (!row) return;
      docs[key] = row;
      saveCache();
      emit('change', { key: key, payload: clone(row.payload) });
    }).catch(function () { /* 单条失败不影响其它 */ });
  }

  function fetchAll() {
    if (!configured || !DEK) return Promise.resolve(false);
    return takeTree().then(function (map) {
      var mSha = map && map[metaPath()];
      var tokenStep = ((mSha && mSha !== lastMetaSha) || !hasToken())
        ? syncTokenFromCloud(true)
        : Promise.resolve(false);
      return tokenStep.then(function () {
        var jobs = [];
        for (var i = 0; i < CFG.docs.length; i += 1) jobs.push(syncDoc(CFG.docs[i], map));
        return Promise.all(jobs);
      });
    }).then(function () {
      lastSync = Date.now();
      online = true;
      lastError = '';
      saveCache();
      emit('status', status());
      emit('change', { key: null, payload: null });
      return true;
    }).catch(function (err) {
      lastError = (err && err.message) || '同步失败';
      emit('status', status());
      return false;
    });
  }

  /* 把旧版本留在本机、云端还没有的文档补传上去 */
  function pushSeeds() {
    if (!pendingSeed.length || !hasToken() || !DEK) return Promise.resolve();
    var keys = pendingSeed.slice();
    pendingSeed = [];
    saveCache();
    var p = Promise.resolve();
    keys.forEach(function (key) {
      p = p.then(function () {
        var local = docs[key];
        if (!local) return null;
        return readDoc(key).then(function (row) {
          if (row) return null;    /* 云端已经有了，不覆盖 */
          /* 第三个参数是「文件当前的 sha」：新建的文件没有 sha，必须留空 */
          return writeDoc(key, { rev: 1, updatedAt: new Date().toISOString(), payload: local.payload }, '');
        }).catch(function () { return null; });
      });
    });
    return p;
  }

  function clone(v) {
    if (v === null || typeof v !== 'object') return v;
    return JSON.parse(JSON.stringify(v));
  }

  /* 每个 key 串行执行，避免快速连点时自己踩自己 */
  function chain(key, task) {
    var prev = chains[key] || Promise.resolve();
    var run = prev.then(task, task);
    chains[key] = run.then(function () { }, function () { });
    return run;
  }

  function enqueue(key, payload) {
    var found = false;
    for (var i = 0; i < queue.length; i += 1) {
      if (queue[i].key === key) { queue[i].payload = payload; found = true; break; }
    }
    if (!found) queue.push({ key: key, payload: payload });
    saveQueue();
    emit('status', status());
  }

  function flushQueue() {
    if (!configured || !DEK || !queue.length) return Promise.resolve();
    var snapshot = queue.slice();
    queue = [];
    saveQueue();
    var p = Promise.resolve();
    snapshot.forEach(function (item) {
      p = p.then(function () {
        return mutate(item.key, function () { return clone(item.payload); }, 2).then(null, function () { return null; });
      });
    });
    return p.then(function () { emit('status', status()); });
  }

  /* ---------------- 对外：读写 ---------------- */
  function get(key) {
    var d = docs[key];
    return d ? clone(d.payload) : null;
  }

  /* 把结果先落到本地（内存 + 缓存）并广播，界面可以立刻重绘 */
  function applyLocal(key, next) {
    docs[key] = {
      payload: next,
      rev: (docs[key] ? docs[key].rev : 0) + 1,
      updatedAt: new Date().toISOString(),
      sha: docs[key] ? docs[key].sha : ''
    };
    saveCache();
    emit('change', { key: key, payload: clone(next), local: true });
    return next;
  }

  function maybeStartPersist(key, updater, next, strict) {
    if (!configured) {
      markPending(key);
      return Promise.resolve({ ok: true, local: true });
    }
    if (!DEK) {
      markPending(key);
      return Promise.resolve({ ok: false, error: new Error('还没有解锁空间') });
    }
    /* 后台写：界面不等它。失败进队列，并把失败结果交回给调用方去提示 */
    return mutate(key, updater, 3, strict).then(function () {
      return { ok: true };
    }, function (err) {
      return { ok: false, error: err };
    });
  }

  function set(key, payload) {
    var next = clone(payload);
    applyLocal(key, next);
    var synced = maybeStartPersist(key, function () { return clone(next); }, next, true);
    var result = Promise.resolve(next);
    result.synced = synced;
    return result;
  }

  /* 乐观更新：立刻返回改好的本地结果，云端慢慢写。
     用户点一下界面就变，不用等网络 —— 这是「点了要愣一秒」的正解。 */
  function apply(key, updater) {
    var base = get(key) || {};
    var next = updater(clone(base));
    if (next === undefined || next === null) {
      var unchanged = Promise.resolve(base);
      unchanged.synced = Promise.resolve({ ok: true });
      return unchanged;
    }
    applyLocal(key, next);
    var synced = maybeStartPersist(key, updater, next, true);
    var result = Promise.resolve(next);
    result.synced = synced;
    return result;
  }

  /* 读最新 -> 改 -> 带版本校验写回；冲突就重读重试，两个人同时改不会互相盖掉 */
  function mutate(key, updater, attempts, strict) {
    var left = typeof attempts === 'number' ? attempts : 3;
    if (!configured || !DEK) {
      var base = get(key) || {};
      var next = updater(clone(base));
      if (next === undefined || next === null) return Promise.resolve(base);
      applyLocal(key, next);
      markPending(key);
      return Promise.resolve(next);
    }
    return chain(key, function () {
      function attempt(n) {
        var revAtStart = docs[key] ? docs[key].rev : 0;
        return readDoc(key).then(function (remote) {
          var base = (remote && remote.payload) ? clone(remote.payload) : {};
          var next = updater(clone(base));
          if (next === undefined || next === null) return base;
          var rev = ((remote && remote.rev) || 0) + 1;
          var updatedAt = new Date().toISOString();
          return writeDoc(key, { rev: rev, updatedAt: updatedAt, payload: next }, remote ? remote.sha : '')
            .then(function (sha) {
              /* 写回期间用户又点了几下：别用这次的旧结果盖掉更新的本地状态 */
              if (docs[key] && docs[key].rev > revAtStart) return next;
              docs[key] = { payload: next, rev: rev, updatedAt: updatedAt, sha: sha };
              saveCache();
              emit('change', { key: key, payload: clone(next) });
              emit('status', status());
              return next;
            });
        }).catch(function (err) {
          if (err && err.conflict && n > 1) return attempt(n - 1);
          if (err && err.locked) throw err;
          /* 断网 / 没有密钥：本地已经是这次改动的结果（apply 已经先改过），
             直接把它放进待发队列就行。这里绝对不能再套一次 updater，
             否则「打勾」会被翻回去、新增的一条会变成两条。 */
          var current = docs[key];
          if (!current) {
            var base2 = get(key) || {};
            var made = updater(clone(base2));
            if (made === undefined || made === null) return base2;
            applyLocal(key, made);
            current = docs[key];
          }
          enqueue(key, clone(current.payload));
          emit('change', { key: key, payload: clone(current.payload), local: true });
          if (strict) throw err;
          return current.payload;
        });
      }
      return attempt(left);
    });
  }

  function refresh() {
    if (!configured) return Promise.resolve(false);
    if (!DEK) return Promise.resolve(false);
    return flushQueue().then(pushSeeds).then(fetchAll);
  }

  /* ---------------- 对外：照片 ---------------- */
  function bytesOf(input) {
    if (input instanceof Uint8Array) return Promise.resolve(input);
    if (input && typeof input.arrayBuffer === 'function') {
      return input.arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
    }
    return Promise.reject(new Error('读不出这个文件'));
  }

  function mimeOf(name) {
    var ext = String(name || '').toLowerCase().split('.').pop();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    return 'image/jpeg';
  }

  function mediaFile(name) { return CFG.dir + '/media/' + name; }

  function uploadMedia(data, name) {
    if (!DEK) return Promise.reject(new Error('先输入空间密码'));
    var filename = name || ('m' + Date.now() + '.jpg');
    return bytesOf(data).then(function (bytes) {
      return aesEncrypt(DEK, bytes).then(function (buf) {
        return putFile(mediaFile(filename), toB64(buf), 'media: ' + filename);
      }).then(function (sha) {
        return { name: filename, sha: sha, size: bytes.length, mime: mimeOf(filename) };
      });
    });
  }

  function readMedia(name) {
    if (!DEK) return Promise.reject(new Error('先输入空间密码'));
    return readBinaryFile(mediaFile(name)).then(function (file) {
      if (!file) return null;
      return aesDecrypt(DEK, file.bytes).then(function (bytes) {
        return { name: name, bytes: bytes, mime: mimeOf(name), sha: file.sha };
      });
    });
  }

  function deleteMedia(name) {
    return deleteFile(mediaFile(name), 'media: 删除 ' + name);
  }

  /* ---------------- 密码哈希（旧逻辑，给密码门和票据用） ---------------- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256(ascii) {
    function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
    var maxWord = Math.pow(2, 32);
    var hash = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var k = K.slice(0);
    var i, j;

    var utf8 = [];
    for (i = 0; i < ascii.length; i += 1) {
      var code = ascii.charCodeAt(i);
      if (code < 0x80) utf8.push(code);
      else if (code < 0x800) utf8.push(0xc0 | (code >> 6), 0x80 | (code & 63));
      else if (code < 0xd800 || code >= 0xe000) utf8.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
      else {
        i += 1;
        var code2 = 0x10000 + (((code & 0x3ff) << 10) | (ascii.charCodeAt(i) & 0x3ff));
        utf8.push(0xf0 | (code2 >> 18), 0x80 | ((code2 >> 12) & 63), 0x80 | ((code2 >> 6) & 63), 0x80 | (code2 & 63));
      }
    }
    var asciiBitLength = utf8.length * 8;

    hash = hash.slice(0, 8);
    k = k.slice(0, 64);

    var padded = utf8.slice(0);
    padded.push(0x80);
    while (padded.length % 64 !== 56) padded.push(0);
    var lenHi = Math.floor(asciiBitLength / maxWord);
    var lenLo = asciiBitLength >>> 0;
    for (i = 0; i < 4; i += 1) padded.push((lenHi >>> (24 - i * 8)) & 255);
    for (i = 0; i < 4; i += 1) padded.push((lenLo >>> (24 - i * 8)) & 255);

    for (j = 0; j < padded.length; j += 64) {
      var w = new Array(64);
      var chunk = padded.slice(j, j + 64);
      for (i = 0; i < 16; i += 1) {
        w[i] = (chunk[i * 4] << 24) | (chunk[i * 4 + 1] << 16) | (chunk[i * 4 + 2] << 8) | chunk[i * 4 + 3];
      }
      for (i = 16; i < 64; i += 1) {
        var s0 = rightRotate(w[i - 15], 7) ^ rightRotate(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rightRotate(w[i - 2], 17) ^ rightRotate(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = hash[0], b = hash[1], c = hash[2], d = hash[3], e = hash[4], f = hash[5], g = hash[6], h = hash[7];
      for (i = 0; i < 64; i += 1) {
        var S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + k[i] + w[i]) | 0;
        var S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      hash[0] = (hash[0] + a) | 0; hash[1] = (hash[1] + b) | 0;
      hash[2] = (hash[2] + c) | 0; hash[3] = (hash[3] + d) | 0;
      hash[4] = (hash[4] + e) | 0; hash[5] = (hash[5] + f) | 0;
      hash[6] = (hash[6] + g) | 0; hash[7] = (hash[7] + h) | 0;
    }

    var hex = '';
    for (i = 0; i < 8; i += 1) {
      var part = (hash[i] >>> 0).toString(16);
      while (part.length < 8) part = '0' + part;
      hex += part;
    }
    return hex;
  }

  function hashPassword(password, salt) {
    return sha256(String(salt || '') + '\u0001' + String(password == null ? '' : password));
  }
  function makeSalt() {
    var s = '';
    var pool = 'abcdefghijklmnopqrstuvwxyz0123456789';
    for (var i = 0; i < 16; i += 1) s += pool.charAt(Math.floor(Math.random() * pool.length));
    return s;
  }

  /* ---------------- 登录票据 ---------------- */
  function readTicket() {
    var ls = storage();
    try { return global.sessionStorage.getItem(TICKET_KEY) || (ls && ls.getItem(TICKET_KEY)) || ''; } catch (e) { return ''; }
  }
  function writeTicket(value) {
    var ls = storage();
    try {
      if (value) {
        global.sessionStorage.setItem(TICKET_KEY, value);
        if (ls) ls.setItem(TICKET_KEY, value);
      } else {
        global.sessionStorage.removeItem(TICKET_KEY);
        if (ls) ls.removeItem(TICKET_KEY);
      }
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 自检 ---------------- */
  function selfTest() {
    var steps = [];
    function step(name, fn) {
      return fn().then(function (detail) {
        steps.push({ name: name, ok: true, detail: detail || '' });
      }, function (err) {
        steps.push({ name: name, ok: false, detail: (err && (err.message || err.error)) || String(err) });
      });
    }
    var first = configured ? Promise.resolve() : Promise.reject(new Error('config.js 里的 storage.repo 还没填'));
    return first
      .then(function () { return step('仓库配置', function () { return Promise.resolve(CFG.repo + ' · 分支 ' + CFG.branch); }); })
      .then(function () {
        return step('加密通道', function () {
          if (!SECURE) throw new Error('浏览器不支持 WebCrypto（需要 https 或 localhost）');
          if (!DEK) throw new Error('还没解锁：先输入空间密码');
          var probe = 'catfish-' + Date.now();
          return encryptText(probe).then(function (box) { return decryptText(box); }).then(function (back) {
            if (back !== probe) throw new Error('加密往返对不上');
            return 'PBKDF2 ' + (META ? META.iter : CFG.iterations) + ' 次 · AES-256-GCM 正常';
          });
        });
      })
      .then(function () {
        return step('读取 meta', function () {
          return readMeta(true).then(function (meta) {
            if (!meta) throw new Error('仓库里还没有 meta.json（还没建立空间）');
            return '已建立于 ' + new Date(Number(meta.at) || 0).toLocaleString();
          });
        });
      })
      .then(function () {
        return step('写入密钥校验', function () {
          if (!hasToken()) {
            return syncTokenFromCloud(true).then(function () {
              if (!hasToken()) throw new Error('还没有写入密钥');
              return verifyToken(token());
            }).then(function (res) {
              if (!res.ok) throw new Error(res.message || '写入密钥不可用');
              return '已自动从云端恢复有效写入密钥';
            });
          }
          return verifyToken(token()).then(function (res) {
            if (res.ok) return '当前写入密钥有效且具备仓库写权限';
            return syncTokenFromCloud(true).then(function (changed) {
              if (!changed) throw new Error(res.status === 401 ? '写入密钥已过期（401），需更新' : (res.message || '写入密钥不可用'));
              return verifyToken(token()).then(function (res2) {
                if (!res2.ok) throw new Error(res2.message || '云端密钥也不可用');
                return '已自动切换为云端最新写入密钥';
              });
            });
          });
        });
      })
      .then(function () {
        return step('写入测试', function () {
          var path = CFG.dir + '/.selftest.json';
          var payload = toB64(utf8Bytes('ping ' + Date.now()));
          return putFile(path, payload, 'space: 自检').then(function () {
            return deleteFile(path, 'space: 自检清理');
          }).then(function () { return '写入 / 删除都通过'; });
        });
      })
      .then(function () { return { steps: steps, status: status() }; });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    loadCache();
    if (!configured) {
      emit('status', status());
      return Promise.resolve(false);
    }
    if (!SECURE) {
      lastError = '这台浏览器不支持加密（要 https 或 localhost）';
      emit('status', status());
      return Promise.resolve(false);
    }
    return restoreDek().then(function (ok) {
      if (!ok) {
        /* 还没有密钥：先把文件清单问一遍，等用户输密码时直接就能用（省一个来回） */
        prefetchTree();
        emit('status', status());
        return false;
      }
      return refresh().then(function () { return true; }, function () { return false; });
    });
  }

  function startPolling() {
    if (polling || !configured) return;
    polling = true;
    var timer = setInterval(function () {
      if (global.document && global.document.hidden) return;
      if (!DEK) return;
      refresh();
    }, hasToken() ? POLL_MS : 300000);   /* 没密钥的设备走匿名读取，5 分钟才问一次，省配额 */
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('online', function () { online = true; refresh(); });
    global.addEventListener('offline', function () { online = false; emit('status', status()); });
  }
  if (typeof global.document !== 'undefined' && global.document.addEventListener) {
    global.document.addEventListener('visibilitychange', function () {
      if (!global.document.hidden) refresh();
    });
    if (global.document.readyState !== 'loading') startPolling();
    else global.document.addEventListener('DOMContentLoaded', startPolling);
  }

  var readyPromise = init();

  global.Space = {
    ready: readyPromise,
    configured: configured,
    config: CFG,
    status: status,
    on: on,
    get: get,
    set: set,
    apply: apply,
    mutate: mutate,
    refresh: refresh,
    unlock: unlock,
    hasSpace: hasSpace,
    createSpace: createSpace,
    changePassword: changePassword,
    locked: function () { return !DEK; },
    hasKey: function () { return !!DEK; },
    clearKey: clearKey,
    token: token,
    setToken: setToken,
    updateToken: updateToken,
    verifyToken: verifyToken,
    syncTokenFromCloud: syncTokenFromCloud,
    hasToken: hasToken,
    uploadMedia: uploadMedia,
    readMedia: readMedia,
    deleteMedia: deleteMedia,
    uploadFile: function (blob, name) {
      return uploadMedia(blob, name).then(function (row) {
        return { url: row.name, name: row.name, sha: row.sha, size: row.size };
      });
    },
    sha256: sha256,
    hashPassword: hashPassword,
    makeSalt: makeSalt,
    readTicket: readTicket,
    writeTicket: writeTicket,
    ticketKey: TICKET_KEY,
    selfTest: selfTest
  };
})(typeof window !== 'undefined' ? window : globalThis);

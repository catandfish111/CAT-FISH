/* ============================================================
   轻量 Hash 路由：让独立页面支持微信 / 手机返回键
   ============================================================ */
(function (global) {
  'use strict';

  var handlers = {};
  var current = '';

  function parse(hash) {
    var raw = String(hash || location.hash || '').replace(/^#\/?/, '');
    var clean = raw.split('?')[0].replace(/\/+$/, '');
    var parts = clean ? clean.split('/') : [];
    return { path: clean, head: parts[0] || '', tail: parts.slice(1) };
  }

  function dispatch() {
    var info = parse();
    current = info.path;
    var fn = handlers[info.head] || handlers[''];
    if (typeof fn === 'function') fn(info);
    syncNav(info.head);
  }

  function syncNav(head) {
    var items = document.querySelectorAll('.space-nav-item');
    for (var i = 0; i < items.length; i++) {
      var target = items[i].getAttribute('data-route') || '';
      items[i].classList.toggle('is-active', target === head);
    }
  }

  function go(path) {
    var clean = String(path || '').replace(/^#?\/?/, '');
    var next = clean ? '#/' + clean : '#/';
    if (location.hash === next) {
      dispatch();
      return;
    }
    location.hash = next;
  }

  function back() {
    if (history.length > 1 && location.hash && location.hash !== '#/') {
      history.back();
    } else {
      go('');
    }
  }

  function register(head, fn) {
    handlers[head] = fn;
  }

  window.addEventListener('hashchange', dispatch);

  global.SpaceRouter = {
    go: go,
    back: back,
    parse: parse,
    register: register,
    dispatch: dispatch,
    current: function () { return current; }
  };
})(window);

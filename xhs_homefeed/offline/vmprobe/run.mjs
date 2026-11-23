#!/usr/bin/env node
/**
 * run.mjs — 纯 Node（无浏览器、无网络）运行 mnsv2 JSVMP payload
 *
 *   node offline/vmprobe/run.mjs "<sign_string>" <x5> <pm> [--layer N] [--preload-ds] [--raw]
 *
 * 输出（stdout 单行 JSON）：
 *   成功 {"x3":"mns0301_..."}
 *   失败 {"error":"...","lastMissing":"...","pc":N,...}
 *
 * 每次运行都会把探针日志写到 out/run-<ts>-<layer>.log（只写文件，不刷屏）。
 *
 * 环境分层（--layer，默认 3）：
 *   0  裸 vm 全局（只挂 window/self 别名）—— 复现 `func.apply is not a function`
 *   1  + 最小 DOM/存储/性能桩（document/navigator/localStorage/screen/performance/...）
 *   2  + 站点 ds payload 先跑（定义 __$c/__bc/_dsf/_dsn/_dsl 与解释器钩子）
 *   3  + 从插桩日志反推出的宿主钩子补丁（见 PATCHES）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = 'D:/ds_work/js_reverse_projects/xhs_homefeed';
const OUT = path.join(ROOT, 'offline/vmprobe/out');
fs.mkdirSync(OUT, { recursive: true });

const argv = process.argv.slice(2);
const flags = {};
const pos = [];
let noTrace = false;
const appliedPatches = [];
for (const a of argv) {
  if (/^--layer=\d+$/.test(a)) flags.layer = +a.split('=')[1];
  else if (/^--patch=\d+$/.test(a)) flags.patch = +a.split('=')[1];
  else if (a === '--preload-ds') flags.preloadDs = true;
  else if (a === '--raw') flags.raw = true;
  else if (a === '--no-trace') noTrace = true;
  else if (a === '--entity') flags.entity = true;
  else if (/^--hook=/.test(a)) flags.hook = a.split('=')[1];
  else pos.push(a);
}
const LAYER = flags.layer == null ? 3 : flags.layer;
let winProxy = null;
const sign = pos[0] ?? '/api/sns/web/v1/homefeed{}';
const x5 = pos[1] ?? 'b59db743d13851dd0ee28e72cc8c936f';
const pm = pos[2] ?? '6cb167ba87e1a756420d916fc234803c';

const ts = new Date().toISOString().replace(/[:.]/g, '-');
const LOG = path.join(OUT, `run-L${LAYER}${flags.raw ? '-raw' : ''}-${ts}.log`);
const events = [];
const throws = [];
let fatal = null;
let fatalAll = 0;
let throwAt = null;

/* ---------------- 宿主侧探针接收器 ---------------- */
const probe = {
  event(kind, name, obj) {
    if (events.length > 40000) return;
    events.push({ kind, name, obj });
  },
  fatal(info) {
    fatalAll++;
    if (fatalAll > 40) return;
    if (!fatal) fatal = info;
    events.push({ kind: 'invoke_fail', name: info.d_key, obj: info });
  },
  final(info) {
    events.push({ kind: 'final', name: 'iife', obj: info });
  },
  throwAt(err, ins, pc, stats) {    if (throws.length > 60) return;
    const rec = { message: String(err && err.message), name: String(err && err.constructor && err.constructor.name), pc, instr: Array.isArray(ins) ? ins.slice() : ins, stats };
    throws.push(rec);
    if (throwAt) return;
    throwAt = rec;
  }
};

/* ---------------- 窗口读取追踪（self.X / window.X 全量） ---------------- */
const winReads = [];
const readSeen = new Map();
function wrapWindow(realGlobal) {
  const H = probe;
  return new Proxy(realGlobal, {
    get(t, p, r) {
      const v = Reflect.get(t, p, r);
      if (typeof p === 'string') {
        const n = (readSeen.get(p) || 0) + 1;
        readSeen.set(p, n);
        if (n <= 3 && H) {
          const d = { prop: p, type: typeof v, value: preview(v), nth: n };
          if (winReads.length < 4000) winReads.push(d);
          try { H.event('win_get', p, d); } catch (e) {}
        }
      }
      return v;
    },
    set(t, p, v) {
      if (typeof p === 'string' && H) {
        const isNew = !(p in t);
        try { H.event('win_set', p, { prop: p, isNew, type: typeof v, value: preview(v) }); } catch (e) {}
      }
      return Reflect.set(t, p, v);
    },
    has(t, p) { return Reflect.has(t, p); }
  });
}
function preview(v) {
  const t = typeof v;
  if (v === null) return 'null';
  if (t === 'undefined') return 'undefined';
  if (t === 'string') return 's:' + (v.length > 80 ? v.slice(0, 80) + '…<' + v.length + '>' : v);
  if (t === 'number' || t === 'boolean') return t + ':' + String(v);
  if (t === 'function') return 'fn:' + (v.name || 'anon') + '/' + v.length;
  return 'obj:' + Object.prototype.toString.call(v);
}

/* ---------------- 沙箱环境分层 ---------------- */
function buildContext() {
  const sandbox = Object.create(null);
  vm.createContext(sandbox, { name: 'xhs-vmprobe', codeGeneration: { strings: true, wasm: false } });
  vm.runInContext(`globalThis.window = globalThis; globalThis.self = globalThis; globalThis.top = globalThis; globalThis.parent = globalThis;`, sandbox);
  sandbox.__HOST = { probe };
  sandbox.__HOOK_KIND = flags.hook || 'undefined';

  if (LAYER >= 1) {
    vm.runInContext(ENV_L1, sandbox);
  }
  if (LAYER >= 2 || flags.preloadDs) {
    const ds = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples/sdk/sec_scripting_live.json'), 'utf8')).data.data;
    try {
      new vm.Script(ds, { filename: 'ds.js' }).runInContext(sandbox, { timeout: 15000 });
      var dsOk = true;
    } catch (e) {
      var dsOk = false;
      events.push({ kind: 'ds_error', name: 'ds.js', obj: { message: String(e && e.message) } });
    }
    sandbox.__DS_OK = dsOk;
  }
  if (LAYER >= 3) {
    for (let i = 0; i < Math.min(PATCH_MAX, PATCHES.length); i++) {
      vm.runInContext(PATCHES[i].code, sandbox);
      appliedPatches.push(PATCHES[i].id);
    }
  }
  // 最后才用 Proxy 包 window：让 VM 的 self.X / window.X 全部经过读值日志
  if (!noTrace) {
    const realGlobal = vm.runInContext('globalThis', sandbox);
    winProxy = wrapWindow(realGlobal);
    sandbox.__winProxy = winProxy;
    vm.runInContext('globalThis.window = __winProxy; globalThis.self = __winProxy;', sandbox);
    delete sandbox.__winProxy;
  } else {
    winProxy = sandbox.window;
  }
  return sandbox;
}

/* L1：最小 DOM / 存储 / 性能桩（不实现任何布局，只保证类型存在） */
const ENV_L1 = String.raw`
(function () {
  var g = globalThis;
  function fn(name, impl) { var f = impl || function () {}; try { Object.defineProperty(f, 'name', { value: name }); } catch (e) {} return f; }

  // ---- navigator ----
  var nav = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
    appName: 'Netscape', appVersion: '5.0 (Windows)', appCodeName: 'Mozilla',
    platform: 'Win32', product: 'Gecko', productSub: '20100101', vendor: '', vendorSub: '',
    language: 'zh-CN', languages: ['zh-CN', 'zh'], cookieEnabled: true, onLine: true,
    doNotTrack: 'unspecified', hardwareConcurrency: 8, deviceMemory: 8, maxTouchPoints: 0,
    webdriver: false, pdfViewerEnabled: true,
    plugins: { length: 5, item: fn('item'), namedItem: fn('namedItem'), refresh: fn('refresh') },
    mimeTypes: { length: 2, item: fn('item'), namedItem: fn('namedItem') },
    connection: { effectiveType: '4g', downlink: 10, rtt: 50, saveData: false },
    sendBeacon: fn('sendBeacon', function () { return true; })
  };
  g.navigator = nav;

  // ---- screen ----
  g.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24, availLeft: 0, availTop: 0, orientation: { type: 'landscape-primary', angle: 0 } };

  // ---- 存储 ----
  function mkStore() {
    var m = Object.create(null);
    return {
      getItem: fn('getItem', function (k) { k = String(k); return k in m ? m[k] : null; }),
      setItem: fn('setItem', function (k, v) { m[String(k)] = String(v); }),
      removeItem: fn('removeItem', function (k) { delete m[String(k)]; }),
      clear: fn('clear', function () { m = Object.create(null); }),
      key: fn('key', function (i) { return Object.keys(m)[i] ?? null; }),
      get length() { return Object.keys(m).length; }
    };
  }
  g.localStorage = mkStore();
  g.sessionStorage = mkStore();

  // ---- location / history ----
  g.location = { href: 'https://www.xiaohongshu.com/explore', protocol: 'https:', host: 'www.xiaohongshu.com', hostname: 'www.xiaohongshu.com', port: '', pathname: '/explore', search: '', hash: '', origin: 'https://www.xiaohongshu.com', ancestorOrigins: [], replace: fn('replace'), assign: fn('assign'), reload: fn('reload'), toString: fn('toString', function () { return this.href; }) };
  g.history = { length: 2, state: null, pushState: fn('pushState'), replaceState: fn('replaceState'), back: fn('back'), forward: fn('forward'), go: fn('go') };

  // ---- 元素桩 ----
  function mkStyle() { return new Proxy({ cssText: '', length: 0, getPropertyValue: fn('getPropertyValue', function () { return ''; }), setProperty: fn('setProperty'), removeProperty: fn('removeProperty', function () { return ''; }) }, { get: function (t, p) { return p in t ? t[p] : ''; }, set: function (t, p, v) { t[p] = v; return true; } }); }
  function mkEl(tag) {
    var el = {
      tagName: String(tag || 'div').toUpperCase(), nodeName: String(tag || 'div').toUpperCase(), nodeType: 1,
      style: mkStyle(), dataset: {}, children: [], childNodes: [], attributes: {},
      offsetWidth: 300, offsetHeight: 150, clientWidth: 300, clientHeight: 150,
      scrollWidth: 300, scrollHeight: 150, offsetLeft: 0, offsetTop: 0,
      innerHTML: '', innerText: '', textContent: '', className: '', id: '',
      getContext: fn('getContext', function (t) {
        if (/webgl/i.test(String(t))) return null;
        return { canvas: el, fillText: fn('fillText'), fillRect: fn('fillRect'), getImageData: fn('getImageData', function (x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w | 0, height: h | 0 }; }), measureText: fn('measureText', function (s) { return { width: String(s).length * 7 }; }), toDataURL: fn('toDataURL', function () { return 'data:image/png;base64,'; }), createLinearGradient: fn('createLinearGradient', function () { return { addColorStop: fn('addColorStop') }; }) };
      }),
      toDataURL: fn('toDataURL', function () { return 'data:image/png;base64,'; }),
      getBoundingClientRect: fn('getBoundingClientRect', function () { return { x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 150, width: 300, height: 150 }; }),
      appendChild: fn('appendChild', function (c) { el.children.push(c); return c; }),
      removeChild: fn('removeChild', function (c) { return c; }),
      insertBefore: fn('insertBefore', function (c) { return c; }),
      replaceChild: fn('replaceChild', function (c) { return c; }),
      setAttribute: fn('setAttribute', function (k, v) { el.attributes[k] = v; }),
      getAttribute: fn('getAttribute', function (k) { return k in el.attributes ? el.attributes[k] : null; }),
      removeAttribute: fn('removeAttribute', function (k) { delete el.attributes[k]; }),
      hasAttribute: fn('hasAttribute', function (k) { return k in el.attributes; }),
      addEventListener: fn('addEventListener'), removeEventListener: fn('removeEventListener'),
      dispatchEvent: fn('dispatchEvent', function () { return true; }),
      querySelector: fn('querySelector', function () { return null; }),
      querySelectorAll: fn('querySelectorAll', function () { return []; }),
      getElementsByTagName: fn('getElementsByTagName', function () { return []; }),
      cloneNode: fn('cloneNode', function () { return mkEl(tag); }),
      contains: fn('contains', function () { return false; }),
      focus: fn('focus'), blur: fn('blur'), click: fn('click'),
      play: fn('play', function () { return { catch: fn('catch') }; }), pause: fn('pause'),
      getBBox: fn('getBBox', function () { return { x: 0, y: 0, width: 10, height: 10 }; }),
      getTotalLength: fn('getTotalLength', function () { return 10; })
    };
    return el;
  }
  g.__mkEl = mkEl;

  // ---- document ----
  var doc = {
    nodeType: 9, readyState: 'complete', visibilityState: 'visible', hidden: false, hasFocus: fn('hasFocus', function () { return true; }),
    cookie: '', characterSet: 'UTF-8', charset: 'UTF-8', compatMode: 'CSS1Compat', contentType: 'text/html',
    designMode: 'off', referrer: 'https://www.xiaohongshu.com/', title: '小红书 - 你的生活兴趣社区',
    domain: 'www.xiaohongshu.com', URL: 'https://www.xiaohongshu.com/explore', documentURI: 'https://www.xiaohongshu.com/explore',
    dir: 'ltr', lastModified: '11/23/2026 10:00:00', currentScript: null, hidden_dup: false,
    pointerLockElement: null, fullscreenElement: null, activeElement: null, defaultView: g,
    createElement: fn('createElement', function (t) { return mkEl(t); }),
    createElementNS: fn('createElementNS', function (ns, t) { return mkEl(t); }),
    createTextNode: fn('createTextNode', function (t) { return { nodeType: 3, textContent: String(t), nodeValue: String(t) }; }),
    createDocumentFragment: fn('createDocumentFragment', function () { return mkEl('fragment'); }),
    getElementById: fn('getElementById', function () { return null; }),
    getElementsByTagName: fn('getElementsByTagName', function () { return []; }),
    getElementsByClassName: fn('getElementsByClassName', function () { return []; }),
    getElementsByName: fn('getElementsByName', function () { return []; }),
    querySelector: fn('querySelector', function () { return null; }),
    querySelectorAll: fn('querySelectorAll', function () { return []; }),
    elementFromPoint: fn('elementFromPoint', function () { return null; }),
    elementsFromPoint: fn('elementsFromPoint', function () { return []; }),
    addEventListener: fn('addEventListener'), removeEventListener: fn('removeEventListener'),
    dispatchEvent: fn('dispatchEvent', function () { return true; }),
    appendChild: fn('appendChild', function (c) { return c; }), removeChild: fn('removeChild', function (c) { return c; }),
    write: fn('write'), writeln: fn('writeln'), open: fn('open'), close: fn('close'),
    execCommand: fn('execCommand', function () { return false; }),
    createEvent: fn('createEvent', function () { return { initEvent: fn('initEvent'), initCustomEvent: fn('initCustomEvent') }; }),
    getSelection: fn('getSelection', function () { return { toString: fn('toString', function () { return ''; }), rangeCount: 0 }; })
  };
  doc.head = mkEl('head'); doc.body = mkEl('body'); doc.documentElement = mkEl('html');
  doc.scripts = []; doc.forms = []; doc.images = []; doc.links = []; doc.all = [];
  doc.getElementById = fn('getElementById', function (id) { return null; });
  g.document = doc;

  // ---- performance ----
  var t0 = Date.now();
  g.performance = {
    now: fn('now', function () { return Date.now() - t0; }),
    timeOrigin: t0,
    timing: { navigationStart: t0, domainLookupStart: t0 + 2, domainLookupEnd: t0 + 8, connectStart: t0 + 8, connectEnd: t0 + 30, requestStart: t0 + 31, responseStart: t0 + 90, responseEnd: t0 + 140, domLoading: t0 + 141, domInteractive: t0 + 500, domContentLoadedEventStart: t0 + 501, domContentLoadedEventEnd: t0 + 502, domComplete: t0 + 900, loadEventStart: t0 + 900, loadEventEnd: t0 + 901 },
    navigation: { type: 0, redirectCount: 0 },
    getEntries: fn('getEntries', function () { return []; }),
    getEntriesByType: fn('getEntriesByType', function () { return []; }),
    getEntriesByName: fn('getEntriesByName', function () { return []; }),
    mark: fn('mark'), measure: fn('measure'), clearMarks: fn('clearMarks'), clearMeasures: fn('clearMeasures'),
    memory: { usedJSHeapSize: 12582912, totalJSHeapSize: 20971520, jsHeapSizeLimit: 2172649472 }
  };

  // ---- 事件/定时器/网络 ----
  g.addEventListener = fn('addEventListener'); g.removeEventListener = fn('removeEventListener');
  g.dispatchEvent = fn('dispatchEvent', function () { return true; });
  g.requestAnimationFrame = fn('requestAnimationFrame', function (cb) { return setTimeout(function () { cb(Date.now() - t0); }, 16); });
  g.cancelAnimationFrame = fn('cancelAnimationFrame', function (id) { clearTimeout(id); });
  g.requestIdleCallback = fn('requestIdleCallback', function (cb) { return setTimeout(function () { cb({ didTimeout: false, timeRemaining: function () { return 5; } }); }, 1); });
  g.matchMedia = fn('matchMedia', function (q) { return { matches: false, media: String(q), addListener: fn('addListener'), removeListener: fn('removeListener'), addEventListener: fn('addEventListener'), removeEventListener: fn('removeEventListener') }; });
  g.getComputedStyle = fn('getComputedStyle', function (el) { return el && el.style ? el.style : mkStyle(); });
  g.scrollTo = fn('scrollTo'); g.scrollBy = fn('scrollBy');
  g.innerWidth = 1920; g.innerHeight = 969; g.outerWidth = 1920; g.outerHeight = 1040;
  g.screenX = 0; g.screenY = 0; g.devicePixelRatio = 1; g.pageXOffset = 0; g.pageYOffset = 0; g.scrollX = 0; g.scrollY = 0;
  g.chrome = { runtime: {}, app: {}, csi: fn('csi'), loadTimes: fn('loadTimes') };

  function XHR() {
    return { open: fn('open'), send: fn('send'), setRequestHeader: fn('setRequestHeader'), getResponseHeader: fn('getResponseHeader', function () { return null; }), getAllResponseHeaders: fn('getAllResponseHeaders', function () { return ''; }), abort: fn('abort'), addEventListener: fn('addEventListener'), removeEventListener: fn('removeEventListener'), upload: { addEventListener: fn('addEventListener') }, readyState: 0, status: 0, responseText: '', response: null, withCredentials: false, timeout: 0 };
  }
  g.XMLHttpRequest = fn('XMLHttpRequest', XHR);
  g.XMLHttpRequest.prototype.open = fn('open'); g.XMLHttpRequest.prototype.send = fn('send');
  g.XMLHttpRequest.prototype.setRequestHeader = fn('setRequestHeader');
  g.fetch = fn('fetch', function () { return Promise.resolve({ ok: true, status: 200, json: fn('json', function () { return Promise.resolve({}); }), text: fn('text', function () { return Promise.resolve(''); }) }); });
  g.Headers = fn('Headers', function () { return { append: fn('append'), get: fn('get', function () { return null; }) }; });
  g.Image = fn('Image', function () { return mkEl('img'); });
  g.Audio = fn('Audio', function () { return mkEl('audio'); });
  g.MutationObserver = fn('MutationObserver', function () { return { observe: fn('observe'), disconnect: fn('disconnect'), takeRecords: fn('takeRecords', function () { return []; }) }; });
  g.ResizeObserver = fn('ResizeObserver', function () { return { observe: fn('observe'), disconnect: fn('disconnect') }; });
  g.IntersectionObserver = fn('IntersectionObserver', function () { return { observe: fn('observe'), disconnect: fn('disconnect'), takeRecords: fn('takeRecords', function () { return []; }) }; });
  g.Worker = fn('Worker', function () { return { postMessage: fn('postMessage'), terminate: fn('terminate'), addEventListener: fn('addEventListener') }; });
  g.Notification = fn('Notification', function () { return {}; });
  g.Notification.permission = 'default';
  g.Notification.requestPermission = fn('requestPermission', function () { return Promise.resolve('default'); });
  g.RTCPeerConnection = fn('RTCPeerConnection', function () { return { createDataChannel: fn('createDataChannel'), createOffer: fn('createOffer', function () { return Promise.resolve({}); }), setLocalDescription: fn('setLocalDescription', function () { return Promise.resolve(); }), close: fn('close'), addEventListener: fn('addEventListener') }; });
  g.OfflineAudioContext = fn('OfflineAudioContext', function () { return { startRendering: fn('startRendering', function () { return Promise.resolve({ getChannelData: fn('getChannelData', function () { return new Float32Array(1024); }) }); }), createOscillator: fn('createOscillator', function () { return { connect: fn('connect'), start: fn('start'), frequency: { value: 0, setValueAtTime: fn('setValueAtTime') }, type: 'sine' }; }), createDynamicsCompressor: fn('createDynamicsCompressor', function () { return { connect: fn('connect'), threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 } }; }), destination: {}, sampleRate: 44100, currentTime: 0 }; });
  g.AudioContext = g.OfflineAudioContext;
  g.indexedDB = { open: fn('open', function () { return { onerror: null, onsuccess: null, onupgradeneeded: null }; }), deleteDatabase: fn('deleteDatabase') };
  g.crypto = g.crypto || {};
  if (!g.crypto.getRandomValues) g.crypto.getRandomValues = function (arr) { for (var i = 0; i < arr.length; i++) arr[i] = (Math.random() * 256) | 0; return arr; };
  g.caches = { open: fn('open', function () { return Promise.resolve({ match: fn('match', function () { return Promise.resolve(undefined); }), put: fn('put', function () { return Promise.resolve(); }) }); }), keys: fn('keys', function () { return Promise.resolve([]); }) };
  g.__bc = undefined;
})();
`;

/* L3+：从插桩日志反推出的宿主补丁，按轮次编号。--patch=N 只应用前 N 个 */
const PATCHES = [
  {
    id: 'PATCH-1',
    desc: 'DOM 元素面补齐：remove/insertAdjacentHTML/matches/closest/classList/attributes/parentNode/ownerDocument/getRootNode 等（证据：pc=153 调 el.remove() 时 undefined）',
    code: String.raw`
(function () {
  var g = globalThis;
  function fn(name, impl) { var f = impl || function () {}; try { Object.defineProperty(f, 'name', { value: name }); } catch (e) {} return f; }
  function mkStyle() { return new Proxy({ cssText: '', length: 0, getPropertyValue: fn('getPropertyValue', function () { return ''; }), setProperty: fn('setProperty'), removeProperty: fn('removeProperty', function () { return ''; }) }, { get: function (t, p) { return p in t ? t[p] : ''; }, set: function (t, p, v) { t[p] = v; return true; } }); }
  function mkList() { var a = []; a.item = fn('item', function (i) { return a[i] || null; }); a.namedItem = fn('namedItem', function () { return null; }); return a; }
  function mkClassList(el) {
    var set = {};
    return {
      add: fn('add', function () { for (var i = 0; i < arguments.length; i++) set[arguments[i]] = 1; }),
      remove: fn('remove', function () { for (var i = 0; i < arguments.length; i++) delete set[arguments[i]]; }),
      contains: fn('contains', function (k) { return !!set[k]; }),
      toggle: fn('toggle', function (k) { if (set[k]) { delete set[k]; return false; } set[k] = 1; return true; }),
      item: fn('item', function (i) { return Object.keys(set)[i] || null; }),
      get length() { return Object.keys(set).length; },
      toString: fn('toString', function () { return Object.keys(set).join(' '); })
    };
  }
  function mkEl(tag, ownerDoc) {
    var el = {};
    var attrs = {};
    var style = mkStyle();
    Object.assign(el, {
      tagName: String(tag || 'div').toUpperCase(), nodeName: String(tag || 'div').toUpperCase(), nodeType: 1,
      nodeValue: null, localName: String(tag || 'div').toLowerCase(), namespaceURI: 'http://www.w3.org/1999/xhtml',
      prefix: null, baseURI: 'https://www.xiaohongshu.com/explore', isConnected: true, isContentEditable: false,
      style: style, dataset: {}, classList: mkClassList(),
      children: mkList(), childNodes: mkList(), attributes: attrs,
      offsetWidth: 300, offsetHeight: 150, offsetLeft: 0, offsetTop: 0, offsetParent: null,
      clientWidth: 300, clientHeight: 150, clientLeft: 0, clientTop: 0,
      scrollWidth: 300, scrollHeight: 150, scrollLeft: 0, scrollTop: 0,
      innerHTML: '', outerHTML: '<div></div>', innerText: '', textContent: '', className: '', id: '', title: '',
      hidden: false, lang: '', dir: '', tabIndex: -1, draggable: false, spellcheck: true, contentEditable: 'inherit',
      parentNode: null, parentElement: null, firstChild: null, lastChild: null, nextSibling: null, previousSibling: null,
      firstElementChild: null, lastElementChild: null, nextElementSibling: null, previousElementSibling: null,
      childElementCount: 0, ownerDocument: ownerDoc || g.document || null, shadowRoot: null
    });
    el.getContext = fn('getContext', function (t) {
      if (/webgl/i.test(String(t))) return null;
      return {
        canvas: el, fillText: fn('fillText'), strokeText: fn('strokeText'), fillRect: fn('fillRect'), strokeRect: fn('strokeRect'), clearRect: fn('clearRect'),
        beginPath: fn('beginPath'), closePath: fn('closePath'), moveTo: fn('moveTo'), lineTo: fn('lineTo'), arc: fn('arc'), rect: fn('rect'), fill: fn('fill'), stroke: fn('stroke'), clip: fn('clip'), save: fn('save'), restore: fn('restore'), translate: fn('translate'), rotate: fn('rotate'), scale: fn('scale'),
        setTransform: fn('setTransform'), drawImage: fn('drawImage'), putImageData: fn('putImageData'),
        measureText: fn('measureText', function (s) { return { width: String(s).length * 7, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }; }),
        getImageData: fn('getImageData', function (x, y, w, h) { return { data: new Uint8ClampedArray(Math.max(4, ((w | 0) * (h | 0) || 1) * 4)), width: w | 0, height: h | 0 }; }),
        createImageData: fn('createImageData', function (w, h) { return { data: new Uint8ClampedArray(Math.max(4, ((w | 0) * (h | 0) || 1) * 4)), width: w | 0, height: h | 0 }; }),
        createLinearGradient: fn('createLinearGradient', function () { return { addColorStop: fn('addColorStop') }; }),
        createRadialGradient: fn('createRadialGradient', function () { return { addColorStop: fn('addColorStop') }; }),
        createPattern: fn('createPattern', function () { return {}; }),
        getLineDash: fn('getLineDash', function () { return []; }), setLineDash: fn('setLineDash')
      };
    });
    Object.assign(el, {
      toDataURL: fn('toDataURL', function () { return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='; }),
      toBlob: fn('toBlob', function (cb) { if (cb) cb(null); }),
      getBoundingClientRect: fn('getBoundingClientRect', function () { return { x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 150, width: 300, height: 150, toJSON: fn('toJSON', function () { return {}; }) }; }),
      getClientRects: fn('getClientRects', function () { return mkList(); }),
      appendChild: fn('appendChild', function (c) { el.childNodes.push(c); if (c) { c.parentNode = el; c.parentElement = el; } return c; }),
      removeChild: fn('removeChild', function (c) { return c; }),
      insertBefore: fn('insertBefore', function (c) { if (c) { c.parentNode = el; c.parentElement = el; } return c; }),
      replaceChild: fn('replaceChild', function (c) { return c; }),
      remove: fn('remove', function () { if (el.parentNode && el.parentNode.removeChild) { try { el.parentNode.removeChild(el); } catch (e) {} } el.parentNode = null; }),
      append: fn('append'), prepend: fn('prepend'), before: fn('before'), after: fn('after'), replaceWith: fn('replaceWith'),
      insertAdjacentHTML: fn('insertAdjacentHTML'), insertAdjacentElement: fn('insertAdjacentElement', function (p, c) { return c; }),
      setAttribute: fn('setAttribute', function (k, v) { attrs[k] = String(v); }),
      getAttribute: fn('getAttribute', function (k) { return k in attrs ? attrs[k] : null; }),
      removeAttribute: fn('removeAttribute', function (k) { delete attrs[k]; }),
      hasAttribute: fn('hasAttribute', function (k) { return k in attrs; }),
      getAttributeNames: fn('getAttributeNames', function () { return Object.keys(attrs); }),
      toggleAttribute: fn('toggleAttribute', function (k) { if (k in attrs) { delete attrs[k]; return false; } attrs[k] = ''; return true; }),
      addEventListener: fn('addEventListener'), removeEventListener: fn('removeEventListener'),
      dispatchEvent: fn('dispatchEvent', function () { return true; }),
      querySelector: fn('querySelector', function () { return null; }),
      querySelectorAll: fn('querySelectorAll', function () { return mkList(); }),
      getElementsByTagName: fn('getElementsByTagName', function () { return mkList(); }),
      getElementsByClassName: fn('getElementsByClassName', function () { return mkList(); }),
      cloneNode: fn('cloneNode', function () { return mkEl(tag, el.ownerDocument); }),
      contains: fn('contains', function () { return false; }),
      matches: fn('matches', function () { return false; }),
      webkitMatchesSelector: fn('webkitMatchesSelector', function () { return false; }),
      closest: fn('closest', function () { return null; }),
      getRootNode: fn('getRootNode', function () { return el.ownerDocument || g.document || el; }),
      attachShadow: fn('attachShadow', function () { return mkEl('shadow-root', el.ownerDocument); }),
      focus: fn('focus'), blur: fn('blur'), click: fn('click'),
      scrollIntoView: fn('scrollIntoView'), scrollIntoViewIfNeeded: fn('scrollIntoViewIfNeeded'), scrollTo: fn('scrollTo'), scrollBy: fn('scrollBy'),
      animate: fn('animate', function () { return { finished: Promise.resolve(), cancel: fn('cancel'), play: fn('play'), pause: fn('pause'), onfinish: null, currentTime: 0 }; }),
      play: fn('play', function () { return { catch: fn('catch', function () { return this; }), then: fn('then', function (f) { if (f) f(); return Promise.resolve(); }) }; }),
      pause: fn('pause'), load: fn('load'), canPlayType: fn('canPlayType', function () { return ''; }),
      getBBox: fn('getBBox', function () { return { x: 0, y: 0, width: 10, height: 10 }; }),
      getTotalLength: fn('getTotalLength', function () { return 10; }),
      getPointAtLength: fn('getPointAtLength', function () { return { x: 0, y: 0 }; }),
      getComputedTextLength: fn('getComputedTextLength', function () { return 10; }),
      checkValidity: fn('checkValidity', function () { return true; }), reportValidity: fn('reportValidity', function () { return true; }),
      setSelectionRange: fn('setSelectionRange'), select: fn('select'),
      removeAttributeNS: fn('removeAttributeNS'), setAttributeNS: fn('setAttributeNS'), getAttributeNS: fn('getAttributeNS', function () { return null; }),
      hasPointerCapture: fn('hasPointerCapture', function () { return false; }),
      setPointerCapture: fn('setPointerCapture'), releasePointerCapture: fn('releasePointerCapture'),
      requestPointerLock: fn('requestPointerLock'), exitPointerLock: fn('exitPointerLock'),
      toJSON: fn('toJSON', function () { return {}; })
    });
    return el;
  }
  g.__mkEl2 = mkEl;
  var doc = g.document;
  doc.createElement = fn('createElement', function (t) { return mkEl(t, doc); });
  doc.createElementNS = fn('createElementNS', function (ns, t) { return mkEl(t, doc); });
  doc.body = mkEl('body', doc);
  doc.head = mkEl('head', doc);
  doc.documentElement = mkEl('html', doc);
  doc.body.ownerDocument = doc;
})();
`
  },
  {
    id: 'PATCH-2',
    desc: '补 VM 唯一缺失的宿主钩子 window.fbejkbakrbadskfe(=window[d]) + window.seccallback（证据：pc=62 call 指令 funcType=undefined；seccallback 由 vendor-dynamic 在 /api/sec/v1/scripting 期间临时挂载）',
    code: String.raw`
(function () {
  var g = globalThis;
  var kind = g.__HOOK_KIND || 'undefined';
  var ret;
  if (kind === 'string') ret = 'mns-test';
  else if (kind === 'number') ret = 1;
  else if (kind === 'true') ret = true;
  else if (kind === 'obj') ret = {};
  else if (kind === 'fn') ret = function () { return 'mns-test'; };
  else ret = undefined;
  var f = function () { return ret; };
  if (typeof g.fbejkbakrbadskfe !== 'function') g.fbejkbakrbadskfe = f;
  if (typeof g.seccallback !== 'function') g.seccallback = function () { return undefined; };
  g.__PATCH2 = true;
})();
`
  },
  {
    id: 'PATCH-3',
    desc: 'DOM 构造器身份/原型链：window.Window/Location/Navigator/Document/Element/... 全部定义为 function，并把 globalThis/navigator/document/location/screen 的原型分别接到对应 prototype（证据：读值日志里 Window/Location/Navigator 全为 undefined，且随后只读 window.mnsv2 不写）',
    code: String.raw`
(function () {
  var g = globalThis;
  function mkCtor(name) {
    var C = function () { throw new TypeError('Illegal constructor'); };
    Object.defineProperty(C, 'name', { value: name });
    C.prototype = Object.create(Object.prototype);
    Object.defineProperty(C.prototype, 'constructor', { value: C, writable: true, configurable: true });
    try { Object.defineProperty(C.prototype, Symbol.toStringTag, { value: name, configurable: true }); } catch (e) {}
    return C;
  }
  var EventTarget = mkCtor('EventTarget');
  var Node = mkCtor('Node');
  Object.setPrototypeOf(Node.prototype, EventTarget.prototype);
  var Document = mkCtor('Document');
  Object.setPrototypeOf(Document.prototype, Node.prototype);
  var HTMLDocument = mkCtor('HTMLDocument');
  Object.setPrototypeOf(HTMLDocument.prototype, Document.prototype);
  var Element = mkCtor('Element');
  Object.setPrototypeOf(Element.prototype, Node.prototype);
  var HTMLElement = mkCtor('HTMLElement');
  Object.setPrototypeOf(HTMLElement.prototype, Element.prototype);
  var HTMLDivElement = mkCtor('HTMLDivElement');
  Object.setPrototypeOf(HTMLDivElement.prototype, HTMLElement.prototype);
  var Window = mkCtor('Window');
  Object.setPrototypeOf(Window.prototype, EventTarget.prototype);
  var Location = mkCtor('Location');
  var Navigator = mkCtor('Navigator');
  var Screen = mkCtor('Screen');
  var History = mkCtor('History');
  var Storage = mkCtor('Storage');
  var DocumentProto = Document.prototype;

  // 把实例挂到各自原型上（只改原型，不往实例加自有属性）
  function reparent(obj, Proto) {
    if (!obj) return;
    try { Object.setPrototypeOf(obj, Proto.prototype); } catch (e) {}
  }
  reparent(g.document, document && Object.prototype.toString.call(g.document) === '[object Document]' ? HTMLDocument : Document);
  reparent(g.navigator, Navigator);
  reparent(g.location, Location);
  reparent(g.screen, Screen);
  reparent(g.history, History);
  reparent(g.localStorage, Storage);
  reparent(g.sessionStorage, Storage);

  // globalThis 的原型接到 Window.prototype：让 window instanceof Window 成立
  try { Object.setPrototypeOf(g, Window.prototype); } catch (e) { g.__setProtoErr = String(e && e.message); }

  // 暴露构造器
  var ctors = { EventTarget: EventTarget, Node: Node, Document: Document, HTMLDocument: HTMLDocument, Element: Element, HTMLElement: HTMLElement, HTMLDivElement: HTMLDivElement, Window: Window, Location: Location, Navigator: Navigator, Screen: Screen, History: History, Storage: Storage };
  for (var k in ctors) if (!(k in g) || typeof g[k] !== 'function') g[k] = ctors[k];

  // 把已有的元素桩也挂到 HTMLElement.prototype 下
  var el0 = g.document.createElement('div');
  if (el0 && !(el0 instanceof HTMLElement)) {
    try { Object.setPrototypeOf(el0, HTMLElement.prototype); } catch (e) {}
    var proto = HTMLElement.prototype;
    for (var kk in el0) if (Object.prototype.hasOwnProperty.call(el0, kk)) { try { proto[kk] = el0[kk]; delete el0[kk]; } catch (e) {} }
  }
  g.__PATCH3 = true;
})();
`
  }
];
let PATCH_MAX = PATCHES.length;
if (flags.patch != null) PATCH_MAX = flags.patch;

/* ---------------- 执行 ---------------- */
const out = { ok: false };
let sandbox;
try {
  sandbox = buildContext();
  const payloadFile = flags.raw ? path.join(OUT, 'mnsv2.raw.js') : path.join(OUT, 'mnsv2.instrumented.js');
  if (flags.raw && !fs.existsSync(payloadFile)) {
    const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples/sdk/scripting_mnsv2.json'), 'utf8'));
    fs.writeFileSync(payloadFile, j.data.data, 'utf8');
  }
  const src = fs.readFileSync(payloadFile, 'utf8');
  let loadErr = null;
  try {
    new vm.Script(src, { filename: 'mnsv2.js' }).runInContext(sandbox, { timeout: 20000 });
  } catch (e) {
    loadErr = e;
  }
  const mns0 = sandbox.window && sandbox.window.mnsv2;
  out.typeofMnsv2 = typeof mns0;
  let mns = mns0;
  // 可选：在同一个 JSON 沙箱里再加载另一代实体（signer/mns_code.js，只读），
  // 用来验证"纯 Node 能出 x3，但代次是 mns0201_"这一对照。
  let entityInstalled = false;
  if (flags.entity) {
    try {
      const ent = fs.readFileSync(path.join(ROOT, 'signer/mns_code.js'), 'utf8');
      new vm.Script(ent, { filename: 'mns_code.js' }).runInContext(sandbox, { timeout: 20000 });
      entityInstalled = typeof sandbox.window.mnsv2 === 'function';
      out.entityInstalled = entityInstalled;
      out.typeofMnsv2AfterEntity = typeof sandbox.window.mnsv2;
      if (entityInstalled) mns = sandbox.window.mnsv2;
    } catch (e) {
      out.entityError = String(e && e.message);
    }
  }
  if (typeof mns === 'function') {
    try {
      const v1 = mns(sign, x5, pm);
      const v2 = mns(sign, x5, pm);
      out.x3 = v1;
      out.x3_len = typeof v1 === 'string' ? v1.length : null;
      out.x3_prefix = typeof v1 === 'string' ? v1.slice(0, 9) : null;
      out.x3_2 = v2;
      out.x3_2_len = typeof v2 === 'string' ? v2.length : null;
      out.x3_2_prefix = typeof v2 === 'string' ? v2.slice(0, 9) : null;
      out.sameShape = typeof v1 === 'string' && typeof v2 === 'string' && v1.length === v2.length;
      out.ok = typeof v1 === 'string' && v1.length > 0;
    } catch (e) {
      out.error = String(e && e.message);
      out.stage = 'invoke-mnsv2';
    }
  } else {
    out.error = loadErr ? String(loadErr.message) : 'window.mnsv2 is not a function';
    out.stage = loadErr ? 'payload-load' : 'post-load';
  }
  if (throws.length) {
    out.throws = throws.map(t => `${t.message} @pc=${t.pc} instr=${JSON.stringify(t.instr)}`);
    out.pc = throws[throws.length - 1].pc;
    out.instr = throws[throws.length - 1].instr;
  }
  if (fatal) {
    out.lastMissing = fatal.d_key;
    out.lastMissingDetail = {
      pc: fatal.pc, mode: fatal.mode, funcType: fatal.funcType,
      d_const: fatal.d_const, d_this: fatal.d_this, d_thisIsWindow: fatal.d_thisIsWindow,
      d_key: fatal.d_key, d_keyType: fatal.d_keyType, d_isRef: fatal.d_isRef,
      argc: fatal.argc, argTypes: fatal.argTypes, ring: fatal.ring, scopeKeys: fatal.scopeKeys
    };
    out.failCount = fatalAll;
  }
} catch (e) {
  out.error = 'harness: ' + String(e && e.message);
}

/* ---------------- 写日志 ---------------- */
const winGets = events.filter(e => e.kind === 'win_get');
const missing = winGets.filter(e => e.obj.type === 'undefined' || e.obj.type === 'function' && false);
const invokes = events.filter(e => e.kind === 'invoke');
const fails = events.filter(e => e.kind === 'invoke_fail');
const resolves = events.filter(e => e.kind === 'name_resolve' && !e.obj.hit);
const lines = [];
lines.push(`# run layer=${LAYER} raw=${!!flags.raw} ds=${!!(LAYER >= 2 || flags.preloadDs)} at ${new Date().toISOString()}`);
lines.push(`# result: ${JSON.stringify({ ok: out.ok, typeofMnsv2: out.typeofMnsv2, error: out.error, lastMissing: out.lastMissing, prefix: out.x3_prefix, len: out.x3_len })}`);
lines.push(`# throws (VM 内被 try 捕获或最终抛出，按发生顺序):`);
for (const t of throws) lines.push(`  THROW ${JSON.stringify(t)}`);
if (fatal) lines.push(`# FIRST FATAL CALL: ${JSON.stringify(fatal, null, 2)}`);
if (out.lastMissingDetail) lines.push(`# lastMissingDetail: ${JSON.stringify(out.lastMissingDetail)}`);
lines.push('');
lines.push(`== self.X / window.X 读值（Proxy 全量去重，${winGets.length} 条）==`);
for (const e of winGets) lines.push(`GET ${JSON.stringify(e.obj)}`);
lines.push('');
lines.push(`== 作用域链未命中的名字：${resolves.length} 条 ==`);
for (const e of resolves.slice(0, 300)) lines.push(`MISS ${JSON.stringify(e.obj)}`);
lines.push('');
lines.push(`== call/new 指令：${invokes.length} 条 ==`);
for (const e of invokes) lines.push(`INV ${JSON.stringify(e.obj)}`);
lines.push('');
lines.push(`== 失败调用：${fails.length} 条 ==`);
for (const e of fails) lines.push(`FAIL ${JSON.stringify(e.obj)}`);
fs.writeFileSync(LOG, lines.join('\n'), 'utf8');

out.log = LOG;
out.final = (events.find(e => e.kind === 'final') || {}).obj || null;
out.windowReads = winGets.length;
out.missingOnWindow = [...new Set(winGets.filter(e => e.obj.type === 'undefined').map(e => e.name))];
out.functionOnWindow = [...new Set(winGets.filter(e => e.obj.type === 'function').map(e => e.name))];
out.invokeCount = invokes.length;
console.log(JSON.stringify(out));

// jsdom 环境构造与补丁。按 skill 的 jsdom-env-patches 模板裁剪，按需分段启用（features）。
// 基线浏览器来自抓包: Firefox 152.0 / Windows NT 10.0（Camoufox），所以原生性格式按 Firefox 走。
import { JSDOM } from 'jsdom';
import { webcrypto } from 'node:crypto';

export const FIREFOX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0';

// 补丁阶梯（run.mjs 逐级累加，观察报错如何变化）
export const FEATURES = [
  'native',      // markNative + Function.prototype.toString 伪装 + 原型链扫描
  'navigator',   // UA / platform / oscpu / hardwareConcurrency …
  'geometry',    // screen + window 尺寸
  'document',    // readyState / visibilityState / hasFocus
  'perf',        // performance.timing / navigation
  'apis',        // fetch / Worker / RTCPeerConnection / matchMedia … 存根
  'canvas',      // canvas 2d 指纹存根
  'crypto',      // WebCrypto
  'storage',     // localStorage/sessionStorage 语义核对
  'errorStack',  // Firefox 风格 Error.stack
  'shims',       // 宽容 bind：给"不存在的函数"做 uncurried .call 时返回 no-op（补环境 shim）
];

const tick = (stats, name, extra) => {
  stats.counters[name] = (stats.counters[name] || 0) + 1;
  if (stats.traces.length < 400) {
    stats.traces.push({ api: name, at: Date.now(), ...(extra ? { extra } : {}) });
  }
};

export function createEnv({ url = 'https://www.xiaohongshu.com/', referrer = 'https://www.xiaohongshu.com/',
  features = [], ua = FIREFOX_UA } = {}) {
  const on = (f) => features.includes(f);
  const stats = { counters: {}, traces: [], notes: [] };

  const dom = new JSDOM(
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>小红书 - 你的生活指南</title>' +
      '<meta name="referrer" content="strict-origin-when-cross-origin"></head>' +
      '<body><div id="app"></div></body></html>',
    { url, referrer, contentType: 'text/html', pretendToBeVisual: true, runScripts: 'outside-only' },
  );
  const win = dom.window;
  const doc = win.document;
  const nav = win.navigator;
  const ctx = dom.getInternalVMContext();

  // ── ① markNative：Firefox 原生源码格式 ────────────────────────────────
  const nativeFnSet = new WeakSet();
  const origFnToString = win.Function.prototype.toString;
  const formatNative = (name) => `function ${name || ''}() {\n    [native code]\n}`;
  const jsdomPatterns = [
    /\bconst\s+esValue\s*=/,
    /this\._globalObject/,
    /^\s*\w+\s*\([^)]*\)\s*\{\s*const\s+\w+\s*=\s*this\s*!==/,
    /throw new TypeError\("Illegal constructor"\)/,
    /\bimplSymbol\b/,
    /\[native code\]/,
  ];

  function markNative(fn) {
    if (typeof fn !== 'function') return fn;
    try {
      nativeFnSet.add(fn);
      Object.defineProperty(fn, 'toString', {
        value: function toString() { return formatNative(this.name || ''); },
        writable: true, configurable: true,
      });
    } catch {}
    return fn;
  }

  function scanPrototypeChain(obj, maxDepth = 4) {
    let proto = obj;
    for (let d = 0; d < maxDepth && proto; d++) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        let desc;
        try { desc = Object.getOwnPropertyDescriptor(proto, name); } catch { continue; }
        if (!desc) continue;
        if (typeof desc.value === 'function') markNative(desc.value);
        if (typeof desc.get === 'function') markNative(desc.get);
        if (typeof desc.set === 'function') markNative(desc.set);
      }
      proto = Object.getPrototypeOf(proto);
      if (proto === Object.prototype || proto === null) break;
    }
  }

  const patchNative = () => {
    win.Function.prototype.toString = function toString() {
      if (nativeFnSet.has(this)) return formatNative(this.name || '');
      let src;
      try { src = origFnToString.call(this); } catch { return formatNative(this.name || ''); }
      for (const pat of jsdomPatterns) if (pat.test(src)) return formatNative(this.name || '');
      return src;
    };
    markNative(win.Function.prototype.toString);
    const targets = [
      win.Document?.prototype, win.HTMLDocument?.prototype, win.Element?.prototype,
      win.HTMLElement?.prototype, win.Node?.prototype, win.EventTarget?.prototype,
      win.XMLHttpRequest?.prototype, win.HTMLCanvasElement?.prototype, win.CanvasRenderingContext2D?.prototype,
      win.Window?.prototype, win.Location?.prototype, win.Navigator?.prototype,
      win.Storage?.prototype, win.DOMParser?.prototype, win.URL?.prototype, win.Event?.prototype,
      win.CSSStyleDeclaration?.prototype, win.HTMLIFrameElement?.prototype, win.Screen?.prototype,
    ];
    for (const t of targets) if (t) scanPrototypeChain(t, 3);
    scanPrototypeChain(doc, 4);
    scanPrototypeChain(nav, 4);
  };

  const def = (target, key, getterOrValue, { getter = false, enumerable = true, mark = true } = {}) => {
    try {
      const desc = getter
        ? { get: mark ? markNative(getterOrValue) : getterOrValue, configurable: true, enumerable }
        : { value: getterOrValue, configurable: true, writable: true, enumerable };
      Object.defineProperty(target, key, desc);
      return true;
    } catch (e) {
      stats.notes.push(`def failed ${key}: ${e.message}`);
      return false;
    }
  };

  // ── ② navigator ───────────────────────────────────────────────────────
  const navProto = Object.getPrototypeOf(nav);
  const patchNavigator = () => {
    const fixed = {
      userAgent: ua,
      appVersion: '5.0 (Windows)',
      appName: 'Netscape',
      appCodeName: 'Mozilla',
      platform: 'Win32',
      oscpu: 'Windows NT 10.0; Win64; x64',
      vendor: '',
      vendorSub: '',
      productSub: '20100101',
      product: 'Gecko',
      buildID: '20181001000000',
      language: 'zh-CN',
      languages: ['zh-CN', 'zh'],
      hardwareConcurrency: 8,
      maxTouchPoints: 0,
      cookieEnabled: true,
      onLine: true,
      doNotTrack: 'unspecified',
      webdriver: false,
      pdfViewerEnabled: true,
    };
    for (const [k, v] of Object.entries(fixed)) {
      const ok = def(navProto, k, () => v, { getter: true });
      if (!ok) def(nav, k, () => v, { getter: true });
    }
  };

  // ── ③ screen / window 几何 ────────────────────────────────────────────
  const patchGeometry = () => {
    const scr = [
      ['width', 1920], ['height', 1080], ['availWidth', 1920], ['availHeight', 1032],
      ['availLeft', 0], ['availTop', 0], ['colorDepth', 24], ['pixelDepth', 24], ['top', 0], ['left', 0],
    ];
    for (const [k, v] of scr) def(win.screen, k, () => v, { getter: true });
    const dims = {
      innerWidth: 1920, innerHeight: 969, outerWidth: 1920, outerHeight: 1032,
      devicePixelRatio: 1, screenX: 0, screenY: 0, screenLeft: 0, screenTop: 0,
      scrollX: 0, scrollY: 0, pageXOffset: 0, pageYOffset: 0,
    };
    for (const [k, v] of Object.entries(dims)) def(win, k, () => v, { getter: true });
  };

  // ── ④ document ───────────────────────────────────────────────────────
  const patchDocument = () => {
    const docProto = Object.getPrototypeOf(doc);
    for (const [k, v] of Object.entries({ readyState: 'complete', visibilityState: 'visible', hidden: false, fullscreenEnabled: true })) {
      const ok = def(docProto, k, () => v, { getter: true });
      if (!ok) def(doc, k, () => v, { getter: true });
    }
    def(docProto, 'hasFocus', markNative(function hasFocus() { return true; }), { enumerable: false });
    // fonts / timeline 存根（按需）
    try {
      if (!doc.fonts) {
        const fonts = {
          ready: Promise.resolve(), status: 'loaded', size: 0,
          check: markNative(function check() { return true; }),
          load: markNative(function load() { return Promise.resolve([]); }),
          forEach: markNative(function forEach() {}),
        };
        fonts[Symbol.toStringTag] = 'FontFaceSet';
        def(docProto, 'fonts', () => fonts, { getter: true });
      }
    } catch {}
  };

  // ── ⑤ performance ────────────────────────────────────────────────────
  const patchPerf = () => {
    if (!win.performance) return;
    const now = Date.now();
    const timing = {
      navigationStart: now - 1200, unloadEventStart: now - 1100, unloadEventEnd: now - 1099,
      redirectStart: 0, redirectEnd: 0, fetchStart: now - 1050, domainLookupStart: now - 1000,
      domainLookupEnd: now - 990, connectStart: now - 980, connectEnd: now - 900,
      secureConnectionStart: now - 950, requestStart: now - 890, responseStart: now - 500,
      responseEnd: now - 400, domLoading: now - 380, domInteractive: now - 200,
      domContentLoadedEventStart: now - 190, domContentLoadedEventEnd: now - 185,
      domComplete: now - 50, loadEventStart: now - 40, loadEventEnd: now - 30,
    };
    for (const [k, v] of Object.entries(timing)) def(win.performance, k, () => v, { getter: true, mark: false });
    const navi = { type: 0, redirectCount: 0 };
    for (const [k, v] of Object.entries(navi)) def(win.performance, k, () => v, { getter: true, mark: false });
  };

  // ── ⑥ 杂项 API 存根（Firefox 有、jsdom 无） ──────────────────────────
  const patchApis = () => {
    if (!win.requestIdleCallback) {
      win.requestIdleCallback = markNative(function requestIdleCallback(cb) {
        return win.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1);
      });
      win.cancelIdleCallback = markNative(function cancelIdleCallback(id) { win.clearTimeout(id); });
    }
    if (!win.matchMedia) {
      win.matchMedia = markNative(function matchMedia(q) {
        return { matches: false, media: q, onchange: null,
          addListener: markNative(function addListener() {}),
          removeListener: markNative(function removeListener() {}),
          addEventListener: markNative(function addEventListener() {}),
          removeEventListener: markNative(function removeEventListener() {}) };
      });
    }
    if (!win.Notification) {
      win.Notification = markNative(function Notification() {});
      win.Notification.permission = 'default';
      win.Notification.requestPermission = markNative(function requestPermission() { return Promise.resolve('default'); });
    }
    if (!win.Worker) {
      win.Worker = markNative(function Worker() {
        return { postMessage: markNative(function postMessage() {}), terminate: markNative(function terminate() {}),
          addEventListener: markNative(function addEventListener() {}) };
      });
    }
    if (!win.RTCPeerConnection) {
      win.RTCPeerConnection = markNative(function RTCPeerConnection() {
        return { createDataChannel: markNative(function createDataChannel() { return {}; }),
          createOffer: markNative(function createOffer() { return Promise.resolve({}); }),
          setLocalDescription: markNative(function setLocalDescription() { return Promise.resolve(); }),
          close: markNative(function close() {}) };
      });
    }
    if (win.isSecureContext === undefined) def(win, 'isSecureContext', () => true, { getter: true });
    if (!win.visualViewport) {
      win.visualViewport = { width: 1920, height: 969, offsetLeft: 0, offsetTop: 0, scale: 1,
        addEventListener: markNative(function addEventListener() {}),
        removeEventListener: markNative(function removeEventListener() {}) };
    }
    if (!nav.connection) {
      const conn = { effectiveType: '4g', downlink: 10, rtt: 50, saveData: false };
      def(Object.getPrototypeOf(nav), 'connection', () => conn, { getter: true });
    }
  };

  // ── ⑦ canvas 指纹存根（确定性） ──────────────────────────────────────
  const patchCanvas = () => {
    const proto = win.HTMLCanvasElement?.prototype;
    if (!proto) return;
    const ctx2d = () => {
      const state = { font: '10px sans-serif', fillStyle: '#000', globalCompositeOperation: 'source-over', textBaseline: 'alphabetic' };
      const api = {
        canvas: null, save: () => {}, restore: () => {}, scale: () => {}, rotate: () => {},
        translate: () => {}, transform: () => {}, setTransform: () => {},
        fillRect: () => {}, clearRect: () => {}, strokeRect: () => {}, beginPath: () => {},
        closePath: () => {}, moveTo: () => {}, lineTo: () => {}, bezierCurveTo: () => {}, quadraticCurveTo: () => {},
        arc: () => {}, arcTo: () => {}, ellipse: () => {}, rect: () => {}, fill: () => {}, stroke: () => {},
        clip: () => {}, fillText: () => {}, strokeText: () => {},
        measureText: markNative(function measureText(t) {
          const w = String(t || '').length * 7.2 + 3;
          return { width: w, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2,
            actualBoundingBoxLeft: 0, actualBoundingBoxRight: w };
        }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createPattern: () => ({}),
        drawImage: () => {}, putImageData: () => {},
        getImageData: markNative(function getImageData(x, y, w, h) {
          const len = Math.max(4, (w | 0) * (h | 0) * 4);
          const data = new win.Uint8ClampedArray(len);
          for (let i = 0; i < len; i++) data[i] = (i * 37 + 11) & 0xff;
          return { width: w | 0, height: h | 0, data };
        }),
        createImageData: markNative(function createImageData(w, h) {
          const len = Math.max(4, (w | 0) * (h | 0) * 4);
          return { width: w | 0, height: h | 0, data: new win.Uint8ClampedArray(len) };
        }),
        getLineDash: () => [],
        setLineDash: () => {},
      };
      for (const k of Object.keys(state)) Object.defineProperty(api, k, { get: () => state[k], set: (v) => { state[k] = v; }, configurable: true });
      const g = api.createLinearGradient();
      api.createLinearGradient = markNative(function createLinearGradient() { return g; });
      api.createRadialGradient = markNative(function createRadialGradient() { return g; });
      return api;
    };
    proto.getContext = markNative(function getContext(type) {
      tick(stats, 'canvas.getContext', { type });
      if (String(type).includes('webgl')) return null;
      return ctx2d();
    });
    proto.toDataURL = markNative(function toDataURL(type) {
      tick(stats, 'canvas.toDataURL', { type });
      return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
    });
    proto.toBlob = markNative(function toBlob(cb) { tick(stats, 'canvas.toBlob'); try { cb(null); } catch {} });
  };

  // ── ⑧ crypto ─────────────────────────────────────────────────────────
  const patchCrypto = () => {
    const make = () => ({
      getRandomValues: markNative(function getRandomValues(arr) {
        tick(stats, 'crypto.getRandomValues', { len: arr && arr.length });
        const bytes = new Uint8Array(arr.length);
        webcrypto.getRandomValues(bytes);
        for (let i = 0; i < arr.length; i++) arr[i] = bytes[i];
        return arr;
      }),
      randomUUID: markNative(function randomUUID() { return webcrypto.randomUUID(); }),
      subtle: webcrypto.subtle,
    });
    const c = make();
    def(win, 'crypto', () => c, { getter: true });
  };

  // ── ⑨ storage ────────────────────────────────────────────────────────
  const patchStorage = () => {
    // jsdom 已实现 localStorage；仅挂探针，核对语义一致
    if (win.localStorage) {
      tick(stats, 'storage.available', { local: win.localStorage.length });
    }
  };

  // ── ⑩ Error.stack（Firefox 风格） ────────────────────────────────────
  const patchErrorStack = () => {
    const TargetError = win.Error;
    if (!TargetError) return;
    const format = (_err, frames) => frames
      .filter((s) => {
        const f = s.getFileName() || s.getEvalOrigin() || '';
        return f && !f.startsWith('node:') && !f.startsWith('[eval]')
          && !/^[A-Za-z]:[\\/]/.test(f) && !f.startsWith('/');
      })
      .map((s) => {
        const fn = s.getFunctionName() || s.getMethodName() || '';
        const f = s.getFileName() || s.getEvalOrigin() || '';
        return `${fn}@${f}:${s.getLineNumber() || 0}:${s.getColumnNumber() || 0}`;
      })
      .join('\n');
    try {
      Object.defineProperty(TargetError, 'prepareStackTrace', {
        value: function prepareStackTrace(e, frames) { return format(e, frames); },
        writable: true, configurable: true, enumerable: false,
      });
      if (Object.prototype.hasOwnProperty.call(TargetError, 'stackTraceLimit')) {
        Object.defineProperty(TargetError, 'stackTraceLimit', {
          value: 30, writable: true, configurable: true, enumerable: false,
        });
      }
    } catch (e) {
      stats.notes.push('errorStack patch failed: ' + e.message);
    }
  };

  // ── 网络隔离：任何真实请求直接拒绝并计数 ──────────────────────────────
  const patchNetwork = () => {
    win.fetch = markNative(function fetch(input) {
      const u = typeof input === 'string' ? input : input?.url;
      tick(stats, 'fetch', { url: String(u).slice(0, 120) });
      return Promise.reject(new TypeError('[sandbox] network blocked'));
    });
    win.navigator.sendBeacon = markNative(function sendBeacon(u) {
      tick(stats, 'sendBeacon', { url: String(u).slice(0, 120) });
      return true;
    });
    const XHR = win.XMLHttpRequest?.prototype;
    if (XHR) {
      const realOpen = XHR.open, realSend = XHR.send;
      XHR.open = markNative(function open(method, url) {
        tick(stats, 'xhr.open', { method, url: String(url).slice(0, 120) });
        return realOpen.apply(this, arguments);
      });
      XHR.send = markNative(function send() {
        tick(stats, 'xhr.send');
        // 只登记，不发起：真实浏览器请求由主代理负责，这里不走网络
        try { this.abort(); } catch {}
        throw new TypeError('[sandbox] network blocked');
      });
    }
  };

  // ── ⑪ 宽容 bind shim ────────────────────────────────────────────────
  // SDK 用 `X.call.bind(X)` 做 uncurried 调用；当 X 是本地缺失的页面全局时，
  // 会生成 `Function.prototype.call.bind(undefined)`，一调用就抛 TypeError 且未被
  // payload 自己的 try/catch 兜住。这里让这类绑定退化成 no-op，避免把环境缺口
  // 放大成致命异常（只在诊断/补环境阶段启用）。
  const patchShims = () => {
    const Fn = win.Function;
    const origBind = Fn.prototype.bind;
    const origCall = Fn.prototype.call;
    const origApply = Fn.prototype.apply;
    const noop = markNative(function () { return undefined; });
    Fn.prototype.bind = markNative(function bind(thisArg) {
      const rest = Array.prototype.slice.call(arguments, 1);
      let target;
      try { target = this; } catch { target = null; }
      const isUncurryCall = target === origCall || target === origApply
        || (typeof target === 'function' && (target.name === 'call' || target.name === 'apply'));
      if (isUncurryCall && typeof thisArg !== 'function' && thisArg !== win && thisArg !== undefined) {
        // 绑到了一个"存在但不是函数"的宿主对象：仍按原语义
        return origBind.apply(target, [thisArg, ...rest]);
      }
      if (isUncurryCall && (thisArg === undefined || thisArg === null)) {
        stats.counters['shim.bindUndefinedFn'] = (stats.counters['shim.bindUndefinedFn'] || 0) + 1;
        if (stats.notes.length < 30) stats.notes.push('shim: ' + String(target?.name) + '.bind(' + String(thisArg) + ') → noop');
        return noop;
      }
      return origBind.apply(target, [thisArg, ...rest]);
    });

    // jsdom 在部分层级关系上比浏览器严格（HierarchyRequestError → "incorrect node tree"）。
    // SDK 用它做 DOM/渲染探测时会被这条规则打断；补环境阶段容忍之。
    const nodeProto = win.Node?.prototype;
    if (nodeProto && typeof nodeProto.appendChild === 'function') {
      const origAppend = nodeProto.appendChild;
      nodeProto.appendChild = markNative(function appendChild(node) {
        try {
          return origAppend.call(this, node);
        } catch (e) {
          stats.counters['shim.appendChildSwallowed'] = (stats.counters['shim.appendChildSwallowed'] || 0) + 1;
          if (stats.notes.length < 40) stats.notes.push('shim appendChild: ' + String(e.message).slice(0, 60));
          return node;
        }
      });
    }
  };

  // ── 执行顺序 ─────────────────────────────────────────────────────────
  if (on('native')) patchNative();
  if (on('navigator')) patchNavigator();
  if (on('geometry')) patchGeometry();
  if (on('document')) patchDocument();
  if (on('perf')) patchPerf();
  if (on('apis')) patchApis();
  if (on('canvas')) patchCanvas();
  if (on('crypto')) patchCrypto();
  if (on('storage')) patchStorage();
  if (on('errorStack')) patchErrorStack();
  if (on('shims')) patchShims();
  patchNetwork();
  if (on('native')) {
    scanPrototypeChain(doc, 4); scanPrototypeChain(nav, 4); scanPrototypeChain(win, 2);
  }

  // getComputedStyle 探针（保留 jsdom 实现，只计数）
  const origGCS = win.getComputedStyle;
  win.getComputedStyle = markNative(function getComputedStyle(el, pseudo) {
    tick(stats, 'getComputedStyle', { tag: el?.tagName });
    try { return origGCS.call(win, el, pseudo); } catch { return {}; }
  });

  return { dom, win, doc, nav, ctx, stats, features };
}

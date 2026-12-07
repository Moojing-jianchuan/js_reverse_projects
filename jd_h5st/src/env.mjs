// env.mjs —— jsdom 补环境：对齐 Firefox 指纹、补齐 canvas/webgl/storage、清理反检测点
import { JSDOM, VirtualConsole } from 'jsdom';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getUndetectable } from './native.mjs';

/**
 * 本地 rac 资源加载器（占位）：
 * SDK 会动态加载 `js-security-v3-rac.js`，那才是真正采集 canvas/WebGL 指纹的地方。
 * 注意：当前安装的 jsdom 版本**不再导出 `ResourceLoader`**（导出为 JSDOM / VirtualConsole /
 * CookieJar / requestInterceptor / toughCookie），因此这里不能 `extends ResourceLoader`，
 * 否则模块加载阶段就会抛 `does not provide an export named 'ResourceLoader'`。
 * 保留鸭子类型的 fetch 实现，仅在显式传入 profile.localRac 时尝试挂载。
 */
class LocalRacLoader {
  constructor(file, match = 'js-security-v3-rac') {
    this.file = file;
    this.match = match;
    this.hits = [];
  }

  fetch(url) {
    if (String(url).includes(this.match)) {
      this.hits.push(String(url));
      return Promise.resolve(readFileSync(this.file));
    }
    return Promise.resolve(Buffer.from(''));
  }
}

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0';

const noop = () => {};

/** 确定性 2d 上下文桩：让 toDataURL / getImageData 稳定可复现 */
function makeCanvasContext2D(probe) {
  const state = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    globalCompositeOperation: 'source-over',
    textBaseline: 'alphabetic',
    textAlign: 'start',
    lineWidth: 1,
  };
  const ctx = new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'getImageData') {
        return (x, y, w, h) => {
          probe('2d.getImageData', [x, y, w, h]);
          return {
            width: w,
            height: h,
            data: new Uint8ClampedArray(Math.max(1, w * h * 4)).fill(0),
          };
        };
      }
      if (k === 'measureText') return (s) => { probe('2d.measureText', [String(s)]); return { width: String(s).length * 6 }; };
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') {
        return () => ({ addColorStop: noop });
      }
      if (k === 'getContextAttributes') return () => ({ alpha: true });
      if (k === 'canvas') return undefined;
      return noop;
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  });
  return ctx;
}

/** WebGL 参数表（Firefox + AMD 的实测值；bundle 会再覆盖） */
const GL_DEFAULT_PARAMS = {
  7936: 'WebKit',            // VENDOR
  7937: 'WebKit WebGL',      // RENDERER
  7938: 'WebGL 1.0',         // VERSION
  35724: 'WebGL GLSL ES 1.0', // SHADING_LANGUAGE_VERSION
  37445: 'AMD',              // UNMASKED_VENDOR_WEBGL
  37446: 'Radeon HD 3200 Graphics, or similar', // UNMASKED_RENDERER_WEBGL
  34930: 16, 35660: 16, 35661: 32, 3379: 4096, 34076: 4096, 34024: 16384,
  3410: 8, 3411: 8, 3412: 8, 3413: 8, 3414: 4, 3415: 8,
  36347: 1024, 36348: 32, 36349: 1024, 3386: 4096, 33901: [1, 1024],
  33902: [1, 1024], 3379_2: 4096,
};
const GL_DEFAULT_EXTS = [
  'ANGLE_instanced_arrays', 'EXT_blend_minmax', 'EXT_clip_control', 'EXT_color_buffer_half_float',
  'EXT_depth_clamp', 'EXT_disjoint_timer_query', 'EXT_float_blend', 'EXT_frag_depth',
  'EXT_polygon_offset_clamp', 'EXT_shader_texture_lod', 'EXT_texture_compression_bptc',
  'EXT_texture_compression_rgtc', 'EXT_texture_filter_anisotropic', 'EXT_sRGB',
  'KHR_parallel_shader_compile', 'OES_element_index_uint', 'OES_fbo_render_sample',
  'OES_standard_derivatives', 'OES_texture_float', 'OES_texture_float_linear',
  'OES_texture_half_float', 'OES_texture_half_float_linear', 'OES_vertex_array_object',
  'WEBGL_blend_func_extended', 'WEBGL_color_buffer_float', 'WEBGL_compressed_texture_s3tc',
  'WEBGL_debug_renderer_info', 'WEBGL_debug_shaders', 'WEBGL_depth_texture',
  'WEBGL_draw_buffers', 'WEBGL_lose_context', 'WEBGL_multi_draw',
];

/** 真实浏览器 hook 实测的 WebGL getParameter 返回表（windows 会话 / NVIDIA GTX 980 / ANGLE）。
 *  rac 会按固定顺序读这些键并哈希成 webglFp，值必须逐项一致。 */
const GL_MEASURED = {
  33902: [1, 1], 33901: [1, 1024],
  3413: 8, 3412: 8, 3414: 24, 3411: 8, 3410: 8,
  34047: 16, 35661: 32, 34076: 16384, 36349: 1024, 34024: 16384,
  34930: 16, 3379: 16384, 36348: 30, 34921: 16, 35660: 16, 36347: 4095,
  3386: [32767, 32767],
  3415: 0,
  7936: 'Mozilla',
  7937: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar',
  7938: 'WebGL 1.0',
  35724: 'WebGL GLSL ES 1.0',
  37445: 'Google Inc. (NVIDIA)',
  37446: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar',
};

/** 确定性 WebGL 上下文桩 */
function makeWebGLContext(probe, params = {}, exts = GL_DEFAULT_EXTS) {
  const all = { ...GL_DEFAULT_PARAMS, ...GL_MEASURED, ...params };
  const extSet = new Set(exts);
  const extObjs = new Map();
  const base = {
    getParameter(p) {
      const v = p in all ? all[p] : 0;
      probe('gl.getParameter', [p, v]);
      return v;
    },
    getExtension(name) {
      const n = String(name);
      if (!extSet.has(n)) { probe('gl.getExtension', [n, null]); return null; }
      if (!extObjs.has(n)) extObjs.set(n, { name: n });
      probe('gl.getExtension', [n, 'ok']);
      return extObjs.get(n);
    },
    getSupportedExtensions: () => Array.from(extSet),
    getShaderPrecisionFormat: (a, b) => {
      probe('gl.getShaderPrecisionFormat', [a, b]);
      return { precision: 23, rangeMin: 127, rangeMax: 127 };
    },
    getContextAttributes: () => ({
      alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true,
      preserveDrawingBuffer: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false,
      desynchronized: false,
    }),
    readPixels: (x, y, w, h, f, t, buf) => {
      probe('gl.readPixels', [x, y, w, h]);
      if (buf && buf.length) buf.fill(0);
    },
    createBuffer: () => ({}), bindBuffer: noop, bufferData: noop,
    createProgram: () => ({}), createShader: () => ({}), shaderSource: noop, compileShader: noop,
    attachShader: noop, linkProgram: noop, useProgram: noop, getProgramParameter: () => true,
    getShaderParameter: () => true, getAttribLocation: () => 0, getUniformLocation: () => ({}),
    enableVertexAttribArray: noop, vertexAttribPointer: noop, drawArrays: noop, drawElements: noop,
    clear: noop, clearColor: noop, viewport: noop, getError: () => 0,
    canvas: null,
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      return noop;
    },
  });
}

/** 在目标对象的原型上定义 getter（Firefox 的 WebIDL 属性都在原型上，实例没有自有属性） */
function defineOnProto(proto, key, value, { enumerable = true } = {}) {
  if (!proto) return false;
  try {
    Object.defineProperty(proto, key, {
      get: function () { return value; },
      configurable: true,
      enumerable,
    });
    return true;
  } catch {
    return false;
  }
}

export function createEnv({ ua = UA, profile = null, cookies = '', racPath = null, helperPath = null } = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', () => {});
  let resourceLoader;
  if (profile?.localRac) {
    resourceLoader = new LocalRacLoader(profile.localRac);
  }
  const dom = new JSDOM(
    '<!doctype html><html><head><meta charset="utf-8"><title>京东(JD.COM)-正品低价、品质保障、配送及时、轻松购物！</title></head><body><div id="app"></div></body></html>',
    {
      url: 'https://www.jd.com/',
      referrer: 'https://www.jd.com/',
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      virtualConsole,
      // 不传自定义 resources：本 jsdom 版本无 ResourceLoader 导出，传未识别对象会被拒绝
      resources: undefined,
    },
  );
  const win = dom.window;
  const diag = { navProto: 0, navOwn: 0, all: 'none', canvas: 0, webgl: 0, rac: 0 };
  if (resourceLoader) Object.defineProperty(diag, 'racHits', { get: () => resourceLoader.hits.slice(), enumerable: true });
  win.__PROBE = [];
  const probe = (tag, payload) => {
    if (win.__PROBE.length > 400) return;
    try { win.__PROBE.push({ tag, payload: JSON.parse(JSON.stringify(payload ?? null)) }); } catch { /* ignore */ }
  };

  // ---- navigator：全部属性定义在 Navigator.prototype 上 ----
  // Firefox 里 navigator 没有自有属性；SDK 会用 navigator.hasOwnProperty('webdriver') 检测
  const nav = win.navigator;
  const navProto = Object.getPrototypeOf(nav);
  diag.navProto = navProto === win.Navigator?.prototype ? 'Navigator.prototype' : String(navProto && navProto.constructor && navProto.constructor.name);
  const navPatch = {
    userAgent: ua,
    appVersion: ua.replace('Mozilla/', ''),
    appName: 'Netscape',
    appCodeName: 'Mozilla',
    product: 'Gecko',
    productSub: '20100101',
    vendor: '',
    vendorSub: '',
    platform: profile?.platform ?? 'Win32',
    oscpu: profile?.oscpu ?? 'Windows NT 10.0; Win64; x64',
    language: 'zh-CN',
    languages: profile?.langs ? String(profile.langs).split(',') : ['zh-CN', 'zh', 'en-US', 'en'],
    hardwareConcurrency: profile?.hc ?? 16,
    deviceMemory: profile?.dm ?? 8,
    maxTouchPoints: 0,
    webdriver: false,
    cookieEnabled: true,
    onLine: true,
    doNotTrack: 'unspecified',
    buildID: '20181001000000',
    pdfViewerEnabled: true,
  };
  for (const [k, v] of Object.entries(navPatch)) defineOnProto(navProto, k, v);
  // plugins / mimeTypes：非空才有真实感
  try {
    const NAMES = [
      ['PDF Viewer', 'internal-pdf-viewer', 'Portable Document Format'],
      ['Chrome PDF Viewer', 'internal-pdf-viewer', 'Portable Document Format'],
      ['Chromium PDF Viewer', 'internal-pdf-viewer', 'Portable Document Format'],
      ['Microsoft Edge PDF Viewer', 'internal-pdf-viewer', 'Portable Document Format'],
      ['WebKit built-in PDF', 'internal-pdf-viewer', 'Portable Document Format'],
      ['Google Chrome PDF Viewer', 'internal-pdf-viewer', 'Portable Document Format'],
    ];
    const want = Number(profile?.plugins ?? 3);
    const plugins = [];
    for (let i = 0; i < want; i++) {
      const [name, filename, description] = NAMES[i % NAMES.length];
      plugins.push({ name, filename, description, length: 1, item: () => null, namedItem: () => null });
    }
    plugins.item = (i) => plugins[i] ?? null;
    plugins.namedItem = (n) => plugins.find((p) => p.name === n) ?? null;
    plugins.refresh = noop;
    defineOnProto(navProto, 'plugins', plugins);
    defineOnProto(navProto, 'mimeTypes', { length: 2, item: () => null, namedItem: () => null });
  } catch { /* ignore */ }
  diag.navOwn = Object.getOwnPropertyNames(nav).length;

  // ---- screen / window 尺寸 ----
  try {
    const screenProto = Object.getPrototypeOf(win.screen);
    defineOnProto(screenProto, 'width', profile?.w ?? 1920);
    defineOnProto(screenProto, 'height', profile?.h ?? 1080);
    defineOnProto(screenProto, 'availWidth', profile?.aw ?? 1920);
    defineOnProto(screenProto, 'availHeight', profile?.ah ?? 1040);
    defineOnProto(screenProto, 'colorDepth', profile?.cd ?? 24);
    defineOnProto(screenProto, 'pixelDepth', profile?.cd ?? 24);
    defineOnProto(screenProto, 'availLeft', profile?.availLeft ?? 0);
    defineOnProto(screenProto, 'availTop', profile?.availTop ?? 0);
  } catch { /* ignore */ }
  try {
    const winProto = Object.getPrototypeOf(win);
    defineOnProto(winProto, 'innerWidth', profile?.iw ?? 1920);
    defineOnProto(winProto, 'innerHeight', profile?.ih ?? 947);
    defineOnProto(winProto, 'outerWidth', profile?.aw ?? 1920);
    defineOnProto(winProto, 'outerHeight', profile?.ah ?? 1040);
    defineOnProto(winProto, 'devicePixelRatio', profile?.dpr ?? 1);
    defineOnProto(winProto, 'scrollMaxX', profile?.golden?.scrollMaxX ?? 0);
    defineOnProto(winProto, 'scrollMaxY', profile?.golden?.scrollMaxY ?? 3560);
    defineOnProto(winProto, 'scrollX', 0);
    defineOnProto(winProto, 'scrollY', 0);
    defineOnProto(winProto, 'pageXOffset', 0);
    defineOnProto(winProto, 'pageYOffset', 0);
    defineOnProto(winProto, 'screenX', profile?.golden?.screenX ?? 0);
    defineOnProto(winProto, 'screenY', profile?.golden?.screenY ?? 0);
  } catch { /* ignore */ }
  try {
    defineOnProto(navProto, 'globalPrivacyControl', false);
  } catch { /* ignore */ }

  // ---- canvas / webgl ----
  try {
    const proto = win.HTMLCanvasElement.prototype;
    proto.getContext = function (type, attrs) {
      const t = String(type);
      diag.canvas++;
      if (t.includes('webgl')) { diag.webgl++; return makeWebGLContext(probe); }
      if (t === '2d') return makeCanvasContext2D(probe);
      return null;
    };
    proto.toDataURL = function () {
      // 与 Firefox 实测长度对齐（582 字符）；内容是确定性占位
      const head = 'data:image/png;base64,';
      const body =
        'iVBORw0KGgoAAAANSUhEUgAAAMgAAAAoCAYAAAAH1G0FAAAAAXNSR0IArs4c6QAAIABJREFUeF7t3Qm8ZFV1LvD/';
      const want = Number(profile?.canvasLen ?? 582);
      let s = head + body;
      while (s.length < want) s += 'A';
      s = s.slice(0, want);
      probe('canvas.toDataURL', [s.length]);
      return s;
    };
    proto.toBlob = function (cb) { if (typeof cb === 'function') cb(null); };
  } catch { /* ignore */ }

  /**
   * seg8 明文字段映射（注入探针实测）：
   *   extend.bu3 = document.head.childElementCount （JD 首屏 33）
   *   extend.bu6 = document.body.childElementCount （JD 首屏 22）
   * 因此用真实 DOM 元素把子元素数量补齐，而不是伪造 childElementCount。
   */
  try {
    const wantHead = Number(profile?.headChild ?? 33);
    const wantBody = Number(profile?.bodyChild ?? 22);
    while (win.document.head.childElementCount < wantHead) {
      win.document.head.appendChild(win.document.createElement('meta'));
    }
    while (win.document.body.childElementCount < wantBody) {
      win.document.body.appendChild(win.document.createElement('div'));
    }
  } catch { /* ignore */ }

  // AudioContext（SDK 会读 sampleRate）
  const G = profile?.golden || {};
  if (!win.AudioContext) {
    win.AudioContext = function AudioContext() {
      this.sampleRate = G.audioSampleRate ?? 44100;
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
      this.createOscillator = () => ({ type: 'sine', frequency: { value: 440 }, connect: noop, start: noop, stop: noop });
      this.createDynamicsCompressor = () => ({ threshold: { value: -24 }, knee: { value: 30 }, ratio: { value: 12 }, reduction: 0, connect: noop });
      this.createAnalyser = () => ({ connect: noop });
      this.createGain = () => ({ gain: { value: 1 }, connect: noop });
      this.close = () => Promise.resolve();
    };
  }

  // 真实 Cookie（追踪显示 SDK 读 document.cookie 2400+ 次）
  if (cookies) {
    for (const part of String(cookies).split(';')) {
      const i = part.indexOf('=');
      if (i <= 0) continue;
      try { win.document.cookie = part.slice(0, i).trim() + '=' + part.slice(i + 1).trim(); } catch { /* ignore */ }
    }
  }

  if (typeof win.Notification === 'undefined') {
    try { win.Notification = function Notification() {}; win.Notification.permission = 'default'; } catch { /* ignore */ }
  }

  // ---- 反检测点清理：这些在真实 Firefox 里都不存在 ----
  // 注意：jsdom 的 window 上有些键是 configurable=false 的 accessor，
  // 单纯 delete 会静默失败，所以用 Reflect.deleteProperty 并断言 `in`。
  const GHOSTS = ['callPhantom', '_phantom', '__playwright__binding__', 'Cypress', '__Cypress__',
    '__nightmare', '_selenium', '__webdriver_evaluate', '__driver_evaluate', '__webdriver_script_func',
    '__fxdriver_evaluate', '__fxdriver_unwrapped', 'cdc_adoQpoasnfa76pfcZLmcfl_Array'];
  for (const k of GHOSTS) {
    let ok = false;
    try { ok = Reflect.deleteProperty(win, k); } catch { /* ignore */ }
    if (!ok && k in win) {
      try {
        Object.defineProperty(win, k, { value: undefined, configurable: true, writable: true });
        Reflect.deleteProperty(win, k);
      } catch { /* ignore */ }
    }
  }
  diag.ghosts = GHOSTS.filter((k) => k in win);

  // ---- document.all：引擎级 undetectable（typeof === 'undefined' 且 == null）----
  // Firefox: 'all' in document === true；document.all === undefined/null 均为 false。
  try {
    const und = getUndetectable();
    // 注意：undetectable 对象是 falsy（[[IsHTMLDDA]] 会影响 ToBoolean），
    // 所以不能用 `if (und)` 判断，必须用严格比较。
    if (und !== undefined && und !== null) {
      // Firefox 有全局 HTMLAllCollection 构造器（document.all 的接口），jsdom 没有；
      // 检测块会直接引用这个标识符，缺失会抛 ReferenceError 导致整个检测块走兜底分支。
      try {
        if (typeof win.HTMLAllCollection === 'undefined') {
          win.HTMLAllCollection = function HTMLAllCollection() {
            throw new win.TypeError('Illegal constructor');
          };
        }
      } catch { /* ignore */ }
      const getNodes = () => Array.prototype.slice.call(win.document.getElementsByTagName('*'));
      // HTMLAllCollection.prototype：既是 und 的原型，也是 HTMLAllCollection.prototype，
      // 所以 `document.all.__proto__ === HTMLAllCollection.prototype` 必须成立。
      let collectionProto = null;
      const target = Object.create(Object.prototype);
      collectionProto = new Proxy(target, {
        get(_t, prop, recv) {
          const nodes = getNodes();
          if (prop === 'length') return nodes.length;
          if (prop === 'constructor') return win.HTMLAllCollection;
          if (prop === '__proto__') return recv === collectionProto ? Object.prototype : collectionProto;
          if (prop === Symbol.toStringTag) return 'HTMLAllCollection';
          if (prop === Symbol.iterator) return function* () { yield* nodes; };
          if (prop === 'item') return function item(i) { return nodes[i >>> 0] || null; };
          if (prop === 'namedItem') {
            return function namedItem(name) {
              return nodes.find((el) => el.id === name || el.getAttribute('name') === name) || null;
            };
          }
          if (typeof prop === 'string') {
            const idx = Number(prop);
            if (Number.isInteger(idx) && idx >= 0 && String(idx) === prop) return nodes[idx];
            if (prop in Object.prototype) return Reflect.get(Object.prototype, prop, recv);
          }
          return undefined;
        },
        has(_t, prop) {
          if (typeof prop === 'string') {
            const idx = Number(prop);
            if (Number.isInteger(idx) && idx >= 0 && String(idx) === prop) return idx < getNodes().length;
            if (prop in Object.prototype) return true;
          }
          return prop === 'length' || prop === 'item' || prop === 'namedItem'
            || prop === Symbol.iterator || prop === Symbol.toStringTag || prop === 'constructor';
        },
      });
      try { Object.setPrototypeOf(und, collectionProto); } catch { /* ignore */ }
      // 让 `document.all instanceof HTMLAllCollection` 与 Firefox 一致
      try { win.HTMLAllCollection.prototype = collectionProto; } catch { /* ignore */ }
      const docProto = Object.getPrototypeOf(win.document);
      Object.defineProperty(docProto, 'all', {
        get: function all() { return und; },
        enumerable: true,
        configurable: true,
      });
      diag.all = typeof win.document.all === 'undefined' && win.document.all == null ? 'undetectable' : 'bad';
      diag.allInfo = {
        inDoc: 'all' in win.document,
        strictUndef: win.document.all === undefined,
        strictNull: win.document.all === null,
        instanceOf: (() => { try { return win.document.all instanceof win.HTMLAllCollection; } catch { return 'ERR'; } })(),
        tag: (() => { try { return Object.prototype.toString.call(win.document.all); } catch { return 'ERR'; } })(),
      };
    } else {
      diag.all = 'unavailable';
    }
  } catch (e) {
    diag.all = 'error:' + (e && e.message);
  }

  // ---- 其它常用全局 ----
  win.chrome = undefined;
  if (!win.performance) win.performance = { now: () => Date.now(), timing: {} };
  try {
    win.crypto = win.crypto || {};
    if (!win.crypto.getRandomValues) {
      win.crypto.getRandomValues = (arr) => {
        const b = randomBytes(arr.length);
        for (let i = 0; i < arr.length; i++) arr[i] = b[i];
        return arr;
      };
    }
  } catch { /* ignore */ }
  // 时区/时间基准
  try {
    win.Date.prototype.getTimezoneOffset = function () { return -480; };
  } catch { /* ignore */ }

  /** 执行 rac 指纹模块（js-security-v3-rac.js）：真正采集 canvas / WebGL / 行为埋点 */
  if (racPath) {
    try {
      win.eval(readFileSync(racPath, 'utf8'));
      diag.rac = 1;
    } catch (e) {
      diag.rac = 0;
      diag.racErr = String((e && e.message) || e).slice(0, 200);
    }
  }

  /**
   * 预置 __JDWEBSIGNHELPER_$DATA__ 缓存 —— **必须在 rac 之后**，
   * 因为 rac 自己会创建/覆盖这个全局对象，早注入会被它冲掉。
   * seg8 的 extend.bu13 / bu14 直接来自其中的 `main.sign#__data`
   * （`pLabel` → bu14；`labels[].v` 拼起来 → bu13）。
   */
  if (helperPath) {
    try {
      const src = JSON.parse(readFileSync(helperPath, 'utf8'));
      const target = win.__JDWEBSIGNHELPER_$DATA__ || {};
      for (const [k, v] of Object.entries(src)) {
        if (k.startsWith('_')) continue;
        target[k] = typeof v === 'string' ? v : JSON.stringify(v);
      }
      win.__JDWEBSIGNHELPER_$DATA__ = target;
      // 同一套键 rac 也会走 localStorage 存储抽象（`_$RO.get(...)`），两处都灌
      try {
        for (const [k, v] of Object.entries(src)) {
          if (k.startsWith('_')) continue;
          win.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
      } catch { /* ignore */ }
      diag.helper = Object.keys(target).join(',');
    } catch (e) {
      diag.helperErr = String((e && e.message) || e).slice(0, 150);
    }
  }

  return { dom, win, diag };
}

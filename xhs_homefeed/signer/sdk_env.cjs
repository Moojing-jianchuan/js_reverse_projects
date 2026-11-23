// Local runtime for the xhs mns SDK (window.mnsv2), extracted from the site bundle.
// Usage: node signer/sdk_env.cjs '<sign_string>' <x5> <path_md5>
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CODE_FILE = path.join(__dirname, 'mns_code.js');

function installEnv() {
  const store = new Map(Object.entries({
    webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}',
    b1b1: '1', b1: '1', p1: '6', dsllt: String(Date.now()),
    websectiga: '6169c1e84f393779a5f7de7303038f3b47a78e47be716e7bec57ccce17d45f99',
    sec_poison_id: '<SEC_POISON_ID>',
  }));
  const g = globalThis;
  if (!g.window) g.window = g;
  if (!g.self) g.self = g;
  g.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  g.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
  g.navigator = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0',
    appVersion: '5.0 (Windows)', platform: 'Win32', language: 'zh-CN', languages: ['zh-CN', 'zh'],
    webdriver: false, hardwareConcurrency: 8, maxTouchPoints: 0, vendor: '', product: 'Gecko',
    productSub: '20100101', onLine: true, cookieEnabled: true, doNotTrack: null, plugins: [], mimeTypes: [],
  };
  g.screen = { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelDepth: 24 };
  const canvasCtx = () => ({
    canvas: {}, fillRect() {}, fillText() {}, strokeText() {}, drawImage() {}, save() {}, restore() {},
    getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {}, measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop() {} }), setTransform() {}, translate() {}, rotate() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
  });
  const el = () => ({
    style: {}, getContext: () => canvasCtx(), appendChild() {}, setAttribute() {}, getAttribute: () => null,
    addEventListener() {}, removeEventListener() {}, toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 100, height: 20, top: 0, left: 0, right: 100, bottom: 20 }),
  });
  g.document = {
    cookie: 'a1=<A1>; webId=<HEX32>; '
      + 'sec_poison_id=<SEC_POISON_ID>; websectiga=<SECTIGA>',
    referrer: 'https://www.xiaohongshu.com/', title: '小红书', readyState: 'complete',
    visibilityState: 'visible', hidden: false, characterSet: 'UTF-8',
    documentElement: { style: {}, clientWidth: 1920, clientHeight: 1005 },
    body: { style: {}, appendChild() {} }, head: { appendChild() {} },
    createElement: () => el(), createElementNS: () => el(),
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null,
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, hasFocus: () => true,
  };
  g.location = {
    href: 'https://www.xiaohongshu.com/explore', protocol: 'https:', host: 'www.xiaohongshu.com',
    hostname: 'www.xiaohongshu.com', pathname: '/explore', search: '', hash: '', origin: 'https://www.xiaohongshu.com',
  };
  g.addEventListener = () => {};
  g.removeEventListener = () => {};
  g.dispatchEvent = () => true;
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  if (!g.performance) g.performance = { now: () => Date.now() };

  // Extra browser surface: the SDK branches on these when deciding it is "in a browser".
  g.InstallTrigger = function InstallTrigger() {};
  g.InternalError = g.InternalError || function () {};
  g.devicePixelRatio = 1;
  g.innerWidth = 1920; g.innerHeight = 1005; g.outerWidth = 1920; g.outerHeight = 1040;
  g.scrollX = 0; g.scrollY = 0; g.pageXOffset = 0; g.pageYOffset = 0;
  g.screenX = 0; g.screenY = 0; g.screenLeft = 0; g.screenTop = 0;
  g.name = ''; g.closed = false; g.isSecureContext = true; g.origin = 'https://www.xiaohongshu.com';
  g.top = g; g.parent = g; g.frames = g; g.opener = null;
  g.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  g.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
  g.cancelAnimationFrame = (id) => clearTimeout(id);
  g.open = () => null; g.close = () => {};
  g.chrome = undefined;
  const stubCtor = function () { return {}; };
  for (const n of ['WebGLRenderingContext', 'WebGL2RenderingContext', 'OffscreenCanvas', 'ShadowRoot', 'AudioContext',
    'RTCPeerConnection', 'Notification', 'MutationObserver', 'IntersectionObserver', 'ResizeObserver',
    'SpeechSynthesisUtterance', 'MediaDevices', 'Permissions', 'CSS', 'Worker', 'ServiceWorker',
    'DOMParser', 'XMLSerializer', 'Blob', 'File', 'FileReader', 'FormData', 'Headers', 'Request', 'Response',
    'URL', 'URLSearchParams', 'AbortController', 'EventTarget', 'CustomEvent', 'MessageChannel', 'MessagePort',
    'BroadcastChannel', 'WebSocket', 'Image', 'ImageData', 'Path2D', 'TextMetrics', 'History', 'Storage']) {
    if (g[n] === undefined) g[n] = stubCtor;
  }
  g.history = { length: 1, state: null, pushState() {}, replaceState() {}, back() {}, forward() {}, go() {} };
}

let cached = null;

function getMnsv2() {
  if (cached) return cached;
  installEnv();
  const code = fs.readFileSync(CODE_FILE, 'utf8');
  vm.runInThisContext(code, { filename: 'mns_code.js' });
  const fn = globalThis.mnsv2;
  if (typeof fn !== 'function') {
    const keys = Object.getOwnPropertyNames(globalThis).filter((k) => /^mns|^_AUuXfEG/.test(k));
    throw new Error('mnsv2 not installed; globals=' + keys.join(','));
  }
  cached = fn;
  return fn;
}

if (require.main === module) {
  const [sign, x5, pathMd5] = process.argv.slice(2);
  if (!sign) {
    console.log('usage: node signer/sdk_env.cjs <sign_string> [x5] [path_md5]');
    process.exit(2);
  }
  const t0 = Date.now();
  const fn = getMnsv2();
  const out = fn(sign, x5 || 'u1', pathMd5 || 'p1');
  console.log(JSON.stringify({ x3: out, len: String(out).length, ms: Date.now() - t0 }));
}

module.exports = { getMnsv2, installEnv };

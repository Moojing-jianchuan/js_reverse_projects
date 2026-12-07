// patches.mjs —— 按 skill: references/jsdom-env-patches.md 补齐浏览器 API 存根
// 目标：让 SDK 采集到的"API 存在性 / 布局 / 性能 / 音频 / 图形"与真实 Firefox 一致
const noop = () => {};

export function applyPatches(win) {
  const done = [];
  const markNative = (fn) => fn; // 名称对齐用；本文件不处理 toString 混淆

  // ---- document 基础状态 ----
  const doc = win.document;
  const setG = (obj, k, v) => {
    try { Object.defineProperty(obj, k, { get: () => v, configurable: true, enumerable: true }); done.push(k); } catch { /* ignore */ }
  };
  setG(doc, 'hidden', false);
  setG(doc, 'visibilityState', 'visible');
  setG(doc, 'readyState', 'complete');
  setG(doc, 'fullscreenEnabled', true);
  try { doc.hasFocus = () => true; done.push('hasFocus'); } catch { /* ignore */ }

  // ---- 窗口 API 存根 ----
  if (!win.Notification) {
    win.Notification = function Notification() {};
    win.Notification.permission = 'default';
    win.Notification.requestPermission = () => Promise.resolve('default');
    done.push('Notification');
  }
  if (!win.Worker) {
    win.Worker = function Worker() { return { postMessage: noop, terminate: noop, addEventListener: noop }; };
    done.push('Worker');
  }
  if (!win.RTCPeerConnection) {
    win.RTCPeerConnection = function RTCPeerConnection() {
      return { createDataChannel: () => ({}), createOffer: () => Promise.resolve({}), setLocalDescription: () => Promise.resolve(), close: noop };
    };
    done.push('RTCPeerConnection');
  }
  // 音频指纹：离线渲染
  if (!win.OfflineAudioContext) {
    const OfflineCtx = function OfflineAudioContext(ch, len, sr) {
      this.sampleRate = sr || 44100;
      this.length = len || 5000;
      this.numberOfChannels = ch || 1;
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = {};
      this.startRendering = () => Promise.resolve({
        duration: (len || 5000) / (sr || 44100),
        length: len || 5000,
        numberOfChannels: ch || 1,
        sampleRate: sr || 44100,
        getChannelData: () => new Float32Array(len || 5000),
      });
      this.createOscillator = () => ({ type: 'sine', frequency: { value: 440 }, connect: noop, start: noop, stop: noop });
      this.createDynamicsCompressor = () => ({ threshold: { value: -24 }, knee: { value: 30 }, ratio: { value: 12 }, reduction: 0, connect: noop });
      this.createAnalyser = () => ({ connect: noop });
      this.createGain = () => ({ gain: { value: 1 }, connect: noop });
      this.close = () => Promise.resolve();
      this.resume = () => Promise.resolve();
    };
    win.OfflineAudioContext = OfflineCtx;
    win.AudioContext = win.AudioContext || OfflineCtx;
    done.push('OfflineAudioContext');
  }
  if (!win.matchMedia) {
    win.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener: noop, removeListener: noop, addEventListener: noop, removeEventListener: noop });
    done.push('matchMedia');
  }
  if (!win.requestIdleCallback) {
    win.requestIdleCallback = (cb) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1);
    win.cancelIdleCallback = (id) => clearTimeout(id);
    done.push('requestIdleCallback');
  }
  if (!win.indexedDB) {
    win.indexedDB = { open: () => ({}) };
    done.push('indexedDB');
  }
  if (!win.caches) {
    win.caches = { open: () => Promise.resolve({}), has: () => Promise.resolve(false), delete: () => Promise.resolve(false), keys: () => Promise.resolve([]), match: () => Promise.resolve(undefined) };
    done.push('caches');
  }
  if (!win.speechSynthesis) {
    win.speechSynthesis = { speaking: false, pending: false, paused: false, getVoices: () => [], speak: noop, cancel: noop };
    done.push('speechSynthesis');
  }
  if (!win.customElements) {
    win.customElements = { define: noop, get: () => undefined, whenDefined: () => Promise.resolve() };
    done.push('customElements');
  }
  if (!win.visualViewport) {
    win.visualViewport = { width: win.innerWidth, height: win.innerHeight, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1, addEventListener: noop, removeEventListener: noop };
    done.push('visualViewport');
  }
  try { setG(win, 'isSecureContext', true); } catch { /* ignore */ }

  // ---- navigator 扩展 ----
  // 同 env.mjs：Firefox 的 navigator 属性都在 Navigator.prototype 上
  const nav = win.navigator;
  const navProto = Object.getPrototypeOf(nav) || nav;
  if (!nav.connection) {
    try {
      Object.defineProperty(navProto, 'connection', {
        get: () => ({ effectiveType: '4g', downlink: 10, rtt: 50, saveData: false, type: 'wifi', addEventListener: noop, removeEventListener: noop }),
        configurable: true, enumerable: true,
      });
      done.push('nav.connection');
    } catch { /* ignore */ }
  }
  if (!nav.getBattery) {
    try {
      Object.defineProperty(navProto, 'getBattery', {
        value: function getBattery() {
          return Promise.resolve({ charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1 });
        },
        writable: true, configurable: true, enumerable: true,
      });
      done.push('nav.getBattery');
    } catch { /* ignore */ }
  }

  // ---- document.fonts / timeline ----
  if (!doc.fonts) {
    try {
      Object.defineProperty(doc, 'fonts', {
        get: () => ({ ready: Promise.resolve(), status: 'loaded', check: () => true, load: () => Promise.resolve([]), forEach: noop, size: 0 }),
        configurable: true,
      });
      done.push('doc.fonts');
    } catch { /* ignore */ }
  }

  // ---- 布局属性（jsdom 全 0，这是可被检测的强特征）----
  try {
    const HTMLElement = win.HTMLElement;
    const defaults = {
      offsetHeight: 150, offsetWidth: 300, clientHeight: 150, clientWidth: 300,
      scrollHeight: 150, scrollWidth: 300, offsetTop: 0, offsetLeft: 0,
    };
    for (const [prop, val] of Object.entries(defaults)) {
      Object.defineProperty(HTMLElement.prototype, prop, { get: () => val, configurable: true });
    }
    HTMLElement.prototype.getBoundingClientRect = function () {
      return { x: 0, y: 0, top: 0, left: 0, right: 300, bottom: 150, width: 300, height: 150 };
    };
    HTMLElement.prototype.getClientRects = function () { return [this.getBoundingClientRect()]; };
    done.push('layout');
  } catch { /* ignore */ }

  // ---- performance.timing / navigation ----
  try {
    const now = Date.now();
    const timing = {
      navigationStart: now - 1200, fetchStart: now - 1050, domainLookupStart: now - 1000, domainLookupEnd: now - 990,
      connectStart: now - 980, connectEnd: now - 900, requestStart: now - 890, responseStart: now - 500,
      responseEnd: now - 400, domLoading: now - 380, domInteractive: now - 200,
      domContentLoadedEventStart: now - 190, domContentLoadedEventEnd: now - 185,
      domComplete: now - 50, loadEventStart: now - 40, loadEventEnd: now - 30,
    };
    Object.defineProperty(win.performance, 'timing', { get: () => timing, configurable: true });
    Object.defineProperty(win.performance, 'navigation', { get: () => ({ type: 0, redirectCount: 0 }), configurable: true });
    done.push('performance.timing');
  } catch { /* ignore */ }

  // ---- Node 特征清除 ----
  for (const g of ['process', 'module', 'exports', 'require', 'global', 'Buffer', '__filename', '__dirname']) {
    try { delete win[g]; } catch { /* ignore */ }
  }

  return done;
}

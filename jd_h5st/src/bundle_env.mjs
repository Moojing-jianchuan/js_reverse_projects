// bundle_env.mjs —— 把 MCP compare_env 导出的完整环境包套到 jsdom
// 依据 skill: references/jsdom-env-patches.md「画布/WebGL 返回值先核对基线浏览器实测输出」
import { readFileSync } from 'node:fs';

export function loadBundle(p) {
  return JSON.parse(readFileSync(p, 'utf8'));
}

/** 解出 { key: value } —— 去掉 {type,value} 包装 */
function unbox(section) {
  const out = {};
  for (const [k, v] of Object.entries(section || {})) {
    if (v && typeof v === 'object' && 'type' in v && 'value' in v) out[k] = v.value;
    else out[k] = v;
  }
  return out;
}

export function applyBundle(win, bundle) {
  const applied = [];

  // ---- navigator / screen / window 逐个属性对齐 ----
  // Firefox 的 navigator/screen 属性都在原型上，实例没有自有属性；
  // SDK 会用 navigator.hasOwnProperty(...) 检测，因此这里一律写原型。
  const navProto = Object.getPrototypeOf(win.navigator);
  const screenProto = Object.getPrototypeOf(win.screen);
  const winProto = Object.getPrototypeOf(win);
  const simple = [
    ['navigator', navProto],
    ['screen', screenProto],
    ['window', winProto],
  ];
  for (const [name, target] of simple) {
    const vals = unbox(bundle?.[name]);
    for (const [k, v] of Object.entries(vals)) {
      if (v === undefined) continue;
      // userAgent 由 createEnv 的 ua 参数控制，环境包里的值会把它盖回旧 UA
      if (name === 'navigator' && k === 'userAgent') continue;
      if (typeof v === 'object' && v !== null && !Array.isArray(v)) continue; // 复杂对象跳过
      try {
        Object.defineProperty(target, k, { get: () => v, configurable: true, enumerable: true });
        applied.push(name + '.' + k);
      } catch { /* ignore */ }
    }
  }

  // ---- canvas：直接复用浏览器实测的 toDataURL 输出 ----
  const canvas = bundle?.canvas || {};
  const realDataUrl =
    typeof canvas.toDataURL === 'string'
      ? canvas.toDataURL
      : typeof canvas.dataURL === 'string'
        ? canvas.dataURL
        : (typeof canvas.data_url === 'string' ? canvas.data_url : null);

  try {
    const proto = win.HTMLCanvasElement.prototype;
    if (realDataUrl) {
      proto.toDataURL = function () { return realDataUrl; };
      applied.push('canvas.toDataURL(' + realDataUrl.length + ')');
    }
  } catch { /* ignore */ }

  // ---- webgl：参数、扩展、精度全部用实测值 ----
  const gl = bundle?.webgl || {};
  const glParams = {};
  for (const [k, v] of Object.entries(gl)) {
    if (v && typeof v === 'object' && 'type' in v && 'value' in v) glParams[k] = v.value;
  }
  const exts = Array.isArray(gl.extensions?.value) ? gl.extensions.value
    : Array.isArray(gl.extensions) ? gl.extensions : [];
  const renderer = gl.renderer?.value ?? gl.renderer ?? 'Radeon HD 3200 Graphics, or similar';
  const vendor = gl.vendor?.value ?? gl.vendor ?? 'AMD';

  try {
    const proto = win.HTMLCanvasElement.prototype;
    const origGetContext = proto.getContext;
    proto.getContext = function (type) {
      const t = String(type);
      if (t.includes('webgl')) {
        const params = {
          37445: vendor,
          37446: renderer,
          ...glParams,
        };
        const extObjs = {};
        for (const e of exts) extObjs[e] = {};
        const base = {
          getParameter: (p) => (p in params ? params[p] : 0),
          getExtension: (n) => extObjs[String(n)] ?? null,
          getSupportedExtensions: () => exts.slice(),
          getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
          getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, stencil: false }),
          readPixels: () => {},
        };
        return new Proxy(base, { get: (tgt, k) => (k in tgt ? tgt[k] : () => {}) });
      }
      return origGetContext.call(this, type);
    };
    applied.push('webgl.params=' + Object.keys(glParams).length + ' exts=' + exts.length);
  } catch { /* ignore */ }

  // ---- audio 指纹 ----
  const audio = bundle?.audio || {};
  const audioVal = {};
  for (const [k, v] of Object.entries(audio)) {
    if (v && typeof v === 'object' && 'type' in v && 'value' in v) audioVal[k] = v.value;
  }
  if (Object.keys(audioVal).length) {
    try {
      if (audioVal.sampleRate !== undefined && win.AudioContext) {
        applied.push('audio.sampleRate=' + audioVal.sampleRate);
      }
    } catch { /* ignore */ }
  }

  return applied;
}

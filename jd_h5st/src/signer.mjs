// signer.mjs — 离线加载京东 h5st SDK（补环境），产出 h5st
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createEnv, UA } from './env.mjs';
import { loadBundle, applyBundle } from './bundle_env.mjs';
import { applyPatches } from './patches.mjs';
import { setupFunctionToString } from './native.mjs';
export { UA };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ART = path.join(ROOT, 'artifacts');

const SDK_MAIN = 'js_security_v3_main_0.1.8.js';
export const DEFAULT_STORAGE = path.join(ROOT, 'captures', 'storage.json');

/** 兜底默认（无 storage.json 时使用；服务端不认，仅供 S1 结构自检） */
export const DEFAULT_FP = '<REDACTED_FP>';
export const DEFAULT_TOKEN =
  'tk03<REDACTED_TOKEN>';
export const DEFAULT_APPID = 'b5216';

function readStorage(storagePath) {
  if (!storagePath || !existsSync(storagePath)) return null;
  try {
    const j = JSON.parse(readFileSync(storagePath, 'utf8'));
    const out = {};
    for (const [k, v] of Object.entries(j)) {
      if (k.startsWith('_')) continue; // _note 等注释字段
      out[k] = typeof v === 'string' ? v : JSON.stringify(v);
    }
    return out;
  } catch {
    return null;
  }
}

export function createSigner({
  sdk = SDK_MAIN,
  ua = UA,
  token = DEFAULT_TOKEN,
  fingerprint = DEFAULT_FP,
  appId = DEFAULT_APPID,
  storagePath = DEFAULT_STORAGE,
  profile = null,
  cookies = '',
  bundlePath = null,
  racPath = null,
  verbose = false,
} = {}) {
  const { dom, win, diag } = createEnv({ ua, profile, cookies, racPath });

  // 套用 MCP compare_env 导出的完整环境包（canvas / webgl / navigator / screen ...）
  let bundleApplied = 0;
  if (bundlePath) {
    try {
      bundleApplied = applyBundle(win, loadBundle(bundlePath)).length;
    } catch (e) {
      if (verbose) console.error('[signer] bundle apply error:', e && e.message);
    }
  }

  // 补齐浏览器 API 存根（Firefox 存在而 jsdom 缺失的一整批）
  let patchesApplied = 0;
  try {
    patchesApplied = applyPatches(win).length;
  } catch (e) {
    if (verbose) console.error('[signer] patches error:', e && e.message);
  }

  /**
   * Function.prototype.toString 三层防御（skill §1）。
   * 必须放在所有补环境动作之后：这一步会把 window/document/navigator 上
   * 所有宿主函数与 accessor 全部登记进 WeakSet，并给出 Firefox 的 native 格式。
   */
  let native = null;
  try {
    native = setupFunctionToString(win, { format: 'firefox' });
  } catch (e) {
    if (verbose) console.error('[signer] native error:', e && e.message);
  }

  const code = readFileSync(path.join(ART, sdk), 'utf8');

  /**
   * 预置 localStorage。其中最关键的是 WQ_dy2_tk_algo —— 服务端下发的签名算法块，
   * 按 fingerprint 键控。没有它，SDK 走本地兜底产出 tk06 型 token，服务端 403。
   */
  const storage = readStorage(storagePath);
  const seeded = [];
  if (storage) {
    for (const [k, v] of Object.entries(storage)) {
      try { win.localStorage.setItem(k, v); seeded.push(k); } catch { /* ignore */ }
    }
  }
  // 未提供 storage 时至少预置指纹缓存，避免 SDK 随机生成
  if (!storage?.WQ_dy2_vk) {
    try {
      win.localStorage.setItem(
        'WQ_dy2_vk',
        JSON.stringify({ '5.3': { e: 31536000, v: fingerprint, t: Date.now() } }),
      );
    } catch { /* ignore */ }
  }

  const t0 = Date.now();
  try {
    win.eval(code);
  } catch (e) {
    if (verbose) console.error('[signer] sdk eval error:', e && e.message);
  }
  const Ctor = win.ParamsSign || win.ParamsSignMain;
  if (!Ctor) throw new Error('SDK 未导出 ParamsSign / ParamsSignMain');

  const inst = new Ctor({
    appId,
    beta: false,
    onSign: () => {},
    onRequestToken: () => {},
    onRequestTokenRemotely: () => {},
  });

  const info = {
    ctor: Ctor === win.ParamsSign ? 'ParamsSign' : 'ParamsSignMain',
    version: inst._version,
    appId: inst._appId,
    fp: inst._fingerprint,
    hasToken: !!inst._token,
    seededKeys: seeded.length,
    hasTkAlgo: !!storage?.WQ_dy2_tk_algo,
    bundleApplied,
    patchesApplied,
    rac: diag?.rac ?? null,
    nativeMarked: native ? native.nativeSet ? 'on' : 'off' : 'none',
    loadMs: Date.now() - t0,
  };

  function signSync(params) {
    return inst.signSync({ ...params });
  }

  return { win, dom, inst, info, storage, signSync, native };
}

/** 组装 pc_home_feed 的签名入参 */
export function feedParams(page, { pagesize = 25 } = {}) {
  return {
    appid: 'www-jd-com',
    client: 'pc',
    clientVersion: '1.0.0',
    functionId: 'pc_home_feed',
    body: JSON.stringify({ page, pagesize, area: '', source: 'pc-home', kuangjia: 1, notJsonp: true }),
    t: Date.now(),
  };
}

if (process.argv[1] && process.argv[1].endsWith('signer.mjs')) {
  const s = createSigner({ verbose: true });
  console.log('info =', JSON.stringify(s.info));
  const p = feedParams(1);
  const r = s.signSync(p);
  console.log('t =', p.t);
  console.log('h5st =', r.h5st);
  console.log('seg4(token) =', String(r.h5st).split(';')[3]);
}



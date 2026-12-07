// probe_gather.mjs —— 去掉 WQ_gather_cv1 缓存，看 SDK 是否自己采集 canvas / webgl
import { readFileSync, writeFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const storage = JSON.parse(readFileSync('captures/storage.json', 'utf8'));
delete storage.WQ_gather_cv1;
delete storage._note;
writeFileSync('out/storage_nogather.json', JSON.stringify(storage, null, 1), 'utf8');

const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';
const s = createSigner({
  sdk: process.argv[2] || 'v014_inject.js',
  ua: UA, fingerprint: theirs.fp, token: creds.token,
  appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  storagePath: 'out/storage_nogather.json',
  profile: { headChild: 32, bodyChild: 22 }, verbose: true,
});
const win = s.win;
// 猜测：WebGL 采集被 `window.WebGLRenderingContext` 存在性挡掉了
const hasGL = typeof win.WebGLRenderingContext;
const hasGL2 = typeof win.WebGL2RenderingContext;
process.stdout.write('\njsdom WebGLRenderingContext = ' + hasGL + ' / WebGL2RenderingContext = ' + hasGL2 + '\n');
if (typeof win.WebGLRenderingContext === 'undefined') {
  win.WebGLRenderingContext = function WebGLRenderingContext() {};
}
if (typeof win.WebGL2RenderingContext === 'undefined') {
  win.WebGL2RenderingContext = function WebGL2RenderingContext() {};
}
// 在 SDK 调用前包一层（createSigner 之后、signSync 之前），记录真实调用序列
const log = [];
const cproto = win.HTMLCanvasElement.prototype;
const origToDataURL = cproto.toDataURL;
cproto.toDataURL = function (...a) {
  const r = origToDataURL.apply(this, a);
  log.push({ k: 'toDataURL', args: a, len: String(r).length });
  return r;
};
const origGC = cproto.getContext;
cproto.getContext = function (t, ...rest) {
  const r = origGC.call(this, t, ...rest);
  log.push({ k: 'getContext', type: String(t), ok: !!r });
  return r;
};
const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
process.stdout.write('\n=== 调用序列 ===\n');
for (const e of log) process.stdout.write(JSON.stringify(e) + '\n');
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);
process.stdout.write('\ncanvas=' + plain.canvas + '\nwebglFp=' + JSON.stringify(plain.webglFp) + '\n');
process.stdout.write('probe 条数 = ' + win.__PROBE.length + '\n');
for (const p of win.__PROBE.slice(0, 60)) process.stdout.write('  ' + p.tag + ' ' + JSON.stringify(p.payload) + '\n');
process.stdout.write('localStorage.WQ_gather_cv1 = ' + JSON.stringify(win.localStorage.getItem('WQ_gather_cv1')) + '\n');
process.stdout.write('localStorage keys = ' + JSON.stringify(Object.keys(win.localStorage)) + '\n');

// probe_canvas.mjs —— 判断 canvas / webglFp 摘要的输入到底是什么
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const bundle = JSON.parse(readFileSync('captures/env_bundle.json', 'utf8'));
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');
const md5bin = (b) => createHash('md5').update(b).digest('hex');

const s = createSigner({
  sdk: 'v014_inject.js',
  ua: UA,
  fingerprint: theirs.fp,
  token: creds.token,
  appId: creds.appId,
  cookies: cookie,
  bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22 },
  verbose: true,
});
const win = s.win;

// 记录 SDK 对 canvas / webgl 的调用
const calls = [];
const cproto = win.HTMLCanvasElement.prototype;
const origToDataURL = cproto.toDataURL;
cproto.toDataURL = function (...a) {
  const r = origToDataURL.apply(this, a);
  calls.push({ k: 'toDataURL', args: a, len: String(r).length, head: String(r).slice(0, 40) });
  return r;
};
const origGetContext = cproto.getContext;
cproto.getContext = function (t, ...rest) {
  const ctx = origGetContext.call(this, t, ...rest);
  calls.push({ k: 'getContext', type: String(t), ok: !!ctx });
  return ctx;
};

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const seg8 = String(out.h5st).split(';')[7];
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);

process.stdout.write('\n=== 离线 seg8 明文 ===\n' + JSON.stringify(plain, null, 1) + '\n');
process.stdout.write('\n=== canvas / webgl 调用 ===\n');
for (const c of calls) process.stdout.write(JSON.stringify(c) + '\n');

const dataUrl = origToDataURL.call(win.document.createElement('canvas'));
process.stdout.write('\n离线 toDataURL 长度 = ' + dataUrl.length + ' head=' + JSON.stringify(dataUrl.slice(0, 40)) + '\n');
process.stdout.write('md5(toDataURL) = ' + md5(dataUrl) + '\n');
process.stdout.write('离线 canvas 摘要 = ' + plain.canvas + '\n');

const bDataUrl = bundle.canvas && (bundle.canvas.toDataURL?.value ?? bundle.canvas.toDataURL);
process.stdout.write('\n=== 浏览器 env_bundle canvas ===\n');
process.stdout.write('bundle.canvas keys = ' + JSON.stringify(Object.keys(bundle.canvas || {})) + '\n');
if (typeof bDataUrl === 'string') {
  process.stdout.write('浏览器 toDataURL 长度 = ' + bDataUrl.length + '\n');
  process.stdout.write('md5(浏览器 toDataURL) = ' + md5(bDataUrl) + '\n');
}
process.stdout.write('浏览器 canvas 摘要 = ' + theirs.canvas + '\n');
process.stdout.write('浏览器 webglFp   = ' + theirs.webglFp + '\n');
process.stdout.write('\n=== bundle.webgl keys ===\n' + JSON.stringify(Object.keys(bundle.webgl || {})) + '\n');

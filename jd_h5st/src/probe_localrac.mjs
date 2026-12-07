// probe_localrac.mjs —— 把 rac 采集包当作本地资源喂给 jsdom，看能否真正采集到 canvas/WebGL
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const s = createSigner({
  sdk: 'v014_inject.js', ua: UA, fingerprint: theirs.fp, token: creds.token,
  appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22, localRac: 'artifacts/js-security-v3-rac.js' },
  verbose: true,
});
const win = s.win;
const log = [];
const cproto = win.HTMLCanvasElement.prototype;
const origGC = cproto.getContext;
cproto.getContext = function (t, ...rest) {
  const r = origGC.call(this, t, ...rest);
  log.push('getContext(' + String(t) + ') ok=' + !!r);
  return r;
};
const origToDataURL = cproto.toDataURL;
cproto.toDataURL = function (...a) {
  const r = origToDataURL.apply(this, a);
  log.push('toDataURL len=' + String(r).length);
  return r;
};

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);
process.stdout.write('\n调用序列: ' + JSON.stringify(log) + '\n');
process.stdout.write('canvas=' + plain.canvas + '  webglFp=' + JSON.stringify(plain.webglFp) + '\n');
process.stdout.write('浏览器 canvas=' + theirs.canvas + '  webglFp=' + theirs.webglFp + '\n');
process.stdout.write('helper keys = ' + JSON.stringify(Object.keys(win.__JDWEBSIGNHELPER_$DATA__ || {})) + '\n');

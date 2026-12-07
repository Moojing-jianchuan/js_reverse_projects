// probe_calls.mjs —— 看 SDK 在签名的整个生命周期里对 canvas / webgl 到底做了什么
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex');

const s = createSigner({
  sdk: 'v014_inject.js', ua: UA, fingerprint: theirs.fp, token: creds.token,
  appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22 }, verbose: true,
});
const win = s.win;
process.stdout.write('init 前 probe 条数 = ' + win.__PROBE.length + '\n');
const initProbe = win.__PROBE.slice();

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);

const all = win.__PROBE;
process.stdout.write('总 probe 条数 = ' + all.length + '（init 阶段 ' + initProbe.length + '）\n');
const byTag = {};
for (const p of all) byTag[p.tag] = (byTag[p.tag] || 0) + 1;
process.stdout.write('分类统计 = ' + JSON.stringify(byTag, null, 1) + '\n\n');
for (const p of all.slice(0, 80)) process.stdout.write(p.tag + ' ' + JSON.stringify(p.payload) + '\n');

process.stdout.write('\n离线 canvas=' + plain.canvas + ' webglFp=' + JSON.stringify(plain.webglFp) + '\n');
const dataUrl = win.HTMLCanvasElement.prototype.toDataURL.call(win.document.createElement('canvas'));
process.stdout.write('toDataURL len=' + dataUrl.length + ' md5=' + md5(dataUrl) + '\n');
process.stdout.write('md5(base64 体)=' + md5(String(dataUrl).split(',')[1] || '') + '\n');

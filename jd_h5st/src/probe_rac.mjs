// probe_rac.mjs —— 让页面级 gather 包（js-security-v3-rac.js）在补环境里跑起来，看能否产出 webglFp
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const s = createSigner({
  sdk: 'v014_inject.js', ua: UA, fingerprint: theirs.fp, token: creds.token,
  appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22 }, verbose: true,
});
const win = s.win;

const rac = readFileSync('artifacts/js-security-v3-rac.js', 'utf8');
let evalErr = null;
try { win.eval(rac); } catch (e) { evalErr = e; }
process.stdout.write('rac eval err = ' + (evalErr && evalErr.message) + '\n');

const dump = () => {
  try {
    const d = win.__JDWEBSIGNHELPER_$DATA__;
    if (!d) return '（无 __JDWEBSIGNHELPER_$DATA__）';
    const out = {};
    for (const k of Object.keys(d)) {
      const v = d[k];
      out[k] = typeof v === 'string' ? v.slice(0, 90) : (Array.isArray(v) ? '[array ' + v.length + ']' : typeof v);
    }
    return JSON.stringify(out, null, 1);
  } catch (e) { return 'dump err ' + e.message; }
};
process.stdout.write('gather 数据 = ' + dump() + '\n');
process.stdout.write('win 上的候选全局 = ' + JSON.stringify(Object.keys(win).filter((k) => /rac|gather|sign|jws|JDWEB/i.test(k))) + '\n');

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = JSON.parse(enc[0]);
process.stdout.write('\ncanvas=' + plain.canvas + '\nwebglFp=' + JSON.stringify(plain.webglFp) + '\n');
process.stdout.write('browser: canvas=' + theirs.canvas + ' webglFp=' + theirs.webglFp + '\n');

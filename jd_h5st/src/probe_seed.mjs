// probe_seed.mjs —— 试 __JDWEBSIGNHELPER_$DATA__ 是否是 webglFp 的来源
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

function run(seed, tag) {
  const s = createSigner({
    sdk: 'v014_inject.js', ua: UA, fingerprint: theirs.fp, token: creds.token,
    appId: creds.appId, cookies: cookie, bundlePath: 'captures/env_bundle.json',
    profile: { headChild: 32, bodyChild: 22 },
  });
  const win = s.win;
  if (seed) win.__JDWEBSIGNHELPER_$DATA__ = seed;
  s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
  const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
  const plain = JSON.parse(enc[0]);
  process.stdout.write(`${tag}: canvas=${plain.canvas} webglFp=${JSON.stringify(plain.webglFp)} data=${JSON.stringify(win.__JDWEBSIGNHELPER_$DATA__ || null).slice(0, 160)}\n`);
}

run(null, '基线  ');
run({ webglFp: 'ee5dc32910893ef1652b04eafd401f9f' }, 'webglFp');
run({ webgl: 'ee5dc32910893ef1652b04eafd401f9f' }, 'webgl  ');
run({ gl: 'ee5dc32910893ef1652b04eafd401f9f' }, 'gl     ');

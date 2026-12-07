// compare_env_seg8.mjs —— 用浏览器真实 profile 补齐后，再看 seg8 是否收敛
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const raw = readFileSync('captures/browser_linux.txt', 'utf8').trim();
const p = raw.split('|');
const bT = Number(p[0]);
const bBody = p[1];
const bSeg8 = p[2].split(';')[7];
const bEnv = JSON.parse(p[3]);

// 第二轮：把浏览器 profile 传进去，UA 也用浏览器的
const s = createSigner({ ua: bEnv.ua, profile: bEnv, verbose: false });
const win = s.win;

const mine = {
  ua: win.navigator.userAgent,
  platform: win.navigator.platform,
  oscpu: win.navigator.oscpu,
  hc: win.navigator.hardwareConcurrency,
  dm: win.navigator.deviceMemory,
  w: win.screen.width,
  h: win.screen.height,
  aw: win.screen.availWidth,
  ah: win.screen.availHeight,
  cd: win.screen.colorDepth,
  iw: win.innerWidth,
  ih: win.innerHeight,
  dpr: win.devicePixelRatio,
  tz: new win.Date().getTimezoneOffset(),
  langs: (win.navigator.languages || []).join(','),
  plugins: win.navigator.plugins.length,
  wd: win.navigator.webdriver,
};

let same = 0;
console.log('字段          浏览器真值                jsdom(注入profile后)        一致');
console.log('-'.repeat(88));
for (const k of Object.keys(bEnv)) {
  const a = String(bEnv[k]);
  const b = String(mine[k]);
  const ok = a === b;
  if (ok) same++;
  console.log(`${k.padEnd(9)} ${a.slice(0, 24).padEnd(26)} ${String(b).slice(0, 25).padEnd(26)} ${ok ? '✓' : '✗'}`);
}
console.log(`\n一致字段 ${same}/${Object.keys(bEnv).length}`);

const seg = String(
  s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: bBody, t: bT }).h5st,
).split(';');
const oSeg8 = seg[7];
console.log('\n浏览器 seg8 len=' + bSeg8.length + '   离线 seg8 len=' + oSeg8.length);
let k = 0;
const n = Math.min(bSeg8.length, oSeg8.length);
while (k < n && bSeg8[k] === oSeg8[k]) k++;
console.log('共同前缀 = ' + k + ' / ' + n);
console.log('浏览器: ' + bSeg8.slice(Math.max(0, k - 10), k + 26));
console.log('离线  : ' + oSeg8.slice(Math.max(0, k - 10), k + 26));
console.log('\nseg4 浏览器 = ' + p[2].split(';')[3].slice(0, 30));
console.log('seg4 离线   = ' + seg[3].slice(0, 30));

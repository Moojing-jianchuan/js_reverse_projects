// trace_run.mjs —— 用插了 VMP 探针的 SDK 抓检测过程（纯离线）
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const s = createSigner({
  sdk: 'v014_trace.js',
  ua: UA,
  fingerprint: theirs.fp,
  token: creds.token,
  appId: creds.appId,
  cookies: cookie,
  bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22, scrollMaxX: 0, scrollMaxY: 3560, screenX: 0, screenY: 0 },
  verbose: true,
});

const win = s.win;
const events = [];
const tag = (o) => {
  try {
    if (o === win) return 'window';
    if (o === win.document) return 'document';
    if (o === win.navigator) return 'navigator';
    if (o === win.Window) return 'Window-ctor';
    if (o === win.HTMLAllCollection) return 'HTMLAllCollection-ctor';
    if (o === win.Error) return 'Error-ctor';
    if (o === win.Date) return 'Date-ctor';
    if (o === win.Event) return 'Event-ctor';
    if (o === win.Object) return 'Object-ctor';
    const c = o && o.constructor && o.constructor.name;
    return `${typeof o}:${c}:${Object.prototype.toString.call(o)}`;
  } catch { return 'TAG-ERR'; }
};

let seq = 0;
win.__CUR = -1;
const snap = (j) => {
  try {
    const out = [];
    const n = Math.min(j.length, 8);
    for (let i = j.length - n; i < j.length; i++) {
      const v = j[i];
      if (typeof v === 'string') out.push(JSON.stringify(v).slice(0, 40));
      else if (typeof v === 'function') out.push('fn:' + (v.name || '?'));
      else if (v === null) out.push('null');
      else if (typeof v === 'object') out.push('{' + tag(v) + '}');
      else out.push(String(v));
    }
    return out;
  } catch { return ['SNAP-ERR']; }
};
win.__OP = (y, op, j, n) => {
  win.__CUR = y;
  seq++;
  if (y >= 2000 && y <= 4400) {
    events.push({ t: 'op', s: seq, ip: y, op, nx: [n[y + 1], n[y + 2], n[y + 3]], st: snap(j) });
  }
};
win.__IN = (k, o, r) => { events.push({ t: 'in', s: ++seq, ip: win.__CUR, key: String(k), obj: tag(o), r }); };
win.__OR = (acc, bit, ip) => { events.push({ t: 'or', s: ++seq, ip, acc, bit }); };
win.__G = (what, v) => { events.push({ t: 'g', s: ++seq, ip: win.__CUR, what, v }); };
win.__SET = (k, v, y) => { events.push({ t: 'set', s: ++seq, ip: y, key: String(k), v: typeof v === 'object' ? '{' + tag(v) + '}' : String(v) }); };
win.__ERR = (msg, stack) => { events.push({ t: 'err', s: ++seq, ip: win.__CUR, msg, stack }); };

const out = s.signSync({ appid: 'www-jd-com', client: 'pc', clientVersion: '1.0.0', functionId: 'pc_home_feed', body: '{"page":1}', t: theirs.t });
const seg8 = String(out.h5st).split(';')[7];
const enc = (win.__ENC || []).map(String).filter((x) => x.length > 200).sort((a, b) => b.length - a.length);
const plain = enc[0] ? JSON.parse(enc[0]) : null;

console.log('seg8 len =', seg8.length);
console.log('extend =', JSON.stringify(plain && plain.extend));
console.log('events =', events.length);

mkdirSync('out', { recursive: true });
writeFileSync('out/vmp_events.json', JSON.stringify({ plain: plain && plain.extend, events }, null, 1), 'utf8');

// 只打印检测相关片段
const ins = events.filter((e) => e.t === 'in');
const ors = events.filter((e) => e.t === 'or');
const gs = events.filter((e) => e.t === 'g');
console.log('\n--- in 检查', ins.length, '条 ---');
for (const e of ins) console.log(`s${e.s} ip=${e.ip} ${e.key.padEnd(24)} in ${e.obj.padEnd(30)} => ${e.r}`);
console.log('\n--- 位累积', ors.length, '条 ---');
for (const e of ors) console.log(`s${e.s} ip=${e.ip} acc=${e.acc} bit=${e.bit}`);
console.log('\n--- 检测块异常', events.filter((e) => e.t === 'err').length, '条 ---');
for (const e of events.filter((e) => e.t === 'err')) console.log('ip=' + e.ip + ' msg=' + e.msg + '\n' + e.stack);
console.log('\n--- 全局入栈', gs.length, '条 ---');
for (const e of gs) console.log(`s${e.s} ip=${e.ip} ${e.what} = ${e.v}`);

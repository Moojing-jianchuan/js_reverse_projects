// find_join.mjs —— 在 live SDK 里定位 h5st 拼装点与载荷构造
import { readFileSync } from 'node:fs';

const s = readFileSync('artifacts/live_v3_0.1.4.js', 'utf8');
const show = (re, label, ctx = 110, max = 5) => {
  const g = new RegExp(re, 'g');
  let m;
  let n = 0;
  while ((m = g.exec(s)) && n < max) {
    n += 1;
    const i = m.index;
    console.log(`--- ${label} @${i}`);
    console.log(JSON.stringify(s.slice(Math.max(0, i - ctx), i + ctx)));
  }
  if (!n) console.log(`--- ${label}: 无命中`);
  console.log('');
};

show('join\\(";"\\)', 'join(";")');
show('join\\(\'\'\\)', "join('')", 90, 4);
show('join\\(""\\)', 'join("")', 90, 4);
show('_stk', '_stk', 140, 3);
show('_ste', '_ste', 100, 3);

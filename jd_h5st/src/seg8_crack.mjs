// seg8_crack.mjs —— 尝试把 seg8 的编码层拆开
// 线索：hook Array.join 时出现过两条 756 字符的串，长度相同，疑似"同一数据的两种排列"
import { createSigner, feedParams } from './signer.mjs';

const s = createSigner({ verbose: true });
const win = s.win;
const long = [];

const origJoin = win.Array.prototype.join;
win.Array.prototype.join = function (sep) {
  const r = origJoin.apply(this, arguments);
  if (typeof r === 'string' && r.length === 756) long.push(r);
  return r;
};

const seg = String(s.signSync(feedParams(1)).h5st).split(';');
console.log('seg8 =', seg[7].slice(0, 100) + '...');

const uniq = [...new Set(long)];
console.log('\n捕获到的 756 长度串：' + uniq.length + ' 条');
uniq.forEach((v, i) => console.log(`  [${i}] ${v.slice(0, 90)}...`));
if (!uniq.length) process.exit(0);

// 1) 是否为同一字符多重集（置换）？
const sortChars = (x) => x.split('').sort().join('');
for (let i = 0; i < uniq.length; i++) {
  for (let j = i + 1; j < uniq.length; j++) {
    console.log(`\n[${i}] 与 [${j}] 是否同一字符集（置换关系）: ${sortChars(uniq[i]) === sortChars(uniq[j])}`);
  }
}

// 2) 网格转置搜索：把串按 r 行铺开再转置，看能否得到高可读 ASCII
const printable = (x) => {
  let n = 0;
  for (const ch of x) { const c = ch.charCodeAt(0); if (c >= 32 && c < 127) n++; }
  return n / x.length;
};
function tryTranspose(src) {
  const L = src.length;
  const out = [];
  for (let r = 2; r <= L; r++) {
    if (L % r) continue;
    const c = L / r;
    // 按 r 行 c 列铺开，再按列读
    let t = '';
    for (let col = 0; col < c; col++) for (let row = 0; row < r; row++) t += src[row * c + col];
    out.push({ r, c, score: printable(t), sample: t.slice(0, 120) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 5);
}

for (let i = 0; i < uniq.length; i++) {
  console.log(`\n=== [${i}] 转置候选（按可读率排序）===`);
  for (const t of tryTranspose(uniq[i])) {
    console.log(`  r=${String(t.r).padStart(3)} c=${String(t.c).padStart(3)} 可读率=${(t.score * 100).toFixed(1)}%  ${JSON.stringify(t.sample.slice(0, 90))}`);
  }
}

// 3) 直方图：seg8 使用的字符集
const chars = [...new Set(seg[7].split(''))].sort().join('');
console.log('\nseg8 字符集(' + chars.length + '):', chars);

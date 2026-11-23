const fs = require('node:fs');
const path = require('node:path');
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'consts', 'scripting_mnsv2.rows.json'), 'utf8'));
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'consts', 'scripting_mnsv2.d.json'), 'utf8'));
const CALL = 24;
const byArgc = new Map();
rows.forEach((r, pc) => {
  if (r[0] !== CALL) return;
  const argc = r[1] === 6 ? d[r[2]] : `kind${r[1]}:${r[2]}`;
  const k = String(argc);
  if (!byArgc.has(k)) byArgc.set(k, []);
  byArgc.get(k).push(pc);
});
for (const [k, v] of [...byArgc.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log(`argc=${k.padEnd(8)} sites=${String(v.length).padStart(2)}  pcs=${v.slice(0, 12).join(',')}`);
}
// 找所有引用 "seccallback" 的拼装链（含 prefix 归并后的）
const chainPcs = new Set();
for (let pc = 0; pc < rows.length; pc++) {
  const r = rows[pc];
  if (r[0] !== 8) continue;
  chainPcs.add(pc);
}
let best = [];
for (let pc = 0; pc < rows.length; pc++) {
  if (rows[pc][0] !== 8) continue;
  // 收集以 pc 结尾的链
  let start = pc;
  while (start > 0 && rows[start - 1][0] === 8) start--;
  let acc = '';
  let ok = true;
  for (let k = start; k <= pc; k++) {
    const r = rows[k];
    if (r[1] === 6) acc = String(d[r[2]]);
    else if (r[1] !== 1) { ok = false; break; }
    if (r[3] !== 6) { ok = false; break; }
    acc += String(d[r[4]]);
  }
  if (ok && acc.endsWith('seccallback')) {
    best.push({ start, end: pc });
    // 归并同一链
    pc = pc; // 继续
  }
}
// 去重：同一链只留最后一个 end
const uniq = [];
for (const b of best) {
  if (!uniq.some(u => u.start === b.start)) uniq.push(b);
}
console.log('\n拼出以 seccallback 结尾的链:', JSON.stringify(uniq));
for (const u of uniq) {
  console.log('  链', u.start, '..', u.end, '后一条指令:', u.end + 1, JSON.stringify(rows[u.end + 1]), '| +2:', JSON.stringify(rows[u.end + 2]), '| +3:', JSON.stringify(rows[u.end + 3]));
}

// vmp_an.mjs —— 解析 _$f8 操作码表 + 打印指定 ip 区间的事件
import { readFileSync } from 'node:fs';

const line = readFileSync('artifacts/v014_inject.js', 'utf8').split('\n')[282];
const start = line.indexOf('case 1:j.push(_$fw);break;');
const endMark = 'case 759:j.push(_$fu);break;';
const end = line.indexOf(endMark) + endMark.length;
if (start < 0 || end < endMark.length) throw new Error('case 区间未找到');
const region = line.slice(start, end);

const cases = new Map();
{
  const re = /case (\d+):/g;
  const marks = [];
  let m;
  while ((m = re.exec(region))) marks.push([Number(m[1]), m.index, m.index + m[0].length]);
  for (let i = 0; i < marks.length; i++) {
    const [num, , bodyStart] = marks[i];
    const bodyEnd = i + 1 < marks.length ? marks[i + 1][1] : region.length;
    cases.set(num, region.slice(bodyStart, bodyEnd).replace(/break;$/, '').trim());
  }
}
process.stdout.write(`已解析操作码 ${cases.size} 个\n`);

const data = JSON.parse(readFileSync('out/vmp_events.json', 'utf8'));
const table = JSON.parse(readFileSync('captures/table_1r5gx.json', 'utf8'));
const keyOf = (i) => {
  try { return table[163 + i]; } catch { return '?'; }
};
const lo = Number(process.argv[2] ?? 2609);
const hi = Number(process.argv[3] ?? 3900);
const showAll = process.argv.includes('--all');

for (const e of data.events) {
  if (e.t === 'op') {
    if (e.ip < lo || e.ip > hi) continue;
    const code = cases.get(e.op) ?? '??';
    const nx = e.nx ? e.nx.filter((v) => v !== undefined) : [];
    let extra = '';
    if ([32, 53, 37, 88, 92].includes(e.op) && nx.length) extra = `  <str:${keyOf(nx[0])}>`;
    process.stdout.write(
      `ip=${String(e.ip).padEnd(5)} op=${String(e.op).padStart(4)} | ${code.padEnd(58)} | ${(e.st ?? []).join(' , ')}${extra}\n`,
    );
  } else if (e.ip >= lo && e.ip <= hi) {
    process.stdout.write(`  >>> ${e.t.toUpperCase()} ${JSON.stringify(e)}\n`);
  }
}

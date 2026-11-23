#!/usr/bin/env node
/**
 * mns_compare.mjs — 对比 mns0201_ / mns0301_ 两代实体产物的版式，并检查"前缀是否写死在程序里"
 *
 *   node offline/vmprobe/mns_compare.mjs
 */
import fs from 'node:fs';

const ROOT = 'D:/ds_work/js_reverse_projects/xhs_homefeed';
const ALPHA = 'ZmserbBoHQtNP+wOcza/LpngG8yJq42KWYj0DSfdikx3VT16IlUAFM97hECvuRX5';

function xD(t) { // 站点自定义字母表 base64
  const o = []; let b = 0, bt = 0;
  for (const c of t) { const v = ALPHA.indexOf(c); if (v < 0) continue; b = (b << 6) | v; bt += 6; if (bt >= 8) { bt -= 8; o.push((b >> bt) & 255); } }
  return Buffer.from(o).toString('utf8');
}
function envelope(label, x3) {
  const i = x3.indexOf('_');
  const prefix = x3.slice(0, i), body = x3.slice(i + 1);
  const padded = /=+$/.test(body);
  const bytes = Buffer.from(body, 'base64').length;
  return { label, total: x3.length, prefix, prefixLen: prefix.length, bodyLen: body.length, padded, bytes, mod16: bytes % 16, head: body.slice(0, 24) };
}

// 1) 站点实际被接受的那份
const req = JSON.parse(fs.readFileSync(ROOT + '/samples/homefeed_request_248.json', 'utf8'));
const xs = (req.headers || {})['x-s'] || '';
const gen = JSON.parse(xD(xs.slice(4)));
const rows = [envelope('page(accepted,200)', gen.x3)];

// 2) 本仓库另一代实体（signer/mns_code.js）产出的那份
try { rows.push(envelope('signer(mns_code.js,406)', fs.readFileSync(ROOT + '/signer/out_x3.txt', 'utf8').trim())); } catch (e) {}
for (const r of rows) console.log(JSON.stringify(r));

// 3) 前缀是否写死在程序里：查 mns_code.js 是否含 0201/mns0201 字面量
const code = fs.readFileSync(ROOT + '/signer/mns_code.js', 'utf8');
const probes = ['mns0201', 'mns0301', '0201', '0301', 'mns0', '"mns"', "\\u006dns"];
console.log('\n# mns_code.js 字面量检索');
for (const p of probes) {
  const i = code.indexOf(p);
  console.log(String(p).padEnd(10), i >= 0 ? 'FOUND @' + i + ' :: ' + JSON.stringify(code.slice(Math.max(0, i - 40), i + 40)) : 'absent');
}

// 4) mnsv2 payload 里 '0301' 是否可被单字符常量拼出来（d 表含 0/1/2/3/9）
const pay = JSON.parse(fs.readFileSync(ROOT + '/samples/sdk/scripting_mnsv2.json', 'utf8')).data.data;
const cs = pay.indexOf('Nami()(window,') + 'Nami()(window,'.length;
const cfg = JSON.parse(pay.slice(cs, pay.lastIndexOf(']});') + 2));
const strs = cfg.d.filter(v => typeof v === 'string');
const need = ['m', 'n', 's', '0', '1', '2', '3', '_'];
console.log('\n# mnsv2 payload d 表可用单字符常量');
console.log('需要:', need.join(''), '→', need.map(c => (strs.includes(c) ? c : '!MISSING:' + c)).join(''));
console.log('d 表里出现的数字字符:', strs.filter(c => /^[0-9]$/.test(c)).join(''));
console.log('d 表字符串总量:', strs.length, '｜单字符:', strs.filter(c => c.length === 1).length);

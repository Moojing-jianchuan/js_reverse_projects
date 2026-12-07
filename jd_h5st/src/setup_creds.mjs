// setup_creds.mjs —— 把前端导出的 creds_linux.txt 转成 signer 需要的 creds.json + storage.json
import { readFileSync, writeFileSync } from 'node:fs';

const raw = readFileSync('captures/creds_linux.txt', 'utf8');
const kv = {};
for (const line of raw.split('\n')) {
  const i = line.indexOf('=');
  if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}

const creds = {
  fp: kv.FP,
  token: kv.TOK,
  appId: 'b5216',
  ua: kv.UA,
  capturedAt: new Date().toISOString(),
};
writeFileSync('captures/creds.json', JSON.stringify(creds, null, 2) + '\n');

const storage = {
  _note: '由 setup_creds.mjs 从页面导出生成；WQ_dy2_tk_algo 决定 seg4 token 族别',
  fp: kv.FP,
  WQ_dy2_tk_algo: kv.ALGO,
  WQ_dy2_vk: kv.VK,
  WQ_gather_cv1: kv.CV1,
  '3AB9D23F7A4B3CSS': kv.EID,
};
writeFileSync('captures/storage.json', JSON.stringify(storage, null, 2) + '\n');

console.log('fp =', creds.fp);
console.log('ua =', creds.ua);
console.log('token =', String(creds.token).slice(0, 30) + '...  len=' + String(creds.token).length);
console.log('algo len =', String(kv.ALGO).length);
console.log('eid len =', String(kv.EID).length);

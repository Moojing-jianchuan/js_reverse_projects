// probe_06_container.cjs — 只读：对 3 份程序做容器解析并打印
const fs = require('node:fs');
const path = require('node:path');
const { parseContainer } = require('./lib/container.cjs');

const ROOT = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'signer', 'mns_code.js'), 'utf8');
const ANCHOR = "var __$c = '";
const a = src.indexOf(ANCHOR);
const start = a + ANCHOR.length;
const end = src.indexOf("'", start);
const embedded = src.slice(start, end);

const page = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));

const cases = { embedded_mns0201: embedded, page_bc_7558: page.bc, page_c_2466: page.c };
const res = {};
for (const [k, hex] of Object.entries(cases)) {
  const p = parseContainer(hex);
  res[k] = {
    ok: p.ok, reason: p.reason, totalBytes: p.totalBytes,
    magic: p.header.magicAscii, version: p.header.versionByte, xorKey: p.header.xorKey,
    code: p.code && { bytes: p.code.bytes, head32: p.code.head32 },
    consts: p.consts && { groupCount: p.consts.groupCount, values: p.consts.values.length, byteLen: p.consts.byteLen, tailBytes: p.consts.tailBytes, headValues: p.consts.values.slice(0, 20) },
  };
}
console.log(JSON.stringify(res, null, 2));

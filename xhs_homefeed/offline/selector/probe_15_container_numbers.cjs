// probe_15_container_numbers.cjs — 只读：打印三份程序的容器精确字段（供 patch_plan 引用）
const fs = require('node:fs');
const path = require('node:path');
const { parseContainer } = require('./lib/container.cjs');
const { readSource, locateProgram } = require('./lib/patch.cjs');

const ROOT = path.join(__dirname, '..', '..');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const loc = locateProgram(readSource().src);

for (const [k, h] of [['embedded', loc.hex], ['page.bc', st.bc], ['page.c', st.c]]) {
  const p = parseContainer(h);
  console.log(k, JSON.stringify({
    totalHex: p.totalHex, totalBytes: p.totalBytes,
    codeLenField: p.header.codeLenField, codeBytes: p.code.bytes, codeHexEnd: p.code.hexEnd,
    groupCount: p.consts.groupCount, constValues: p.consts.values.length,
    constsBytes: p.consts.byteLen, tailBytes: p.consts.tailBytes, xorKey: p.header.xorKey,
    version: p.header.versionByte,
  }));
}

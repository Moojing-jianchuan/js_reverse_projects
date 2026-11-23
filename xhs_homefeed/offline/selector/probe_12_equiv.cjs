// probe_12_equiv.cjs — 只读：逐字节比较 原文 / literal 模式 / global 模式（全部冻结随机源）
const fs = require('node:fs');
const path = require('node:path');
const { makeWindow } = require('./lib/env.cjs');
const { readSource, locateProgram, buildPatched, verifyPatch } = require('./lib/patch.cjs');
const { loadExternal, ORIGINAL_HEX } = require('./load_external.cjs');

const ROOT = path.join(__dirname, '..', '..');
const { src } = readSource();
const loc = locateProgram(src);
const SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';

function raw(text, freeze = true) {
  const { window: w } = makeWindow({ freeze });
  let thrown = null;
  try { w.eval(text); } catch (e) { thrown = String(e && e.message || e); }
  let out = null;
  if (typeof w.mnsv2 === 'function') { try { out = String(w.mnsv2(SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c')); } catch (e) { out = 'ERR ' + e.message; } }
  return { out, thrown };
}

const lit = buildPatched(src, { mode: 'literal', externalHex: ORIGINAL_HEX() }).patched;
const litProof = verifyPatch(src, lit, { mode: 'literal', externalHex: ORIGINAL_HEX() });
const glb = buildPatched(src, { mode: 'global' }).patched;

const r1 = raw(src), r2 = raw(src);
const r3 = raw(lit), r4 = raw(lit);
const viaApi1 = (() => { try { return loadExternal(ORIGINAL_HEX(), { freeze: true, mode: 'literal' }).mnsv2(); } catch (e) { return 'ERR ' + e.reason; } })();
const viaApi2 = (() => { try { return loadExternal(ORIGINAL_HEX(), { freeze: true, mode: 'global' }).mnsv2(); } catch (e) { return 'ERR ' + e.reason; } })();

console.log(JSON.stringify({
  literalTextEqualsSource: lit === src,
  literalProof: litProof,
  raw1: r1.out && r1.out.slice(0, 26), raw2: r2.out && r2.out.slice(0, 26), rawStable: r1.out === r2.out,
  lit1: r3.out && r3.out.slice(0, 26), lit2: r4.out && r4.out.slice(0, 26), litStable: r3.out === r4.out,
  rawEqualsLit: r1.out === r3.out,
  apiLiteral: viaApi1.slice(0, 26), apiGlobal: viaApi2.slice(0, 26),
  apiLiteralEqualsRaw: viaApi1 === r1.out,
  apiGlobalEqualsRaw: viaApi2 === r1.out,
}, null, 2));

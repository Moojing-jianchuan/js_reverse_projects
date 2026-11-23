/**
 * run.mjs — 一条命令复跑 S2 的两个用例（以及回归等价性证据）
 *   node offline/selector/run.mjs
 *
 * 用例 A（回归基线）：喂安装器自带程序 → 必须仍是 mns0201_…，长度 132/136
 *   A0  原文（完全不改造）+ 自带程序        → 参考输出
 *   A1  改造副本 + 外部喂入自带程序          → 必须与 A0 逐字节相同（冻结随机源/时钟后）
 * 用例 B（外部程序）：喂页面 __bc(7558) / __c(2466)
 *   → 要么成功装载，要么抛 EXTERNAL_PROGRAM_REJECTED:<原因>（并打印拒绝步骤与 env 槽位差分）
 */
'use strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.join(__dirname, '..', '..');
const { loadExternal, loadEmbedded, ORIGINAL_HEX, inspect, envContract, PLACEHOLDER } = require('./load_external.cjs');
const { readSource, locateProgram, buildPatched, verifyPatch } = require('./lib/patch.cjs');
const { makeWindow } = require('./lib/env.cjs');
const { parseContainer } = require('./lib/container.cjs');

const OUTDIR = path.join(__dirname, 'out');
fs.mkdirSync(OUTDIR, { recursive: true });

const page = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const SRC_PAGE_C = page.c, SRC_PAGE_BC = page.bc;
const report = { when: new Date().toISOString(), cases: {} };

// ── 0) 装载点证据 ───────────────────────────────────────────────────────────
const srcRead = readSource();
const src = srcRead.src;
const loc = locateProgram(src);
const containerEmbedded = parseContainer(loc.hex);
report.loadPoint = {
  file: path.join('signer', 'mns_code.js'),
  bytes: Buffer.byteLength(src), chars: src.length,
  installerAssignAt: src.indexOf('glb[_0xe762c0(0x73)]'),
  programDeclAt: loc.declAt,
  programHexStart: loc.hexStart,
  programHexEnd: loc.hexEnd,
  programHexLen: loc.hex.length,
  programBytes: loc.hex.length / 2,
  callSiteAt: loc.callAt,
  callSiteHead: src.slice(loc.callAt, loc.callAt + 46),
  container: { magic: containerEmbedded.header.magicAscii, version: containerEmbedded.header.versionByte, xorKey: containerEmbedded.header.xorKey, codeBytes: containerEmbedded.code.bytes, constGroups: containerEmbedded.consts.groupCount, constValues: containerEmbedded.consts.values.length, tailBytes: containerEmbedded.consts.tailBytes },
  patchProof: verifyPatch(src, buildPatched(src, { mode: 'literal', externalHex: ORIGINAL_HEX() }).patched, { mode: 'literal', externalHex: ORIGINAL_HEX() }),
};

// ── A0) 原文（不改造），冻结随机源 ──────────────────────────────────────────
function runRawFrozen() {
  const { window: w } = makeWindow({ freeze: true });
  let thrown = null;
  try { w.eval(src); } catch (e) { thrown = String(e && e.message || e); }
  let out = null;
  if (typeof w.mnsv2 === 'function') { try { out = String(w.mnsv2(require('./load_external.cjs').DEFAULT_SIGN, 'b59db743d13851dd0ee28e72cc8c936f', '6cb167ba87e1a756420d916fc234803c')); } catch (e) { out = 'ERR ' + e.message; } }
  return { out, thrown };
}

const a0 = runRawFrozen();
report.cases.A0_original_frozen = { out: a0.out, len: a0.out ? a0.out.length : null, head: a0.out ? a0.out.slice(0, 24) : null, thrown: a0.thrown };

// ── A1) 改造副本（literal 模式，不加任何观测/包装）+ 外部喂入自带程序 ───────────
//      须与 A0 逐字节相同（这才是"不改变原有语义"的行为级证据）
let a1, a1b, a1c;
try {
  const r = loadExternal(ORIGINAL_HEX(), { freeze: true, mode: 'literal' });
  const out = r.mnsv2();                                          // 只调一次（每次调用推进随机源）
  a1 = {
    ok: true, out, len: out.length, head: out.slice(0, 24),
    prefixOk: out.startsWith('mns0201_'),
    lenOk: out.length === 132 || out.length === 136,
    identicalToA0: out === a0.out,
    antiFallback: r.meta.antiFallback,
    globalsAdded: r.meta.globalsAdded.length,
    patchProof: r.meta.patchProof,
  };
} catch (e) { a1 = { ok: false, code: e.code, reason: e.reason, stage: e.diag && e.diag.stage }; }
report.cases.A1_patched_literal_embedded = a1;

// ── A1b) 对照 1：global 模式（多挂一个窗口全局） ─────────────────────────────
try {
  const r = loadExternal(ORIGINAL_HEX(), { freeze: true, mode: 'global' });
  const out = r.mnsv2();
  a1b = { ok: true, out, len: out.length, head: out.slice(0, 24), prefixOk: out.startsWith('mns0201_'), identicalToA0: out === a0.out, note: 'global 模式多挂 window.__MNS_EXT_PROGRAM__ → 程序的 window 面枚举随之变化' };
} catch (e) { a1b = { ok: false, code: e.code, reason: e.reason }; }
report.cases.A1b_patched_global_embedded = a1b;

// ── A1c) 对照 2：literal 模式 + env 数组套透明 Proxy（诊断用） ────────────────
try {
  const r = loadExternal(ORIGINAL_HEX(), { freeze: true, mode: 'literal', observeEnv: true });
  const out = r.mnsv2();
  a1c = { ok: true, out, len: out.length, head: out.slice(0, 24), prefixOk: out.startsWith('mns0201_'), identicalToA0: out === a0.out, note: 'env 数组被 Proxy 包一层 → 程序对 env 的自身读取（identity/枚举）随之变化', slotsRead: r.meta.envObs.slotsRead };
} catch (e) { a1c = { ok: false, code: e.code, reason: e.reason }; }
report.cases.A1c_literal_wrappedenv_embedded = a1c;

// ── A2) δ: 自带程序的 env 槽位并集（多跑几次，覆盖随机分支） ─────────────────
function slotUnion(hex, runs = 6) {
  const union = new Map();
  const perRun = [];
  for (let i = 0; i < runs; i++) {
    try {
      const r = loadExternal(hex, { observeEnv: true });
      perRun.push(r.meta.envObs.slotsRead);
      for (const [k, v] of Object.entries(r.meta.envObs.bySlot)) {
        const e = union.get(Number(k)) || { reads: 0, types: new Set() };
        e.reads += v.reads; v.types.forEach((t) => e.types.add(t));
        union.set(Number(k), e);
      }
    } catch (e) { perRun.push({ error: e.reason }); }
  }
  return {
    runs: perRun,
    union: [...union.entries()].sort((a, b) => a[0] - b[0]).map(([slot, v]) => ({ slot, reads: v.reads, types: [...v.types] })),
  };
}
report.cases.A2_embedded_env_slots = slotUnion(ORIGINAL_HEX(), 6);

// ── 0b) env 槽位契约表（从调用点源码读出 + 窗口内 typeof） ───────────────────
const { window: wc } = makeWindow({});
report.envContract = envContract(wc);

// ── B) 外部程序两例 ────────────────────────────────────────────────────────
function externalCase(name, hex, extra = {}) {
  const ins = inspect(hex);
  const c = ins.container;
  const rec = {
    input: { name, hexLen: hex.length, bytes: hex.length / 2 },
    static: { accepted: ins.accepted, reason: ins.reason, steps: ins.steps, container: c && c.ok ? { magic: c.header.magicAscii, version: c.header.versionByte, xorKey: c.header.xorKey, codeBytes: c.code.bytes, constGroups: c.consts.groupCount, constValues: c.consts.values.length, tailBytes: c.consts.tailBytes } : null },
  };
  try {
    const r = loadExternal(hex, { observeEnv: true, envOverrides: extra.envOverrides });
    let out = null; try { out = r.mnsv2(); } catch (e) { out = 'ERR ' + e.message; }
    rec.result = { ok: true, out: String(out).slice(0, 40), outLen: String(out).length, prefix: String(out).slice(0, 8) };
    rec.envObserved = { slotsRead: r.meta.envObs.slotsRead, bySlot: r.meta.envObs.bySlot };
  } catch (e) {
    rec.result = {
      ok: false, code: e.code || 'ERROR', reason: e.reason, stage: e.diag && e.diag.stage,
      errorMessage: e.diag && e.diag.errorMessage,
      antiFallback: e.diag && e.diag.antiFallback,
      globalsAdded: e.diag && e.diag.globalsAdded,
      lastEnvReads: e.diag && e.diag.envObs ? e.diag.envObs.events.slice(-3) : null,
    };
    rec.envObserved = e.diag && e.diag.envObs ? { slotsRead: e.diag.envObs.slotsRead, bySlot: e.diag.envObs.bySlot } : null;
  }
  return rec;
}
report.cases.B1_page_bc_7558 = externalCase('page.__bc(7558)', SRC_PAGE_BC);
report.cases.B2_page_c_2466 = externalCase('page.__c(2466)', SRC_PAGE_C);

// ── B3) 槽位对齐尝试：把 mns 槽 5 换成构造器桩 ──────────────────────────────
report.cases.B3_page_bc_slot5_ctorfied = externalCase('page.__bc(7558) + slot5:=ctor-stub', SRC_PAGE_BC, { envOverrides: { 5: 'js:(function MNS_STUB_CTOR(){ this.__stub = 1; })' } });

// ── C) 负向对照：证明拒绝阶梯（输入形态 / 头字段 / 段越界）确实会报出来 ─────────
function rejectCase(name, hex) {
  try {
    loadExternal(hex);
    return { name, ok: true, note: '意外被接受' };
  } catch (e) {
    return { name, ok: false, code: e.code, reason: e.reason, stage: e.diag && e.diag.stage, steps: e.diag && e.diag.steps };
  }
}
report.cases.C1_odd_hex = rejectCase('奇数长度', SRC_PAGE_BC.slice(0, 1001));
report.cases.C2_bad_magic = rejectCase('篡改 magic', '00' + SRC_PAGE_BC.slice(2));
report.cases.C3_truncated = rejectCase('截断（code 段越界）', SRC_PAGE_BC.slice(0, 600));
report.cases.C4_garbage = rejectCase('非 hex', 'zzzz');

// ── 差分表 ───────────────────────────────────────────────────
const embSlots = new Set(report.cases.A2_embedded_env_slots.union.map((x) => x.slot));
const extSlots = new Set([].concat(...[report.cases.B1_page_bc_7558, report.cases.B2_page_c_2466].map((x) => (x.envObserved ? x.envObserved.slotsRead : []))));
report.envDiff = report.envContract.map((s) => ({
  slot: s.slot, binding: s.name || '<hole>', mnsTypeof: s.actual,
  readByEmbedded: embSlots.has(s.slot), readByExternal: extSlots.has(s.slot),
}));

// ── 打印 + 落盘 ────────────────────────────────────────────────────────────
console.log(JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(OUTDIR, 'run.json'), JSON.stringify(report, null, 2));

const fail = [];
if (!(a1 && a1.ok && a1.prefixOk && a1.lenOk)) fail.push('用例 A（回归）未通过');
if (a1 && a1.ok && !a1.identicalToA0) fail.push('用例 A（语义等价）输出与原文不一致');
if (!report.cases.B1_page_bc_7558.result || (report.cases.B1_page_bc_7558.result.ok !== true && !String(report.cases.B1_page_bc_7558.result.code || '').startsWith('EXTERNAL_PROGRAM_REJECTED'))) fail.push('用例 B1 既未成功也未明确拒绝');
if (!report.cases.B2_page_c_2466.result || (report.cases.B2_page_c_2466.result.ok !== true && !String(report.cases.B2_page_c_2466.result.code || '').startsWith('EXTERNAL_PROGRAM_REJECTED'))) fail.push('用例 B2 既未成功也未明确拒绝');
console.log(fail.length ? 'FAIL: ' + fail.join(' | ') : 'PASS: A(回归+等价) / B(外部程序=明确接受或明确拒绝)');
process.exitCode = fail.length ? 1 : 0;

/**
 * load_external.cjs — 让 signer/mns_code.js 这份 mns 安装器接受「外部程序缓冲」
 *
 * 核心手法（不改原文件一个字节）：
 *   1. 定位安装器自带的程序字面量 `var __$c = '<233082 hex>';`
 *   2. 生成改造副本，把该字面量**连同两侧引号**替换成标识符 `__MNS_EXT_PROGRAM__`
 *      → `var __$c = __MNS_EXT_PROGRAM__;`
 *   3. eval 前在窗口上预置 `window.__MNS_EXT_PROGRAM__ = <外部 hex>`
 *   4. eval 改造副本 → `glb['_AUuXfEG27Xa3x'](__$c, [ …env… ])` 就把外部缓冲交给安装器了
 *
 * 为什么不改变原有语义（见 transform-validation.md 第 2 级：行为相同）：
 *   - 原代码里 `__$c` 只被读取一次（调用点），值是一个**原始字符串**；
 *     替换后 `__$c` 仍绑到一个原始字符串，读取点、读取次数、作用域链、声明提升位置都没有变化。
 *   - 除了这一段，改造副本的其余字节与原文逐字相同（`verifyPatch().restoredEqualsSource === true`）。
 *   - 证据：喂回「安装器自带程序」时，改造副本与原文在冻结随机源后输出**逐字节相同**（run.mjs 用例 A0/A1）。
 *   - 未做任何 Proxy 拦截 `glb[...]`：安装器/解释器本身完全按原样执行。
 *
 * 接口：
 *   const { loadExternal, loadEmbedded, ORIGINAL_HEX, inspect, diagnose } = require('./load_external.cjs');
 *   const { mnsv2 } = loadExternal(hexProgram);
 *   const x3 = mnsv2(signString, x5, pathMd5);
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { readSource, locateProgram, buildPatched, verifyPatch, PLACEHOLDER } = require('./lib/patch.cjs');
const { makeWindow } = require('./lib/env.cjs');
const { parseContainer } = require('./lib/container.cjs');

const DEFAULT_SIGN = '/api/sns/web/v1/homefeed{"cursor_score":"","num":43,"refresh_type":1,"note_index":22,"unread_begin_note_id":"","unread_end_note_id":"","unread_note_count":0,"category":"homefeed.fashion_v3","search_key":"","need_num":18,"image_formats":["jpg","webp","avif"],"need_filter_image":false}';
const DEFAULT_X5 = 'b59db743d13851dd0ee28e72cc8c936f';
const DEFAULT_PM = '6cb167ba87e1a756420d916fc234803c';

// ── 源码与内嵌程序（每次调用都从磁盘重读，缓存在本模块内） ───────────────────────
let _cache = null;
function source() {
  if (_cache) return _cache;
  const { file, src } = readSource();
  const loc = locateProgram(src);
  _cache = { file, src, loc, ORIGINAL_HEX: loc.hex };
  return _cache;
}
const ORIGINAL_HEX = () => source().ORIGINAL_HEX;

// ── 拒绝错误 ────────────────────────────────────────────────────────────────
class ExternalProgramRejected extends Error {
  constructor(reason, diag = {}) {
    super('EXTERNAL_PROGRAM_REJECTED:' + reason);
    this.name = 'ExternalProgramRejected';
    this.code = 'EXTERNAL_PROGRAM_REJECTED';
    this.reason = reason;
    this.diag = diag;
  }
}

// ── env 槽位契约（从调用点源码读出，槽位号 = 数组下标） ────────────────────────
function envContract(w) {
  const { loc } = source();
  const callText = loc.callText;
  const arrStart = loc.envArrayAt - loc.callAt;                 // '[' 在 callText 里的相对位置
  if (callText[arrStart] !== '[') throw new Error('envContract: 调用点第二实参不是数组字面量');
  let depth = 0, end = -1;
  for (let i = arrStart; i < callText.length; i++) {
    if (callText[i] === '[') depth++;
    else if (callText[i] === ']') { depth--; if (depth === 0) { end = i; break; } }
  }
  const arraySrc = callText.slice(arrStart, end + 1);
  // 顶层逗号切分
  const parts = [];
  let d = 0, cur = '';
  for (const ch of arraySrc.slice(1, -1)) {
    if (ch === '[' || ch === '(' || ch === '{') d++;
    if (ch === ']' || ch === ')' || ch === '}') d--;
    if (ch === ',' && d === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((expr, slot) => {
    const t = expr.trim();
    if (t === '') return { slot, expr: '<hole>', name: null, actual: 'undefined' };
    const m = /^typeof\s+([A-Za-z_$][\w$]*)\s*!==\s*"undefined"\s*\?\s*([A-Za-z_$][\w$]*)\s*:\s*undefined$/.exec(t);
    const name = m ? m[1] : null;
    let actual = 'n/a';
    if (name) { try { actual = w.eval('typeof ' + name); } catch (e) { actual = 'throw:' + e.message; } }
    return { slot, expr: t.length > 60 ? t.slice(0, 57) + '…' : t, name, actual };
  });
}

// ── 静态检查（步骤 0/1） ────────────────────────────────────────────────────
function inspect(hex) {
  const steps = [];
  const push = (step, ok, detail) => steps.push({ step, ok, detail });

  if (typeof hex !== 'string') { push('0.input', false, `typeof=${typeof hex}`); return { accepted: false, reason: 'input_not_a_string', steps, container: null }; }
  if (hex.length === 0) { push('0.input', false, 'empty_string'); return { accepted: false, reason: 'input_empty', steps, container: null }; }
  if (hex.length % 2 !== 0) { push('0.input', false, `odd_hex_length=${hex.length}`); return { accepted: false, reason: `input_odd_hex_length(${hex.length})`, steps, container: null }; }
  if (!/^[0-9a-fA-F]+$/.test(hex)) { push('0.input', false, 'non_hex_chars'); return { accepted: false, reason: 'input_non_hex_chars', steps, container: null }; }
  push('0.input', true, `hexLen=${hex.length} bytes=${hex.length / 2}`);

  const c = parseContainer(hex.toLowerCase());
  if (!c.ok) {
    push('1.container', false, c.reason);
    return { accepted: false, reason: `container:${c.reason}`, steps, container: c };
  }
  push('1.magic', true, `"${c.header.magicAscii}" (${c.header.magicHex})`);
  push('1.header', true, `version=${c.header.versionByte} xorKey=0x${c.header.xorKey.toString(16)} codeBytes=${c.code.bytes} constGroups=${c.consts.groupCount} constValues=${c.consts.values.length} tailBytes=${c.consts.tailBytes}`);
  return { accepted: true, reason: null, steps, container: c };
}

// ── 一次装载 ────────────────────────────────────────────────────────────────
/**
 * @param {string} hexProgram 外部程序（VTKBBQFM 容器的 hex，区分大小写不敏感）
 * @param {{observeEnv?:boolean, envOverrides?:object, freeze?:boolean, seeds?:object, skipStaticCheck?:boolean}} opts
 */
function loadExternal(hexProgram, opts = {}) {
  const { src, loc } = source();
  const info = inspect(hexProgram);
  if (!info.accepted && !opts.skipStaticCheck) {
    throw new ExternalProgramRejected(info.reason, { stage: 'static', steps: info.steps, container: info.container });
  }
  const hex = String(hexProgram);

  const wantObserve = !!opts.observeEnv || !!opts.envOverrides;
  const mode = opts.mode || 'literal';
  const { patched } = buildPatched(src, { mode, externalHex: hex, wrapEnv: wantObserve });
  const patchProof = verifyPatch(src, patched, { mode, externalHex: hex, wrapEnv: wantObserve });

  const { window: w, obs, jsdomFrom } = makeWindow({ seeds: opts.seeds, observeEnv: wantObserve, envOverrides: opts.envOverrides, freeze: opts.freeze });

  const before = new Set(Object.getOwnPropertyNames(w));
  if (mode === 'global') w[PLACEHOLDER] = hex;   // literal 模式不往窗口上加任何东西

  let thrown = null;
  const t0 = Date.now();
  try { w.eval(patched); } catch (e) { thrown = e; }
  const ms = Date.now() - t0;

  const added = Object.getOwnPropertyNames(w).filter((k) => !before.has(k));
  const readBack = (name) => { try { return w.eval('typeof ' + name + ' === "undefined" ? null : ' + name); } catch (e) { return null; } };

  const diag = {
    stage: null,
    errorName: thrown && thrown.name,
    errorMessage: thrown && String(thrown.message),
    jsdomFrom,
    patchProof,
    patch: { literalHexLen: loc.hex.length, patchedLen: patched.length, wrapEnv: wantObserve },
    program: { hexLen: hex.length, bytes: hex.length / 2, container: info.container && {
      magic: info.container.header.magicAscii, version: info.container.header.versionByte, xorKey: info.container.header.xorKey,
      codeBytes: info.container.code && info.container.code.bytes, constGroups: info.container.consts && info.container.consts.groupCount,
      constValues: info.container.consts && info.container.consts.values.length, tailBytes: info.container.consts && info.container.consts.tailBytes,
    } },
    antiFallback: { dollarC_equals_input: readBack('__$c') === hex, bc_equals_input: readBack('__bc') === hex, dollarC_len: readBack('__$c') ? readBack('__$c').length : null, bc_len: readBack('__bc') ? readBack('__bc').length : null },
    globalsAdded: added.map((k) => `${k}:${typeof w[k]}`),
    envObs: obs ? {
      events: obs.events,
      slotsRead: [...new Set(obs.events.map((e) => e.slot))].sort((a, b) => a - b),
      bySlot: Object.fromEntries(Object.entries(obs.bySlot).map(([k, v]) => [k, { reads: v.reads, types: v.types }])),
      scopeGets: [...new Set(obs.scopeGets)],
      slotsWrittenByVm: obs.sets,
    } : null,
    ms,
  };

  // 步骤 2：解释器/编译器阶段
  if (thrown) {
    const msg = String(thrown.message || thrown);
    diag.stage = '2.interpreter';
    let reason;
    if (/^err:d93135:/.test(msg)) reason = 'header_magic_rejected(' + JSON.stringify(msg.slice('err:d93135:'.length)) + ')';
    else if (/^err-209e10:/.test(msg)) reason = 'installer_state_violation(' + msg.slice('err-209e10:'.length).trim() + ')';
    else reason = 'runtime_error(' + thrown.name + ': ' + msg.slice(0, 160) + ')';
    throw new ExternalProgramRejected(reason, diag);
  }

  // 步骤 2.5：防静默回落
  if (!diag.antiFallback.bc_equals_input) {
    diag.stage = '2.5.anti_fallback';
    throw new ExternalProgramRejected(`fallback_detected(window.__bc=${diag.antiFallback.bc_len} != input ${hex.length})`, diag);
  }

  // 步骤 3：注册检查
  let typeM;
  try { typeM = w.eval('typeof mnsv2'); } catch (e) { typeM = 'ERR:' + e.message; }
  diag.mnsv2Type = typeM;
  if (typeM !== 'function') {
    diag.stage = '3.registration';
    throw new ExternalProgramRejected(`no_mnsv2_registered(typeof mnsv2=${typeM})`, diag);
  }

  const mnsv2 = (...args) => {
    const [sign = DEFAULT_SIGN, x5 = DEFAULT_X5, pm = DEFAULT_PM] = args;
    return String(w.mnsv2(sign, x5, pm));
  };
  return { mnsv2, window: w, meta: diag };
}

// ── 便捷：喂安装器自带程序（回归基线） ────────────────────────────────────────
function loadEmbedded(opts = {}) { return loadExternal(ORIGINAL_HEX(), opts); }

// ── 诊断：不抛异常，返回结构化结论（内部再做一次带 env 观测的装载） ─────────────
function diagnose(hexProgram, opts = {}) {
  const out = { input: { hexLen: typeof hexProgram === 'string' ? hexProgram.length : null }, static: inspect(hexProgram), run: null, observed: null, diff: null };
  try {
    const r = loadExternal(hexProgram, { ...opts });
    out.run = { ok: true, mnsv2Type: 'function', sample: r.meta && null };
    out.observed = r.meta && r.meta.envObs;
  } catch (e) {
    out.run = { ok: false, code: e.code || 'ERROR', reason: e.reason || e.message, diag: e.diag ? {
      stage: e.diag.stage, errorName: e.diag.errorName, errorMessage: e.diag.errorMessage,
      antiFallback: e.diag.antiFallback, globalsAdded: e.diag.globalsAdded, program: e.diag.program,
    } : null };
    out.observed = e.diag && e.diag.envObs ? { slotsRead: e.diag.envObs.slotsRead, bySlot: e.diag.envObs.bySlot } : null;
  }
  // 用带 env 观测的方式重跑一次，拿到槽位读取序列（可能失败，失败信息也记录）
  try {
    const r2 = loadExternal(hexProgram, { ...opts, observeEnv: true });
    out.observed = r2.meta.envObs;
  } catch (e) {
    if (e.diag && e.diag.envObs) {
      out.observed = { slotsRead: e.diag.envObs.slotsRead, bySlot: e.diag.envObs.bySlot, failAfterEvents: e.diag.envObs.events.slice(-4) };
    }
  }
  return out;
}

// ── CLI ────────────────────────────────────────────────────────────────────
if (require.main === module) {
  const arg = process.argv[2] || '--embedded';
  const ROOT = path.join(__dirname, '..', '..');
  let hex = null, label = null;
  if (arg === '--embedded') { hex = ORIGINAL_HEX(); label = 'embedded'; }
  else if (arg === '--page-bc') { hex = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8')).bc; label = 'page.bc'; }
  else if (arg === '--page-c') { hex = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8')).c; label = 'page.c'; }
  else { hex = fs.readFileSync(arg, 'utf8').trim(); label = arg; }
  try {
    const { mnsv2, meta } = loadExternal(hex, { observeEnv: true });
    const out = mnsv2();                                          // 只调一次：每次调用都会推进随机源
    console.log(JSON.stringify({ label, ok: true, out, outLen: out.length, slotsRead: meta.envObs.slotsRead }, null, 2));
  } catch (e) {
    console.log(JSON.stringify({ label, ok: false, code: e.code, reason: e.reason, stage: e.diag && e.diag.stage, errorMessage: e.diag && e.diag.errorMessage, slotsRead: e.diag && e.diag.envObs && e.diag.envObs.slotsRead, globalsAdded: e.diag && e.diag.globalsAdded }, null, 2));
  }
}

module.exports = { loadExternal, loadEmbedded, ORIGINAL_HEX, inspect, diagnose, envContract, ExternalProgramRejected, DEFAULT_SIGN, DEFAULT_X5, DEFAULT_PM, PLACEHOLDER };

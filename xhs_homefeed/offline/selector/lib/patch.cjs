// lib/patch.cjs — 程序字面量定位 + 两条不改语义的置换路径
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');           // …/xhs_homefeed
const MNS_CODE = path.join(ROOT, 'signer', 'mns_code.js');

const DECL_ANCHOR = 'var __$c = ' + "'";                        // 安装器自带程序的声明锚点（含空格，逐字节匹配）
const PLACEHOLDER = '__MNS_EXT_PROGRAM__';                      // global 模式用的同名全局
const CALL_ANCHOR = "glb['_AUuXfEG27Xa3x'](__$c,";             // 安装器调用点

function readSource(file = MNS_CODE) { return { file, src: fs.readFileSync(file, 'utf8') }; }

/** 定位安装器自带程序字面量（唯一一处 233082 字符的 hex 字面量） */
function locateProgram(src) {
  const declAt = src.indexOf(DECL_ANCHOR);
  if (declAt < 0) throw new Error("locateProgram: 未找到 `var __$c = '…'` 声明");
  const hexStart = declAt + DECL_ANCHOR.length;      // 字面量内容首字符（开引号之后）
  const hexEnd = src.indexOf("'", hexStart);         // 闭引号位置
  if (hexEnd < 0) throw new Error('locateProgram: 字面量未闭合');
  const hex = src.slice(hexStart, hexEnd);
  if (!/^[0-9a-f]+$/.test(hex)) throw new Error('locateProgram: 字面量不是纯小写 hex');
  const callAt = src.indexOf(CALL_ANCHOR, hexEnd);
  if (callAt < 0) throw new Error('locateProgram: 未找到安装器调用点');
  return {
    declAt, hexStart, hexEnd, hex,
    quoteOpen: hexStart - 1, quoteClose: hexEnd,
    afterDecl: src.slice(hexEnd, hexEnd + 3),
    callAt, callText: src.slice(callAt),
    envArrayAt: callAt + CALL_ANCHOR.length,          // 调用点 env 数组 '[' 的绝对偏移
  };
}

/**
 * 生成改造副本。两种模式都只动「程序字面量」这一处：
 *   mode:'literal'（默认，最高保真）—— 把字面量的**内容**换成外部 hex，引号/语句结构原样保留：
 *        `var __$c = '<原 hex>';` → `var __$c = '<外部 hex>';`
 *   mode:'global'（省内存 / 大程序）—— 去掉两侧引号，换成同名全局绑定：
 *        `var __$c = '<原 hex>';` → `var __$c = __MNS_EXT_PROGRAM__;`（eval 前预置该全局）
 * wrapEnv: 诊断用，把调用点 env 数组包一层 `__MNS_ENV_WRAP__( … )`（返回同数组的透明 Proxy）。
 */
function buildPatched(src, { mode = 'literal', externalHex = null, wrapEnv = false } = {}) {
  const loc = locateProgram(src);
  let patched;
  if (mode === 'literal') {
    if (!externalHex) throw new Error('buildPatched: literal 模式必须给 externalHex');
    patched = src.slice(0, loc.hexStart) + externalHex + src.slice(loc.hexEnd);
  } else if (mode === 'global') {
    patched = src.slice(0, loc.quoteOpen) + PLACEHOLDER + src.slice(loc.quoteClose + 1);
  } else {
    throw new Error('buildPatched: 未知 mode=' + mode);
  }

  if (wrapEnv) {
    const arrStart = patched.indexOf(CALL_ANCHOR) + CALL_ANCHOR.length;
    if (patched[arrStart] !== '[') throw new Error('buildPatched: 调用点第二实参不是数组字面量');
    let depth = 0, end = -1;
    for (let i = arrStart; i < patched.length; i++) {
      const c = patched[i];
      if (c === '[') depth++;
      else if (c === ']') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) throw new Error('buildPatched: 环境数组未闭合');
    patched = patched.slice(0, arrStart) + '__MNS_ENV_WRAP__(' + patched.slice(arrStart, end + 1) + ')' + patched.slice(end + 1);
  }
  return { patched, loc };
}

/** 置换等价性自检：还原后必须与原文逐字节相同，且原字面量已不在副本里 */
function verifyPatch(src, patched, { mode = 'literal', externalHex = null, wrapEnv = false } = {}) {
  const loc = locateProgram(src);
  let restored;
  if (mode === 'literal') restored = src.slice(0, loc.hexStart) + loc.hex + src.slice(loc.hexEnd);
  else {
    const at = patched.indexOf(PLACEHOLDER);
    restored = patched.slice(0, at) + "'" + loc.hex + "'" + patched.slice(at + PLACEHOLDER.length);
  }
  if (wrapEnv) restored = restored.replace('__MNS_ENV_WRAP__(', '').replace(/\}\)\)$/, '})');
  const checks = {
    mode,
    prefixIdentical: patched.slice(0, loc.hexStart - (mode === 'global' ? 1 : 0)) === src.slice(0, loc.hexStart - (mode === 'global' ? 1 : 0)),
    restoredEqualsSource: restored === src,
    originalLiteralAbsent: mode === 'literal' ? patched.indexOf(loc.hex) < 0 || loc.hex === externalHex : patched.indexOf(loc.hex) < 0,
    placeholderCount: mode === 'global' ? (patched.match(new RegExp(PLACEHOLDER, 'g')) || []).length : 0,
    externalLiteralPresent: mode === 'literal' ? patched.indexOf(externalHex) > 0 : null,
    wrapEnvApplied: wrapEnv ? patched.indexOf('__MNS_ENV_WRAP__(') > 0 : patched.indexOf('__MNS_ENV_WRAP__(') < 0,
    restoredLen: restored.length,
    sourceLen: src.length,
  };
  checks.ok = checks.restoredEqualsSource && checks.wrapEnvApplied && (mode === 'literal' ? checks.externalLiteralPresent : checks.placeholderCount === 1);
  return checks;
}

module.exports = { ROOT, MNS_CODE, DECL_ANCHOR, PLACEHOLDER, CALL_ANCHOR, readSource, locateProgram, buildPatched, verifyPatch };

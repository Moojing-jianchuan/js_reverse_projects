// lib/container.cjs — mns/ds 程序容器（VTKBBQFM）静态解析：纯只读、不执行程序
// 格式按 signer/mns_code.js 安装器自身解析顺序反推（源码偏移 54007 之后的头部 + 798..829 行）
'use strict';

const MAGIC = 'VTKBBQFM';

function isHex(s) { return typeof s === 'string' && s.length % 2 === 0 && /^[0-9a-fA-F]*$/.test(s); }
function byteAt(hex, byteOff) { return parseInt(hex.substr(byteOff * 2, 2), 16); }
function u32At(hex, byteOff) { return parseInt(hex.substr(byteOff * 2, 8), 16); }
function u16At(hex, byteOff) { return parseInt(hex.substr(byteOff * 2, 4), 16); }
function asciiAt(hex, byteOff, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(byteAt(hex, byteOff + i));
  return s;
}

// 变长整数（_0x36b043）：返回 [consumedBytes, value]
function varint(hex, byteOff) {
  const b0 = byteAt(hex, byteOff);
  if ((b0 >> 7) === 0) return [1, b0];
  if ((b0 & 0x06) === 0x02) return [2, ((b0 & 0x3f) << 8) + byteAt(hex, byteOff + 1)];
  if ((b0 >> 6) === 0x03) return [3, ((b0 & 0x3f) << 16) + (byteAt(hex, byteOff + 1) << 8) + byteAt(hex, byteOff + 2)];
  return [1, b0]; // 不可达形态，按 1 字节处理并标记
}

/**
 * 解析容器头 + 常量池分区。
 * 返回 { ok, reason, header, code, consts, ... }；不抛异常。
 */
function parseContainer(hex) {
  const out = { totalHex: hex.length, totalBytes: hex.length / 2, ok: false, reason: null, header: {}, code: null, consts: null };
  if (typeof hex !== 'string') { out.reason = 'not_a_string'; return out; }
  if (hex.length === 0) { out.reason = 'empty'; return out; }
  if (hex.length % 2 !== 0) { out.reason = `odd_hex_length(${hex.length})`; return out; }
  if (!isHex(hex)) { out.reason = 'non_hex_chars'; return out; }
  if (hex.length < 56) { out.reason = `too_short_for_header(${hex.length})`; return out; }

  out.header.magicAscii = asciiAt(hex, 0, 8);
  out.header.magicHex = hex.substr(0, 16);
  out.header.matchesMagic = out.header.magicAscii === MAGIC;
  if (!out.header.matchesMagic) {
    out.reason = `bad_magic(got "${out.header.magicAscii.replace(/[\x00-\x1f]/g, '?')}" ${out.header.magicHex}, want "${MAGIC}")`;
    return out;
  }
  out.header.versionByte = byteAt(hex, 8);
  out.header.bytes8_12 = hex.substr(16, 8);
  // XOR key：4 字节，每字节取低 2 bit，拼成 8 bit
  let key = 0;
  for (let i = 0; i < 4; i++) key += (byteAt(hex, 12 + i) & 0x03) << (2 * i);
  out.header.xorKey = key;
  out.header.bytes16_24 = hex.substr(32, 16);

  out.header.codeLenField = u32At(hex, 24);
  const codeHexStart = 56;
  const codeLenHex = out.header.codeLenField;
  if (codeLenHex % 2 !== 0) { out.reason = `code_len_not_even(${codeLenHex})`; return out; }
  out.code = {
    hexStart: codeHexStart,
    hexLen: codeLenHex,
    bytes: codeLenHex / 2,
    hexEnd: codeHexStart + codeLenHex,
  };
  if (out.code.hexEnd > hex.length) {
    out.reason = `code_section_overruns_buffer(code_end=${out.code.hexEnd} > total=${hex.length})`;
    return out;
  }
  out.code.head32 = hex.substr(codeHexStart, 32);

  // 常量池：code 结束后 2 字节 = 分组数，然后每组 = 变长整数 count + count 个变长整数
  let pc2 = out.code.hexEnd;
  if (pc2 + 4 > hex.length) { out.reason = 'no_const_group_count'; return out; }
  const groupCount = u16At(hex, out.code.hexEnd / 2);
  out.consts = { groupCount, groups: [], values: [], byteLen: 0 };
  pc2 += 4;
  for (let g = 0; g < groupCount; g++) {
    if (pc2 / 2 >= hex.length) { out.reason = `const_group_${g}_overrun`; return out; }
    const [k1, count] = varint(hex, pc2 / 2);
    const start = out.consts.values.length;
    pc2 += 2 * k1;
    for (let j = 0; j < count; j++) {
      if (pc2 / 2 >= hex.length) { out.reason = `const_value_${g}/${j}_overrun`; return out; }
      const [k2, v] = varint(hex, pc2 / 2);
      pc2 += 2 * k2;
      out.consts.values.push(v);
    }
    out.consts.groups.push({ count, from: start, to: out.consts.values.length });
  }
  out.consts.byteLen = (pc2 - out.code.hexEnd) / 2;
  out.consts.tailBytes = (hex.length - pc2) / 2;   // 容器尾部剩余字节（可能是填充/其它段）
  out.consts.tailHead = hex.substr(pc2, 32);
  out.ok = true;
  return out;
}

module.exports = { MAGIC, parseContainer, varint, byteAt, u32At, u16At, asciiAt };

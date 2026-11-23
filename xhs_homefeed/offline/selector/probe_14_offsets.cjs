// probe_14_offsets.cjs — 只读：打印 patch_plan 需要的精确源码偏移与字符串表事实
const fs = require('node:fs');
const path = require('node:path');
const { readSource, locateProgram } = require('./lib/patch.cjs');
const { makeWindow } = require('./lib/env.cjs');

const { src } = readSource();
const loc = locateProgram(src);
const at = (needle, from = 0) => src.indexOf(needle, from);

const rows = {
  stmt_stringTable: 0,
  stmt_accessor: at('var _0xc8b2=function'),
  stmt_alias: at('var _0xe762c0=_0xc8b2'),
  stmt_rotate: at('(function(_0x2b3d19,_0x48653a)'),
  stmt_glb1: at('var glb=_0xe762c0(0x1a)==typeof window'),
  stmt_installerAssign: at('glb[_0xe762c0(0x73)]=function'),
  installerParam1_isProgram: at('=function(_0x1f8d7a,_0x4ede15,_0xb2668e)'),
  storeBc_toThis: at('this[_0x4ae35e(0x64)]=_0x1f8d7a'),
  varint_reader_36b043: at('_0x36b043=function(_0x5de0be,_0x55614b)'),
  read_u8_262766: at('_0x262766=function(_0x3d8db2,_0x4bbcc0)'),
  read_u16_254e53: at('_0x254e53=function(_0x51f407,_0x23e9db)'),
  read_u32_4254de: at('_0x4254de=function(_0x1c0795,_0x33beaf)'),
  magic_loop: at('_0x1d75a5=_0x371c40'),
  magic_throw: at("throw new Error('err:d93135:'"),
  xor_key_loop: at('_0x4901ab<0x4'),
  code_len_field: at("var _0x4ff835=parseInt"),
  const_group_count: at('_0x182b82=_0x4d21fc'),
  const_groups_loop: at("for(var _0x7f634a=0x0"),
  entry_call_31ad27: at('return _0x31ad27(_0x1f8d7a'),
  fn_1233dd: at('function _0x1233dd(_0x30754b'),
  fn_31ad27: at('function _0x31ad27(_0x541033'),
  frame_build_case0: at("case'0':for(_0x5f1d55['$'+_0x31ff41]"),
  programDecl: loc.declAt,
  programHexStart: loc.hexStart,
  programHexEnd: loc.hexEnd,
  programHexLen: loc.hex.length,
  callSite: loc.callAt,
  envArrayAt: loc.envArrayAt,
};

// 运行期确认：字符串表里 0x73 就是 _AUuXfEG27Xa3x
const { window: w } = makeWindow({});
try { w.eval(src); } catch (e) {}
const tableProof = {
  typeof_0xc8b2: w.eval('typeof _0xc8b2'),
  'c8b2(0x73)': w.eval('_0xc8b2(0x73)'),
  'c8b2(0x1a)': w.eval('_0xc8b2(0x1a)'),
  'c8b2(0x64)': w.eval('_0xc8b2(0x64)'),
  stringTableLen: w.eval('_0x5ae8.length'),
  installerNameOnWindow: typeof w._AUuXfEG27Xa3x,
  typeofBc: w.eval('typeof __bc + "/" + String(__bc).length'),
  typeofDollarC: w.eval('typeof __$c + "/" + String(__$c).length'),
};
console.log(JSON.stringify({ rows, tableProof }, null, 2));

const fs = require('node:fs');
const path = require('node:path');
const s = JSON.parse(fs.readFileSync(path.join(__dirname, '../../samples/sdk/scripting_mnsv2.json'), 'utf8')).data.data;
const marks = [
  ['payload 起点 (function(){', '(function(){'],
  ['Nami 定义', 'function Nami()'],
  ['decode() 定义', 'var decode=function(j){'],
  ['描述对象构造器 _ace_ec373', 'var _ace_ec373 = function'],
  ['解引用 _ace_2c26d', 'var _ace_2c26d = function'],
  ['操作数种类表 _ace_30a6', 'var _ace_30a6 = ['],
  ['种类解析 _ace_e9844', 'var _ace_e9844 = function'],
  ['种类解析+解引用 _ace_7cd9c', 'var _ace_7cd9c = function'],
  ['结果寄存器写 _ace_403bb', 'var _ace_403bb = function'],
  ['主分派 _ace_62a26', 'var _ace_62a26 = function'],
  ['try/finally _ace_b1eb1', 'var _ace_b1eb1 = function'],
  ['try/catch _ace_c45a0', 'var _ace_c45a0 = function'],
  ['字节码构造 _ace_a0ebc', 'var _ace_a0ebc = decode'],
  ['处理器表 _ace_a5908', 'var _ace_a5908 = ['],
  ['NEW 处理器(sp=0) bind.apply', 'args.unshift(null);_ace_403bb(new(Function.prototype.bind.apply'],
  ['CALL 处理器(sp=24) func.apply', 'var func = _ace_2c26d(ref);_ace_403bb(func.apply('],
  ['常量对象字面量起点', 'Nami()(window,{'],
];
for (const [label, needle] of marks) {
  const i = s.indexOf(needle);
  console.log(String(label).padEnd(32), 'offset =', i);
}
console.log('payload length =', s.length);

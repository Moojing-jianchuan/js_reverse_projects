// build_trace.mjs —— 从 v014_inject.js 生成带 VMP 运行期探针的 v014_trace.js
// 探针：①所有 'k' in obj 检查 ②所有 |= 累积 ③整条指令流（仅 _$f8 检测块）
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('artifacts/v014_inject.js', 'utf8');
let out = src;
const report = [];

function rep(name, from, to, expect = 1) {
  const n = out.split(from).length - 1;
  if (n !== expect) throw new Error(`[${name}] 期望 ${expect} 处，实际 ${n} 处: ${from.slice(0, 60)}`);
  out = out.split(from).join(to);
  report.push(`${name}: ${n}`);
}

// ① in 运算符
rep(
  'in-op',
  "'uACpo':function(_$fC,_$fk){return _$fC in _$fk;}",
  "'uACpo':function(_$fC,_$fk){var __r;try{__r=_$fC in _$fk;}catch(__e){try{globalThis.__IN&&globalThis.__IN(_$fC,_$fk,'THROW')}catch(_$q){}throw __e;}try{globalThis.__IN&&globalThis.__IN(_$fC,_$fk,__r)}catch(_$q){}return __r;}",
);

// ② 按位或累积（_$f8 内，栈名 j）
rep(
  'or-acc',
  'case 83:i=j.pop();j[j.length-1]|=i;break;',
  'case 83:i=j.pop();j[j.length-1]|=i;try{globalThis.__OR&&globalThis.__OR(j[j.length-1],i,y-1)}catch(_$q){}break;',
);

// ③ 指令流（带栈快照）
rep(
  'op-trace',
  'l23:for(;;){switch(n[y++])',
  'l23:for(;;){try{globalThis.__OP&&globalThis.__OP(y,n[y],j,n)}catch(_$q){}switch(n[y++])',
);

// ③b 属性赋值（字符串表键 → extend 字段）
rep(
  'set-trace',
  'case 92:j[j.length-2][_1r5gx[163+n[y++]]]=j[j.length-1];',
  'case 92:try{globalThis.__SET&&globalThis.__SET(_1r5gx[163+n[y]],j[j.length-1],y)}catch(_$q){}j[j.length-2][_1r5gx[163+n[y++]]]=j[j.length-1];',
);

// ④ typeof process/Deno/Bun 与全局对象入栈（便于看 typeof 分支）；出现次数可为 0
function opt(name, from, to) {
  const n = out.split(from).length - 1;
  if (!n) { report.push(`${name}: 0 (跳过)`); return; }
  out = out.split(from).join(to);
  report.push(`${name}: ${n}`);
}
opt('push-process', 'case 14:j.push(process);break;', "case 14:try{globalThis.__G&&globalThis.__G('push process',typeof process)}catch(_$q){}j.push(process);break;");
opt('push-denoo', 'case 24:j.push(Deno);break;', "case 24:try{globalThis.__G&&globalThis.__G('push Deno',typeof Deno)}catch(_$q){}j.push(Deno);break;");
opt('push-denol', 'case 98:j.push(Deno);break;', "case 98:try{globalThis.__G&&globalThis.__G('push Deno2',typeof Deno)}catch(_$q){}j.push(Deno);break;");
opt('push-tprocess', 'case 36:j.push(typeof process);break;', "case 36:try{globalThis.__G&&globalThis.__G('typeof process','x')}catch(_$q){}j.push(typeof process);break;");
opt('push-tbun', 'case 82:j.push(typeof Bun);break;', "case 82:try{globalThis.__G&&globalThis.__G('typeof Bun','x')}catch(_$q){}j.push(typeof Bun);break;");
opt('push-doc', 'case 47:j.push(document);break;', "case 47:try{globalThis.__G&&globalThis.__G('push document','x')}catch(_$q){}j.push(document);break;");
opt('push-nav', 'case 81:j.push(navigator);break;', "case 81:try{globalThis.__G&&globalThis.__G('push navigator','x')}catch(_$q){}j.push(navigator);break;");
opt('push-all', 'case 94:j.push(HTMLAllCollection);break;', "case 94:try{globalThis.__G&&globalThis.__G('push HTMLAllCollection',typeof HTMLAllCollection)}catch(_$q){}j.push(HTMLAllCollection);break;");
opt('push-window', 'case 64:j.push(Window);break;', "case 64:try{globalThis.__G&&globalThis.__G('push Window',typeof Window)}catch(_$q){}j.push(Window);break;");

// ⑤ 检测块异常兜底
rep(
  'catch-err',
  "}catch(_$fC){return{'bu6':",
  "}catch(_$fC){try{globalThis.__ERR&&globalThis.__ERR(String(_$fC&&_$fC.message),String(_$fC&&_$fC.stack).slice(0,1200))}catch(_$q){}return{'bu6':",
);

writeFileSync('artifacts/v014_trace.js', out, 'utf8');
console.log('written artifacts/v014_trace.js', out.length);
console.log(report.join('\n'));

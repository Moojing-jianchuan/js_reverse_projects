// get_alphabet.mjs —— 调 SDK 自带的字符串表解码器，取自定义 base64 字母表
import { createEnv } from './env.mjs';
import { readFileSync } from 'node:fs';

const src = readFileSync('artifacts/js_security_v3_0.1.4.js', 'utf8');
const { win } = createEnv({});
try { win.eval(src); } catch (e) { console.log('eval warn:', e.message); }

const dec = win.a015263O;
console.log('a015263O =', typeof dec);
if (typeof dec === 'function') {
  for (const idx of [0x184, 388, 0x183, 0x185]) {
    try {
      const v = dec(idx);
      console.log(`  dec(${idx}) = ${JSON.stringify(v)}  len=${String(v).length}`);
    } catch (e) {
      console.log(`  dec(${idx}) ERR ${e.message}`);
    }
  }
}
console.log('\n其他顶层全局候选:');
for (const k of Object.getOwnPropertyNames(win)) {
  if (/^a0|^_4uhwe|^zc/.test(k)) console.log('  ' + k + ' : ' + typeof win[k]);
}

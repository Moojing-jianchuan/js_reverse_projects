// probe_native.mjs —— 查清 jsdom 侧 bu4 / bu7 的暴露点
import { readFileSync } from 'node:fs';
import { createSigner } from './signer.mjs';

const theirs = JSON.parse(readFileSync('captures/browser_plain.json', 'utf8'));
const creds = JSON.parse(readFileSync('captures/creds.json', 'utf8'));
const cookie = readFileSync('captures/cookie_jd.txt', 'utf8').trim();
const UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0';

const s = createSigner({
  sdk: 'v014_inject.js',
  ua: UA,
  fingerprint: theirs.fp,
  token: creds.token,
  appId: creds.appId,
  cookies: cookie,
  bundlePath: 'captures/env_bundle.json',
  profile: { headChild: 32, bodyChild: 22 },
});
const win = s.win;

const d = Object.getOwnPropertyDescriptor(win, 'window');
process.stdout.write('descriptor(window).keys = ' + JSON.stringify(Object.keys(d || {})) + '\n');
if (d && d.get) process.stdout.write('descriptor(window).get source =\n' + Function.prototype.toString.call(d.get) + '\n');
process.stdout.write('\nWindow.toString =\n' + Function.prototype.toString.call(win.Window) + '\n');
process.stdout.write('\nWindow.prototype.constructor === Window: ' + (win.Window.prototype.constructor === win.Window) + '\n');
process.stdout.write('typeof document.all = ' + typeof win.document.all + ', ===undefined ' + (win.document.all === undefined) + ', ===null ' + (win.document.all === null) + '\n');
process.stdout.write("'all' in document = " + ('all' in win.document) + '\n');
process.stdout.write('typeof process = ' + typeof win.process + ', typeof Deno = ' + typeof win.Deno + ', typeof Bun = ' + typeof win.Bun + '\n');
process.stdout.write('navigator.hasOwnProperty(webdriver) = ' + Object.prototype.hasOwnProperty.call(win.navigator, 'webdriver') + '\n');
process.stdout.write('navigator own props count = ' + Object.getOwnPropertyNames(win.navigator).length + ' -> ' + JSON.stringify(Object.getOwnPropertyNames(win.navigator).slice(0, 30)) + '\n');

// 找出所有 source 里不含 [native code] 的 window/document 直接属性与原型方法（模拟 bu4 检测面）
const bad = [];
const seen = new Set();
function scan(obj, label, depth) {
  let cur = obj;
  let lvl = 0;
  while (cur && lvl < depth) {
    for (const k of Object.getOwnPropertyNames(cur)) {
      let desc;
      try { desc = Object.getOwnPropertyDescriptor(cur, k); } catch { continue; }
      for (const kind of ['get', 'set', 'value']) {
        const fn = desc && desc[kind];
        if (typeof fn !== 'function' || seen.has(fn)) continue;
        seen.add(fn);
        let src = '';
        try { src = Function.prototype.toString.call(fn); } catch { continue; }
        if (!src.includes('[native code]')) bad.push([label + '[' + lvl + '].' + k + '.' + kind, src.replace(/\s+/g, ' ').slice(0, 110)]);
      }
    }
    cur = Object.getPrototypeOf(cur);
    lvl++;
  }
}
scan(win, 'window', 3);
scan(win.document, 'document', 3);
scan(win.navigator, 'navigator', 3);
process.stdout.write('\n非原生 source 数 = ' + bad.length + '\n');
for (const [k, v] of bad.slice(0, 40)) process.stdout.write(`  ${k} :: ${v}\n`);

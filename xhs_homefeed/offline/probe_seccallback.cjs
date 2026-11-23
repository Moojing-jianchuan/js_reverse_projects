// Instrument window.seccallback: what does the payload actually hand over (this + args)?
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SDK = path.join(ROOT, 'samples', 'sdk');
const st = JSON.parse(fs.readFileSync(path.join(ROOT, 'signer', 'page_state.json'), 'utf8'));
const HOOK = 'fbejkbakrbadskfe';

function run(file) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://www.xiaohongshu.com/explore', pretendToBeVisual: true,
    runScripts: 'outside-only', virtualConsole: vc,
  });
  const w = dom.window;
  for (const m of ['appendChild', 'removeChild', 'insertBefore', 'replaceChild']) {
    const o = w.Node.prototype[m];
    w.Node.prototype[m] = function (...a) { try { return o.apply(this, a); } catch (e) { return a[1] || a[0] || null; } };
  }
  Object.defineProperty(w.navigator, 'userAgent', {
    get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0', configurable: true,
  });
  for (const [k, v] of Object.entries({ webSsk: '{"xhs-pc-web":"W0guGdT/sKi+wXkBXpYVaSlv0PBLbre0ObsvU+937lU="}', b1b1: '1', b1: st.b1, p1: '6' })) {
    w.localStorage.setItem(k, v);
  }
  w[HOOK] = function () { return undefined; };

  const seen = [];
  w.seccallback = function (...args) {
    const info = {
      argc: args.length,
      argTypes: args.map((a) => typeof a),
      argPreviews: args.map((a) => {
        try {
          if (typeof a === 'function') return 'fn:' + Function.prototype.toString.call(a).slice(0, 80);
          if (typeof a === 'string') return 'str:' + a.slice(0, 60);
          if (a && typeof a === 'object') return 'obj:' + Object.keys(a).slice(0, 12).join(',');
          return typeof a + ':' + String(a).slice(0, 40);
        } catch (e) { return '?'; }
      }),
      thisType: typeof this,
      thisKeys: this && typeof this === 'object' ? Object.keys(this).slice(0, 15) : [],
      thisFns: this && typeof this === 'object' ? Object.keys(this).filter((k) => typeof this[k] === 'function').slice(0, 15) : [],
    };
    seen.push(info);
    return undefined;
  };

  const code = JSON.parse(fs.readFileSync(path.join(SDK, file), 'utf8')).data.data;
  let err = null;
  try { w.eval(code); } catch (e) { err = String(e.message).slice(0, 90); }
  console.log('===', file, '| thrown:', err || 'null', '| seccallback calls:', seen.length);
  seen.slice(0, 3).forEach((s, i) => console.log('   call', i, JSON.stringify(s).slice(0, 420)));
  console.log('   window.mnsv2:', w.eval('typeof mnsv2'), '| new window fns:',
    Object.keys(w).filter((k) => typeof w[k] === 'function' && !/^[A-Z]/.test(k) && k.length > 10).slice(0, 8).join(','));
}

for (const f of ['scripting_mnsv2.json', 'scripting_sign.json']) run(f);

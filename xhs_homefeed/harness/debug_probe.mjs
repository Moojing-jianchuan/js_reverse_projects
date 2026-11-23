// 调试用：给 apply 操作码加诊断，定位 VM 内部"调用了一个不是函数的东西"的真实来源。
// 只输出到 out/sdk_debug.js，绝不改 sdk_runtime.js / samples。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createEnv, FEATURES } from './env/patch_env.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
mkdirSync(OUT, { recursive: true });

const ANCHOR = '_ace_403bb(func.apply(';
const PROBE = (mode) => {
  const dump = 'function _dbg(){var o=[];function P(k,f){try{o.push(k+"="+f())}catch(e){o.push(k+"!throw:"+e.message)}}P("key",function(){return String(ref&&ref._ace_79887)});P("hasThis",function(){return ref&&typeof ref._ace_72e9});P("thisTag",function(){return Object.prototype.toString.call(ref._ace_72e9)});P("funcType",function(){return typeof func});P("applyType",function(){return func===undefined?"funcIsUndefined":typeof func.apply});P("funcTag",function(){return Object.prototype.toString.call(func)});P("funcName",function(){return String(func&&func.name)});P("funcSrc",function(){return String(func).slice(0,120)});P("argc",function(){return argc});P("stackTail",function(){return JSON.stringify(_ace_51303.slice(-10).map(function(v){try{return String(_ace_2c26d(v)).slice(0,60)}catch(e){return "?"}}))});return o.join(" | ")}';
  const trace = 'try{globalThis.__calls=globalThis.__calls||[];globalThis.__calls.push({k:String(ref&&ref._ace_79887),t:typeof func,n:String(func&&func.name),s:String(func).slice(0,90)});if(globalThis.__calls.length>60)globalThis.__calls.shift();}catch(e){}';
  if (mode === 'throw') {
    return `${dump}${trace}if(typeof func!=="function"){throw new Error("APPLY_FAIL "+_dbg());} if(typeof func.apply!=="function"){throw new Error("APPLY_NOMETHOD "+_dbg());} `;
  }
  if (mode === 'catch' || mode === 'swallow') {
    return `${dump}${trace}`; // 前缀插入；真正的包裹在 buildDebug 里做
  }
  // report 模式：登记缺口，用空函数顶上让执行继续，一次跑出更多缺口
  return `${dump}${trace}if(typeof func!=="function"||typeof func.apply!=="function"){try{globalThis.__gaps=(globalThis.__gaps||[]);globalThis.__gaps.push(_dbg());}catch(e){} func=function(){return undefined;};} `;
};

export function buildDebug({ mode = 'throw' } = {}) {
  let src = readFileSync(path.join(HERE, 'sdk_runtime.js'), 'utf8');
  const i = src.indexOf(ANCHOR);
  if (i < 0) throw new Error('anchors 未命中: ' + ANCHOR);
  src = src.slice(0, i) + PROBE(mode) + src.slice(i);

  // ② 记录所有 window[key] 读取（键 + 值类型）与 window 上的写入，用于"读值差异"证据
  const GET_ANCHOR = 'function (_ace_c7a4d) {return _ace_ec373(_ace_4b30a, _ace_63d00, _ace_c4b6.d[_ace_c7a4d], _ace_ad6b3);}';
  const GET_PATCH = 'function (_ace_c7a4d) {try{var _k=_ace_c4b6.d[_ace_c7a4d];var _v=_ace_63d00[_k];globalThis.__get=globalThis.__get||[];globalThis.__get.length<800&&globalThis.__get.push(String(_k)+"|"+(_v===undefined?"undefined":typeof _v));}catch(e){}return _ace_ec373(_ace_4b30a, _ace_63d00, _ace_c4b6.d[_ace_c7a4d], _ace_ad6b3);}';
  const gi = src.indexOf(GET_ANCHOR);
  if (gi < 0) console.error('[warn] GET anchor 未命中，跳过读追踪');
  else src = src.slice(0, gi) + GET_PATCH + src.slice(gi + GET_ANCHOR.length);

  const SET_ANCHOR = 'var ref = _ace_e9844(p0, p1);var val = _ace_7cd9c(p2, p3);_ace_403bb(ref._ace_72e9[ref._ace_79887] = val,';
  const SET_PATCH = 'var ref = _ace_e9844(p0, p1);var val = _ace_7cd9c(p2, p3);try{if(ref._ace_72e9===window){globalThis.__set=globalThis.__set||[];globalThis.__set.length<400&&globalThis.__set.push(String(ref._ace_79887)+"|"+typeof val);}}catch(e){}_ace_403bb(ref._ace_72e9[ref._ace_79887] = val,';
  const si = src.indexOf(SET_ANCHOR);
  if (si < 0) console.error('[warn] SET anchor 未命中，跳过写追踪');
  else src = src.slice(0, si) + SET_PATCH + src.slice(si + SET_ANCHOR.length);

  // ③ 构造操作码（new f(...)）同样可能命中缺失全局
  const NEW_ANCHOR = 'var func = _ace_2c26d(ref);args.unshift(null);_ace_403bb(new(Function.prototype.bind.apply(func, args))';
  const NEW_PATCH = 'var func = _ace_2c26d(ref);try{globalThis.__binds=globalThis.__binds||[];globalThis.__binds.length>80&&globalThis.__binds.shift();globalThis.__binds.push({fType:typeof func,fName:String(func&&func.name),thisType:typeof args[0],thisSrc:(function(){try{return String(args[0]).slice(0,80)}catch(x){return "?"}})(),argc:args.length});}catch(x){}if(typeof func!=="function"){throw new Error("APPLY_FAIL [construct] key="+String(ref&&ref._ace_79887)+" base="+String(ref&&ref._ace_72e9&&ref._ace_72e9.constructor&&ref._ace_72e9.constructor.name)+" funcType="+typeof func);}args.unshift(null);_ace_403bb(new(Function.prototype.bind.apply(func, args))';
  const ni = src.indexOf(NEW_ANCHOR);
  if (ni < 0) console.error('[warn] NEW anchor 未命中，跳过构造追踪');
  else src = src.slice(0, ni) + NEW_PATCH + src.slice(ni + NEW_ANCHOR.length);

  const p = path.join(OUT, `sdk_debug_${mode}.js`);
  let outSrc = src;
  if (mode === 'catch' || mode === 'swallow') {
    const CALL = '_ace_403bb(func.apply(typeof ref._ace_72e9 == "undefined" ? _ace_63d00 : ref._ace_72e9, args), _ace_90b0, _ace_90b0, 0)';
    const LOG = 'try{globalThis.__errs=globalThis.__errs||[];globalThis.__errs.length<60&&globalThis.__errs.push({mode:"' + mode + '",msg:e.message,key:String(ref&&ref._ace_79887),baseType:typeof ref._ace_72e9,baseIsWin:ref._ace_72e9===window,baseSrc:(function(){try{return String(ref._ace_72e9).slice(0,120)}catch(x){return "srcThrow"}})(),baseProto:(function(){try{var p=Object.getPrototypeOf(ref._ace_72e9);return p===Function.prototype?"Function.prototype":(p&&p.constructor&&p.constructor.name)||String(p)}catch(x){return "protoThrow"}})(),baseKeys:(function(){try{return Object.getOwnPropertyNames(ref._ace_72e9).slice(0,12).join("/")}catch(x){return "keysThrow"}})(),funcType:typeof func,applyType:(function(){try{return typeof func.apply}catch(x){return "getThrow:"+x.message}})(),funcSrc:String(func).slice(0,140),argc:argc,args:JSON.stringify(args.map(function(a){try{return String(a).slice(0,60)}catch(x){return "?"}}))});}catch(x){}';
    const tail = mode === 'catch' ? 'throw e;' : 'return _ace_403bb(undefined, _ace_90b0, _ace_90b0, 0);';
    const WRAP = '((function(){try{return ' + CALL + '}catch(e){' + LOG + tail + '}})())';
    const ci = outSrc.indexOf(CALL);
    if (ci < 0) console.error('[warn] CALL anchor 未命中（' + mode + ' 模式）');
    else outSrc = outSrc.slice(0, ci) + WRAP + outSrc.slice(ci + CALL.length);
  }
  writeFileSync(p, outSrc, 'utf8');
  return p;
}

export function runDebug({ mode = 'throw', features = [], label = '' } = {}) {
  const p = buildDebug({ mode });
  const env = createEnv({ features });
  const { win, ctx, stats } = env;
  const logs = [];
  win.console = {
    log: (...a) => logs.push(['log', a.map(String).join(' ')]),
    error: (...a) => logs.push(['error', a.map(String).join(' ')]),
    warn: (...a) => logs.push(['warn', a.map(String).join(' ')]),
    info: (...a) => logs.push(['info', a.map(String).join(' ')]),
    debug: (...a) => logs.push(['debug', a.map(String).join(' ')]),
  };
  env.win.addEventListener('error', (e) => logs.push(['onerror', String(e?.message)]));
  let error = null;
  try {
    const script = new vm.Script(readFileSync(p, 'utf8'), { filename: 'https://as.xiaohongshu.com/api/sec/v1/scripting?debug=1' });
    script.runInContext(ctx, { timeout: 30000 });
  } catch (e) {
    const trim = (line) => (line.length > 220 ? line.slice(0, 220) + '…' : line);
    error = { name: e?.name, message: String(e?.message || e).slice(0, 400), stack: String(e?.stack || '').split('\n').slice(0, 12).map(trim).join('\n') };
  }
  let gaps = [], calls = [], gets = [], sets = [], errs = [];
  for (const name of ['__gaps', '__calls', '__get', '__set', '__errs']) {
    let v = null;
    try { v = vm.runInContext(`globalThis.${name} || null`, ctx); } catch {}
    if (name === '__gaps') gaps = v || [];
    else if (name === '__calls') calls = v || [];
    else if (name === '__get') gets = v || [];
    else if (name === '__set') sets = v || [];
    else errs = v || [];
  }
  return { label, mode, features, error, logs, gaps, calls, gets, sets, errs, stats, win, ctx, env };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] || 'throw';
  const feats = process.argv[3] ? process.argv[3].split(',') : [];
  const r = runDebug({ mode, features: feats });
  console.log('mode=', mode, 'features=', feats.join('+') || 'none');
  if (r.gaps.length) { console.log('GAPS:'); for (const g of r.gaps) console.log('  ', g); }
  if (r.error) { console.log('ERR', r.error.name, r.error.message); console.log(r.error.stack); }
  if (r.logs.length) { console.log('LOGS:'); for (const l of r.logs.slice(0, 40)) console.log('  ', l.join(':')); }
  console.log('last calls:', r.calls.length);
  for (const c of r.calls.slice(-8)) console.log('   call', JSON.stringify(c));
  console.log('window GETS (uniq):', [...new Set(r.gets)].join(', '));
  console.log('window SETS:', [...new Set(r.sets)].join(', '));
  if (r.errs.length) { console.log('CALL ERRORS:'); for (const e of r.errs.slice(0, 10)) console.log('   ', JSON.stringify(e)); }
  if (r.gaps.length) console.log('gaps n=', r.gaps.length);
  for (const p of ['apply', 'call', 'bind', 'toString']) {
    try {
      const d = Object.getOwnPropertyDescriptor(r.win.Function.prototype, p);
      console.log(`Function.prototype.${p} ->`, d ? Object.keys(d).join('/') + ' valueType=' + typeof d.value + (d.value ? ' src=' + String(d.value).slice(0, 40) : '') : 'absent');
    } catch (e) { console.log(p, 'check failed', e.message); }
  }
  console.log('defined _webmsxyw:', typeof r.win._webmsxyw);
  console.log('counters', JSON.stringify(r.stats.counters));
}

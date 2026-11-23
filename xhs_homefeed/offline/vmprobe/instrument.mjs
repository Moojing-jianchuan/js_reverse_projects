#!/usr/bin/env node
/**
 * instrument.mjs — 生成 mnsv2 payload 的插桩副本（只读原样本，不改 samples/）
 *
 *   node offline/vmprobe/instrument.mjs            # 生成 out/mnsv2.instrumented.js
 *
 * 注入点（全部在 VM 闭包内，能直接读 _ace_51303/_ace_beb2d/_ace_ba023/_ace_c21d9）：
 *   1) 探针对象 __P 定义（插在 _ace_e85c33 之前）
 *   2) 主分发循环 _ace_62a26   —— tick + try/catch 失败快照
 *   3) 嵌套循环 _ace_b1eb1     —— 同上（if/try/finally 会二次进入执行体）
 *   4) 操作数 kind 3（window[name] 全局读取）—— 记录名字、typeof、值摘要
 *   5) 全局名解析 _ace_e85c3（作用域链查找）—— 记录命中/未命中
 *   6) call  指令 handler（func.apply / Function.prototype.bind.apply）—— 记录描述对象四字段真实值
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = 'D:/ds_work/js_reverse_projects/xhs_homefeed';
const SRC = path.join(ROOT, 'samples/sdk/scripting_mnsv2.json');
const OUTDIR = path.join(ROOT, 'offline/vmprobe/out');
fs.mkdirSync(OUTDIR, { recursive: true });

const j = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const payload = j.data.data;
const sha = crypto.createHash('sha256').update(payload).digest('hex');

/* ---------- 探针对象（纯文本，注入进闭包） ---------- */
const PROBE = String.raw`
var __P = (function () {
  var H = (typeof __HOST !== "undefined" && __HOST && __HOST.probe) || null;
  var ring = [], ringMax = 64, seen = {}, calls = 0, wins = 0;
  function pv(v) {
    var t = typeof v;
    if (v === null) return "null";
    if (t === "undefined") return "undefined";
    if (t === "string") return "s:" + (v.length > 100 ? v.slice(0, 100) + "…<" + v.length + ">" : v);
    if (t === "number" || t === "boolean" || t === "bigint") return t + ":" + String(v);
    if (t === "function") return "fn:" + (v.name || "anonymous") + "/" + v.length;
    return "obj:" + Object.prototype.toString.call(v);
  }
  function send(kind, name, obj) {
    if (!H) return;
    try { H.event(kind, String(name), obj); } catch (e) {}
  }
  return {
    pv: pv,
    tick: function (ins, pc) {
      if (ring.length >= ringMax) ring.shift();
      ring.push(pc + ":" + ins[0]);
    },
    // 操作数 kind 3：window[key]
    win: function (idx, name) {
      var v = _ace_63d00[name];
      var k = "w|" + String(name);
      seen[k] = (seen[k] || 0) + 1;
      if (H && seen[k] <= 3) {
        wins++;
        send("win_get", name, {
          name: String(name),
          nameType: typeof name,
          isString: typeof name === "string",
          type: typeof v,
          value: pv(v),
          nth: seen[k],
          pcRing: ring.slice(-6).join(",")
        });
      }
      return _ace_ec373(_ace_4b30a, _ace_63d00, name, _ace_ad6b3);
    },
    // 作用域链名字解析（_ace_e85c3）
    glob: function (name, hit) {
      var k = "g|" + String(name);
      seen[k] = (seen[k] || 0) + 1;
      if (H && seen[k] <= 3) {
        send("name_resolve", name, {
          name: String(name),
          hit: !!hit,
          nth: seen[k],
          scopeKeys: Object.keys(_ace_ba023).slice(0, 24)
        });
      }
    },
    // call / new 指令：ref 是描述对象，func 是解引用后的被调值
    invoke: function (mode, ref, func, args, pc) {
      calls++;
      var self = (ref && typeof ref._ace_72e9 === "undefined") ? _ace_63d00 : ref._ace_72e9;
      var info = {
        mode: mode,
        pc: pc,
        nth: calls,
        // 描述对象四字段的真实值
        d_const: pv(ref && ref._ace_45681),
        d_this: pv(ref && ref._ace_72e9),
        d_thisIsWindow: ref && ref._ace_72e9 === _ace_63d00,
        d_key: String(ref && ref._ace_79887),
        d_keyType: typeof (ref && ref._ace_79887),
        d_isRef: !!(ref && ref._ace_0d6ab),
        funcType: typeof func,
        funcName: typeof func === "function" ? (func.name || "anonymous") : null,
        argc: args.length,
        argTypes: args.map(pv),
        thisType: pv(self),
        stackLen: _ace_51303.length,
        instr: (function () { var t = ring[ring.length - 1]; return t ? t : null; })(),
        ring: ring.slice(-20).join(",")
      };
      if (typeof func !== "function") {
        info.reason = "callee is not callable (typeof " + typeof func + ")";
        info.scopeKeys = Object.keys(_ace_ba023).slice(0, 40);
        info.varKeys = Object.keys(_ace_c21d9).slice(0, 40);
        info.regs = _ace_beb2d.map(function (d, i) { return i + "=" + pv(d && (d._ace_0d6ab ? d._ace_72e9[d._ace_79887] : d._ace_45681)); });
        send("invoke_fail", info.d_key, info);
        if (H && H.fatal) H.fatal(info);
      } else if (calls <= 400) {
        send("invoke", info.d_key, info);
      }
      if (mode === "new") {
        args = [null].concat(args);
        var rn = new (Function.prototype.bind.apply(func, args))();
        if (calls <= 400) { info.ret = pv(rn); send("invoke", info.d_key, info); }
        return { result: rn };
      }
      var rc = func.apply(self, args);
      if (calls <= 400) { info.ret = pv(rc); send("invoke", info.d_key, info); }
      return { result: rc };
    },
    stats: function () {
      return { calls: calls, winGets: wins };
    }
  };
})();
`;

/* ---------- 补丁表 ---------- */
const patches = [
  {
    id: 'P1-probe-def',
    desc: '在 VM 闭包内定义 __P 探针（可读 _ace_51303/_ace_beb2d/_ace_ba023/_ace_c21d9）',
    find: 'var _ace_e85c33 = function (',
    repl: () => PROBE + '\nvar _ace_e85c33 = function ('
  },
  {
    id: 'P2-dispatch',
    desc: '主分发循环 _ace_62a26：飞线记录 + 失败快照',
    find: '_ace_b0741 = _ace_7cebe(_ace_67a5[1], _ace_67a5[2], _ace_67a5[3], _ace_67a5[4], _ace_b0741, _ace_a0ebc, _ace_1cb5c);',
    repl: () => '__P.tick(_ace_67a5, _ace_b0741);try{_ace_b0741 = _ace_7cebe(_ace_67a5[1], _ace_67a5[2], _ace_67a5[3], _ace_67a5[4], _ace_b0741, _ace_a0ebc, _ace_1cb5c);}catch(__pe){if(__HOST&&__HOST.probe)__HOST.probe.throwAt(__pe,_ace_67a5,_ace_b0741,__P.stats());throw __pe;}'
  },
  {
    id: 'P3-dispatch-nested',
    desc: '嵌套执行体 _ace_b1eb1 同样插桩（if/else/try 分支都走这条循环）',
    find: '_ace_b16a8 = _ace_7cebe(x[1], x[2], x[3], x[4], _ace_b16a8, _ace_a0ebc, _ace_1cb5c);',
    repl: () => '__P.tick(x, _ace_b16a8);try{_ace_b16a8 = _ace_7cebe(x[1], x[2], x[3], x[4], _ace_b16a8, _ace_a0ebc, _ace_1cb5c);}catch(__pe2){if(__HOST&&__HOST.probe)__HOST.probe.throwAt(__pe2,x,_ace_b16a8,__P.stats());throw __pe2;}'
  },
  {
    id: 'P4-window-operand',
    desc: '操作数 kind 3 = window[d[idx]]：记录全局名、typeof、值摘要',
    find: 'function (_ace_c7a4d) {return _ace_ec373(_ace_4b30a, _ace_63d00, _ace_c4b6.d[_ace_c7a4d], _ace_ad6b3);}',
    repl: () => 'function (_ace_c7a4d) {return __P.win(_ace_c7a4d, _ace_c4b6.d[_ace_c7a4d]);}'
  },
  {
    id: 'P5-name-resolve',
    desc: '作用域链名字解析 _ace_e85c3：记录命中/未命中',
    find: 'var _ace_e85c3 = function (_ace_7771) {var _ace_dc53 = _ace_e85c32(_ace_7771, _ace_ba023);if (_ace_dc53) {return _ace_dc53;}return _ace_ec373(_ace_4b30a, _ace_ba023, _ace_7771, _ace_ad6b3);};',
    repl: () => 'var _ace_e85c3 = function (_ace_7771) {var _ace_dc53 = _ace_e85c32(_ace_7771, _ace_ba023);if (_ace_dc53) {__P.glob(_ace_7771, true);return _ace_dc53;}__P.glob(_ace_7771, false);return _ace_ec373(_ace_4b30a, _ace_ba023, _ace_7771, _ace_ad6b3);};'
  },
  {
    id: 'P8-final-return',
    desc: '记录 IIFE 最终返回值类型 + VM 作用域/局部表内容（判断"谁安装 mnsv2"）',
    find: 'return _ace_62a26(_ace_a0ebc);',
    repl: () => 'var __ret = _ace_62a26(_ace_a0ebc); if (__HOST && __HOST.probe && __HOST.probe.final) { var __mk = function (o) { try { return Object.keys(o); } catch (e) { return []; } }; __HOST.probe.final({ retType: typeof __ret, retName: __ret && __ret.name, retLen: __ret && __ret.length, scopeKeys: __mk(_ace_ba023), localKeys: __mk(_ace_c21d9), scopeWinSelf: _ace_ba023 && _ace_ba023.window === _ace_63d00, d8: _ace_c4b6.d && _ace_c4b6.d.length }); } return __ret;'
  },
  {
    id: 'P6-call-handler',
    desc: 'call 指令：把 func.apply(...) 换成 __P.invoke("call",...)',
    find: '_ace_403bb(func.apply(typeof ref._ace_72e9 == "undefined" ? _ace_63d00 : ref._ace_72e9, args), _ace_90b0, _ace_90b0, 0);',
    repl: () => '_ace_403bb(__P.invoke("call", ref, func, args, p4).result, _ace_90b0, _ace_90b0, 0);'
  },
  {
    id: 'P7-new-handler',
    desc: 'new 指令：Func.prototype.bind.apply 换成 __P.invoke("new",...)',
    find: '_ace_403bb(new(Function.prototype.bind.apply(func, args)), _ace_90b0, _ace_90b0, 0);',
    repl: () => '_ace_403bb(__P.invoke("new", ref, func, args, p4).result, _ace_90b0, _ace_90b0, 0);'
  }
];

let code = payload;
const manifest = [];
for (const p of patches) {
  const hits = code.split(p.find).length - 1;
  manifest.push({ id: p.id, desc: p.desc, hits });
  if (hits !== 1) {
    console.error(`[instrument] ANCHOR ${p.id} hits=${hits} (expected 1) — abort`);
    process.exit(2);
  }
  code = code.replace(p.find, p.repl());
}

const outFile = path.join(OUTDIR, 'mnsv2.instrumented.js');
fs.writeFileSync(outFile, code, 'utf8');
fs.writeFileSync(path.join(OUTDIR, 'manifest.json'), JSON.stringify({
  source: SRC,
  sourceSha256: sha,
  sourceBytes: payload.length,
  instrumentedBytes: code.length,
  patches: manifest,
  generatedAt: new Date().toISOString()
}, null, 2));
console.log(JSON.stringify({ ok: true, out: outFile, srcBytes: payload.length, outBytes: code.length, patches: manifest.map(m => m.id + '=' + m.hits) }));

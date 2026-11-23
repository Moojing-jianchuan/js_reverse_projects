/**
 * hook_stub.js —— 小红书 JSVMP（`_ace_*` 风 mnsv2 族）缺失的宿主钩子，最小可用实现
 *
 * 用途：把本文件放在 payload **之前**执行（jsdom `runScripts:'outside-only'` 里用
 *       `window.eval(fs.readFileSync('hook_stub.js'))`，或在真实页面里作为 <script> 先加载），
 *       让 `scripting_mnsv2 / sign / mns / sdt / fingerprint` 五段 JSVMP 至少能越过
 *       第一处 `TypeError: func.apply is not a function`。
 *
 * 证据（详见 REPORT.md §C，均为静态反汇编 + 本机 jsdom 交叉验证）：
 *
 *   1) 崩溃点 = VM 的 CALL 指令（handler sp=24，payload offset 9794）：
 *        var func = _ace_2c26d(ref);   // ref = (0, owner, key, isRef=1)
 *        _ace_403bb(func.apply(ref._ace_72e9, args), ...)
 *      它不校验类型，所以 func === undefined 时必炸。
 *
 *   2) 失败的那个 ref 是 `window["fbejkbakrbadskfe"]`：
 *        - owner 解析成 `Nami()(window, ...)` 传进来的 window
 *        - key 是 VM 在 pc 3219..3234 用常量池字母表逐字拼出来的 16 字符：
 *            d[39]d[49]d[28]d[42]d[43]d[49]d[36]d[43]d[29]d[49]d[36]d[38]d[37]d[43]d[39]d[28]
 *            = "f" "b" "e" "j" "k" "b" "a" "k" "r" "b" "a" "d" "s" "k" "f" "e"
 *       （所以它不以明文出现在 payload 或 d[] 里，grep 搜不到是正常的）
 *
 *   3) 参数个数 = 0：
 *        pc 3237 行 = [24, 6, 94, 0, 6]  ->  argc = d[94] = 0
 *      运行期实测 `arguments.length === 0`。
 *
 *   4) 返回值不被使用（所以"返回合理默认值"其实是"返回什么都行"）：
 *        八种返回形态（undefined/null/{}/[]/function/''/0/throw）对 payload 的推进程度完全一致；
 *        用 Proxy 记录 get/set/apply/construct/has 五陷阱，一次都没触发。
 *      => 唯一硬要求：这个属性必须是 function（能被 .apply 调用）。
 *
 *   5) 第二个（也是最后一个）缺口 `self.seccallback(...)`：
 *        pc 1698..1707 拼出 "seccallback"；pc 1708 ref 的 owner = (4,104) -> window[d[104]] = window["self"]；
 *        pc 1712 是 CALL（argc 常量为 2），但**实测交付调用是 1 个参数**（arguments.length === 1，
 *        单个字符串，mnsv2 形如 "6169c5e84f3937:9a5f7de7303038f3b47a78e47be716e7bec58ccce17d45f99"）。
 *        两处不一致的原因未收口（可能还有一处拼装链被 op53/op46 打断），所以本桩**按实测**写成
 *        接收任意个数参数并记录形状，不做任何两参数假设。
 *      重要：只补这两个，5 段 payload（mnsv2/sign/mns/sdt/fingerprint）就**全部无异常跑完**
 *            （见 verify_hook_stub.cjs / verify_hook_stub_detail.cjs），没有第三处缺口。
 *
 * 设计取舍：
 *   - 默认**宽进**：`fbejkbakrbadskfe` 返回一个可调用的透传 Proxy，属性读取、调用、new 都不炸，
 *     这样即使它对返回值做了本报告没观测到的访问也不会中断。
 *   - 打开 DEBUG 时把每次调用/每次属性访问打到 `window.__XHS_HOOK_LOG`，
 *     方便下一轮定位「还缺什么」。
 *   - 所有实现都幂等：不覆盖已存在的同名函数（真实平台上它们已经存在，本文件只当兜底）。
 */

(function () {
  'use strict';

  var glb = (typeof window !== 'undefined') ? window
          : (typeof globalThis !== 'undefined') ? globalThis
          : this;

  var DEBUG = false;                       // 改成 true 打开日志
  var LOG = (glb.__XHS_HOOK_LOG = glb.__XHS_HOOK_LOG || []);

  function note(kind, name, detail) {
    if (!DEBUG) return;
    LOG.push({ t: Date.now(), kind: kind, name: name, detail: detail });
    if (LOG.length > 2000) LOG.splice(0, LOG.length - 2000);
  }

  /**
   * 透传桩：是一个函数；任意属性读取返回自己；被调用 / 被 new 都返回自己。
   * 这样"返回值不被使用"时它等于不存在，而"万一被用"也不会打断 VM。
   */
  function makePassthrough(name) {
    var target = function () {};
    var proxy = new Proxy(target, {
      get: function (t, k) {
        if (k === Symbol.toPrimitive) return function () { return ''; };
        if (k === Symbol.iterator) return undefined;      // 避免被当成可迭代对象展开
        if (k === 'then') return undefined;               // 避免被 await 当成 thenable
        if (k === 'toString' || k === 'valueOf') return function () { return '[' + name + ']'; };
        if (k === 'length') return 0;
        if (k === 'name') return name;
        note('get', name, String(k));
        return proxy;
      },
      set: function (t, k, v) { note('set', name, String(k) + ':' + typeof v); t[k] = v; return true; },
      has: function (t, k) { note('has', name, String(k)); return k in t; },
      apply: function (t, thisArg, args) {
        note('apply', name, { argc: args.length, argTypes: args.map(function (a) { return typeof a; }) });
        return proxy;
      },
      construct: function (t, args) {
        note('construct', name, { argc: args.length });
        return proxy;
      },
    });
    return proxy;
  }

  /** 幂等安装：已存在就不动（真实页面上它已经由平台 bundle 发布好了） */
  function ensure(name, factory) {
    var existing;
    try { existing = glb[name]; } catch (e) { existing = undefined; }
    if (typeof existing === 'function') {
      note('skip', name, 'already present');
      return existing;
    }
    var fn = factory();
    try {
      glb[name] = fn;
      note('install', name, 'ok');
    } catch (e) {
      // window 上不可写时退化为 defineProperty
      try { Object.defineProperty(glb, name, { value: fn, configurable: true, writable: true }); note('install', name, 'defineProperty'); }
      catch (e2) { note('install', name, 'FAILED: ' + String(e2 && e2.message)); }
    }
    return fn;
  }

  /* ── 1. 第一处缺口：window.fbejkbakrbadskfe()  —— 0 参数，返回值不消费 ── */
  ensure('fbejkbakrbadskfe', function () {
    return function fbejkbakrbadskfe() {
      // 形参：无（VM argc = 0，实测 arguments.length === 0）
      note('call', 'fbejkbakrbadskfe', { argc: arguments.length });
      // 返回值：VM 不读取任何字段（Proxy 五陷阱零触发），给一个透传对象最稳。
      return makePassthrough('fbejkbakrbadskfe:ret');
    };
  });

  /* ── 2. 第二处（也是最后一处）缺口：self.seccallback(...) ──
        `self === window`，所以等价于 window.seccallback。
        这是平台侧的"回传通道"：payload 算完把结果交回来。
        实测交付时是 1 个参数（单个字符串）；静态另有一处 argc=2 的引用点但非交付点，
        因此这里按 **任意参数个数** 处理，只记录形状，不做业务假设。                       */
  ensure('seccallback', function () {
    return function seccallback(a, b) {
      var args = [];
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        args.push({
          t: typeof v,
          len: (v && typeof v.length === 'number') ? v.length : null,
          preview: (function () { try { return String(v).slice(0, 120); } catch (e) { return null; } })(),
        });
      }
      note('call', 'seccallback', { argc: arguments.length, args: args });
      // 实测：这个函数的返回值也没有被消费；返回 undefined 即可。
      return undefined;
    };
  });

  /* ── 3. 兜底：如果后续还缺全局，用 discover_hooks.cjs 迭代出来再加到这里 ── */
  // ensure('<下一个随机名>', function () { return function () { return undefined; }; });

  glb.__XHS_HOOK_STUB__ = {
    version: 1,
    installed: ['fbejkbakrbadskfe', 'seccallback'],
    evidence: 'see offline/hooks/REPORT.md §A–§C',
    debug: DEBUG,
  };
})();

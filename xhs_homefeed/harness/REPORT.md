# 小红书网页端签名 SDK · 本地 Node/jsdom 运行报告

- 工作区：`D:\ds_work\js_reverse_projects\xhs_homefeed\harness\`
- 复现：`node harness\run.mjs`（一条命令，产出 `harness\out\run_result.json`）
- 运行时：Node v24.13.0 + jsdom 29.1.1，UA 固定为 Firefox 152 / Win32（与抓包基线一致）
- 边界：**未修改 `samples/` 任何文件；未向 xiaohongshu.com 发出任何真实请求**（沙箱内 `fetch`/XHR 一律拦断并计数）
- 生成时间：2026-11-23（本机时区 Asia/Shanghai）

---

## 〇、重要更新（02:52 追加）：换一条路已经跑通 `mnsv2`

**不要再用 `sec_scripting_resp_181` 的 payload 去求 `mnsv2` 了** —— 父代理从页面导出的 mns 实体（`signer/mns_code.js`，288 KB，`_0x` 字符串数组混淆）在**本 harness 的 jsdom 环境里可以直接跑通**，只要补 1 个 DOM 宽容 shim：

- 直接跑：`TypeError: Failed to execute 'removeChild' on 'Node': parameter 1 is not of type 'Node'`
- 给 `Node.prototype.{appendChild,removeChild,insertBefore,replaceChild}` 加 try/catch 兜底后：**执行成功，`typeof window.mnsv2 === "function"`**，`removeChild` 兜底命中 **1 次**（这就是唯一缺口）
- 调用结果（`harness/probe_mnscode.mjs` → `out/mns_code_probe.json`）：

| 输入 | 输出 |
|---|---|
| `mnsv2('/api/sns/web/v1/homefeed{}','u1','p1')` | `mns0201_…`，len **128** |
| `mnsv2(sign, md5(sign), md5(path))`（真实 body） | `mns0201_…`，len **136** |
| 同输入连跑两次 | 值不同 → **含随机/时间因子**（非确定性，正常） |

**版本差异**：实测前缀是 `mns0201_`、长度 128/136，而父代理预期 `mns0301_`、len 200 → 说明 `mns_code.js` 是**另一代 mns**（或另一条分支）。服务端是否接受 `mns0201_` 未验证（本环境不发请求，属 S1：能生成，未验被接受）。

`signer/server.mjs` 已改为**优先从 `signer/mns_code.js` 启动**，实测：

```
$ printf '%s\n' '{"sign":"/api/sns/web/v1/homefeed{}","x5":"u1","path":"/api/sns/web/v1/homefeed"}' | node signer/server.mjs
{"ready":true,"mnsv2":true,"source":"signer/mns_code.js:ok","sample":{"prefix":"mns0201_","len":128}}
{"x3":"mns02XX_<TOKEN>","x5":"u1"}
```

即：**Python 侧现在就能拿到 `x3`**，剩下的只是"这个版本的服务端是否认"。下面第一～四节保留 181 payload 的完整诊断（它的结论仍然成立：靠补环境补不出 mnsv2，因为缺的是页面接线）。

---


| 问题 | 结论 |
|---|---|
| payload 能否执行 | **能跑完**（加 1 个 shim 后 `error: none`，319 个 window 函数）；但这是"降级跑完"，不是正常初始化 |
| 原始 payload 直接执行 | **报 `TypeError: func.apply is not a function`**，7 级补环境阶梯（L0→L6）**报错完全不变** |
| 是否定义 `window._webmsxyw` | **否**（`undefined`） |
| 是否定义 `window.mnsv2` | **181 payload：否**（`undefined`）← 但见第〇节：改用页面导出的 `signer/mns_code.js` 已能跑出 `mns0201_…` |
| 是否 hook XMLHttpRequest | **否**：`open/send/setRequestHeader/abort` 执行前后**引用完全相同**（未被替换、未新增） |
| 能否产出 `x-s` | 不能（`_webmsxyw` 不存在） |
| `x-s-common` 入口 | **未找到**：`_xsc / _xscCommon / getXSC / getXsc / xhsCommon / _xhsCommon / xsc / xscSign / buildXsc / _xhsXsc` 全部 `undefined`；window 上没有任何 sign/common 命名对象 |
| 根因层级 | **不是环境项缺失（navigator/canvas/UA/geometry 已排除，见阶梯实验）**，而是 payload 依赖"页面侧接线函数"：一个固定名全局 `self.fbejkbakrbadskfe` + 一个未定义函数被 `X.call.bind(X)` 包裹，缺它们时初始化分支走空 |

> 一句话给父代理：**mnsv2 是"检测到页面接线存在"之后才注册的，靠补 navigator/canvas 这类环境项补不出来；90 分钟内没能拿到 mnsv2，建议直接走"页面出值"路线（下面第四节给了最短抓取姿势）。**

---

## 二、payload 身份

| 项 | 值 |
|---|---|
| 来源 | `samples/sdk/sec_scripting_resp_181.js` → `data.data` |
| 源码落盘 | `harness/sdk_runtime.js`（原样，未改语义） |
| 字节数 | 54 227 B（单行） |
| SHA-256 | `22cd14aa03df448035f85ee655f22c3e5c73962dee7ecacc83558152cb1ef37b` |
| 外层包装 | `{"msg":"成功","data":{"data":"…","secPoisonId":"17d1f219-…"},"code":0,"success":true}` |
| 形态 | `(function(){ function Nami(){…} … })();` — JSVMP：`_ace_` 前缀寄存器/操作码数组 + base64 字节码（`"b"`）+ 字符池（`"d"`，含 `"self"`、`"|"`、`"."` 等），字符串全部运行期拼装，源码里搜不到 `_webmsxyw`/`signSvn`/`x-s-common` |

对照：`sec_scripting_resp_103.js` 在纯 vm 里可跑通，只产出 `_dsf/_dsn/_dsl/_BHjFmfUMEtxhI`（其中 `_BHjFmfUMEtxhI` 是**它自己定义的随机名全局**），同样没有 `mnsv2`。两者是不同代的 payload。

---

## 三、实验记录（证据链）

### 3.1 补环境阶梯：7 级全部同一报错 → 排除"常规环境项缺失"

`run.mjs` 逐级累加补丁，每级用**原始 payload** 重跑：

| 级别 | 补丁 | 结果 |
|---|---|---|
| L0 | 裸 jsdom（仅 url/UA 之外的默认值） | `TypeError: func.apply is not a function` (19 ms) |
| L1 | +`native`（`Function.prototype.toString` 三层伪装、原型链 markNative） | 同上 (8 ms) |
| L2 | +`navigator`（UA=Firefox/152、platform=Win32、oscpu…） | 同上 |
| L3 | +`geometry`+`document`（1920×969、dpr、readyState/visibility/hasFocus） | 同上 |
| L4 | +`perf`+`apis`（timing/navigation、matchMedia/Worker/RTCPeerConnection…） | 同上 |
| L5 | +`canvas`+`crypto`+`storage`（确定性 canvas 存根、getRandomValues） | 同上 |
| L6 | +`errorStack`（Firefox 风格 `fn@url:line:col`） | 同上 (9 ms) |

**判读**：报错位置、耗时量级都不随环境补丁变化 → 缺的不是 `navigator.userAgent` 这类值，而是"调用目标本身不存在"。这也是本节之后所有工作都转向调用链而不是继续堆环境的原因。

### 3.2 诊断副本（不改原始 payload）

`debug_probe.mjs` 在**副本** `out/sdk_debug_*.js` 上给 4 个点插桩，原始 `sdk_runtime.js` 保持逐字节不变：

1. `apply` 操作码（index 22，`func.apply(...)`）
2. `construct` 操作码（index 0，`new (Function.prototype.bind.apply(func,args))`）
3. `window[dict[i]]` 读取
4. `window[key] = val` 写入

### 3.3 捕获到的 5 条真实调用错误（按发生顺序）

| # | 失败调用 | 关键字段 | 判读 |
|---|---|---|---|
| 1 | `div.appendChild(div)` | `msg=The operation would yield an incorrect node tree.` | jsdom 比浏览器严格的层级校验（HierarchyRequestError）。补环境阶段已用 shim 容忍 |
| 2 | `(function anonymous(){ return process.mainModule.constructor._load })()` | `msg=Cannot read properties of undefined (reading 'constructor')` | payload 的 **Node 运行时探测**；浏览器/沙箱里都失败，属预期失败 |
| 3 | `self.fbejkbakrbadskfe()` | `funcType=undefined`、`baseIsWin=true`、`baseSrc=[object Window]`、`argc=0` | **缺一个固定名全局函数**。名称跨 8 次运行**完全稳定**（非随机、非指纹派生）→ payload 里烘死的名字，不是它自己会创建的 |
| 4 | `X.call(window, "6169c5e8…:9a5f9de7…")` | `baseSrc=function bound call(){[native code]}`、`baseProto=Function.prototype`、`argc=2` | 见 3.4，**这是原始 payload 的致命点** |
| 5 | VM 闭包 `function(){_ace_0b80e=…}` 的 apply | `msg=func.apply is not a function` | 与 4 同源，同一条链路的下一次调用 |

### 3.4 致命点定位：`Function.prototype.call.bind(undefined)`

在 realm 内包裹 `Function.prototype.bind` 记录"谁被 uncurried 化"：

```
[bind-call] Function.prototype.call.bind(Date)            ← 正常：Date/RegExp/Image 等
[bind-call] Function.prototype.call.bind(RegExp("\\$[a-z]dc_"))
[bind-call] Function.prototype.call.bind(Image)
[bind-call-NONFN] thisArgType=undefined  ← 给"不存在的函数"做 X.call.bind(X) 的 uncurried 包装
```

- SDK 用的是 `X.call.bind(X)` 这种"防 hook 的 uncurried 调用"套路（把原生方法摘出来，避免后续 `Function.prototype.call` 被改写）。
- 当 `X` 是**本地缺失的页面全局**时，绑定结果是 `Function.prototype.call.bind(undefined)`，一调用就抛 `TypeError`（V8 报 `func.apply is not a function`，因为报错取自外层调用点文本）。
- 该异常**没有**被 payload 自己的字节码 try/catch 兜住（VM 的 `_ace_c45a0` 有 catch 机制，但这条路径不在保护范围内）→ 整个初始化中止，后面的注册逻辑（含 `mnsv2`）全部不执行。

### 3.5 加上 shim 之后：能跑完，但不再注册任何东西

`env/patch_env.mjs` 的 `shims` 特性做了两件事（仅诊断/补环境用，非交付算法）：

- `call/apply.bind(undefined)` → 退化为 no-op 并计数（实测命中 **1 次**）
- `Node.prototype.appendChild` 吞掉 jsdom 的层级异常并计数（实测命中 **1 次**）

结果：`error: none`，`window` 上 319 个函数，但

- `window.mnsv2` → `undefined`
- `window._webmsxyw` → `undefined`
- `XMLHttpRequest.prototype.{open,send,setRequestHeader,abort}` **引用与执行前完全一致**（`replaced:false, added:false`）→ 说明 SDK 的"hook XHR / 注册签名器"这一段根本没走到
- 异步也没有：`probe_async.mjs` 在同步执行后泵 12×120 ms 事件循环，`mnsv2` 依然不出现（排除"注册发生在 timer/回调里"）

**结论**：这条路是"依赖缺失 → 跳过初始化"，不是"跑完就注册"。payload 把 `mnsv2` 的注册放在"确认页面接线存在"之后。

补充排除项（`probe_order.mjs`）：把候选"前序脚本"先在同一 realm 执行再跑 181 —— 都不解决问题：
- `sec_scripting_resp_103.js` → ok，定义 `_dsf/_dsn/_dsl/_BHjFmfUMEtxhI`，再跑 181 仍 `func.apply`
- `sec_ds.js` → ok，定义与 103 同一批 `_BHjFmfUMEtxhI/_initGlobalEvents/…`，再跑 181 仍 `func.apply`
- 两者都没有定义 `fbejkbakrbadskfe`，也没有 `mnsv2`

补充排除项（`probe_defineprop.mjs`）：在 realm 内包裹 `Object.defineProperty` / `defineProperties` 后重跑，`target === window` 的调用 **0 次** → payload 也没有走"defineProperty 静默注册"的路径，同样没有出现"注册失败被吞"的情况。即：它是**根本没执行到注册那一步**。

### 3.6 `xyw` / `mnsv2` / `x-s-common` 三件套

| 目标 | 结果 |
|---|---|
| `_webmsxyw(uri, payload)` | 入口不存在，无法调用；`XYW_` 前缀与 base64 解码无从验证 |
| `mnsv2(sign, x5, md5(path))` | 入口不存在；父代理要求的 `mns0301_` / len 200 **未产出**（不伪造） |
| `x-s-common` 入口 | 10 个常见命名全 `undefined`；window 上没有 sign/common 命名的函数或对象；payload 内也没有该字符串 |

补充（来自浏览器侧已确认的事实 + 本次静态定位）：真实请求头是 `x-s: XYS_…`，而 `vendor-dynamic.js` 里的 `seccore_signv2` 正好产出 `"XYS_" + b64(json({x0,x1,x2,x3,x4,x5,x6,x7}))`：

```js
function seccore_signv2(e, a) {
  var c = e;  // path 或 path+body
  "[object Object]" === (0,window.toString.call)(a) ... else c += JSON.stringify(a) / a;
  var u = md5hex(c);            // x5
  var p = md5hex(e);
  var v = window.mnsv2(c, u, p); // x3  ← 唯一缺口
  var S = { x0: w.i8, x1: "xhs-pc-web", x2: window[w.mj] || "PC", x3: v, x4: a ? typeof a : "", x5: u };
  var R = buildEncSskSign(u); if (R) { S.x6 = R.encSskSign; S.x7 = R.encSsk; }
  return "XYS_" + b64(utf8(JSON.stringify(S)));
}
```

所以：**`x-s` 的产出链已经完整，只剩 `window.mnsv2` 这一个 VMP 实体**；`_webmsxyw`(XYW_) 属于另一代接口，本次不是必需。

---

## 四、下一步可行路线（按性价比排序）

### 路线 A（推荐，30 分钟内可拿到值）：页面里"守株待兔"抓 mnsv2 的注册与调用

既然 payload 在页面里能正常工作，就别在 Node 里重建接线，直接在页面里把 mnsv2 **变成可离线复用的形状**：

1. **抓注册**：`Object.defineProperty(window, 'mnsv2', { configurable: true, set(v) { window.__mnsv2 = v; console.log('mnsv2 set', new Error().stack); } })`，再触发一次 feed 请求（或刷新）。拿到赋值堆栈 → 就是那段"检查接线 → 注册"的代码，把它前面的依赖一起抄出来（这次就能知道 `fbejkbakrbadskfe` 该是什么）。
2. **直接出值**（最快、无需理解 VMP）：在页面主世界执行
   `window.mnsv2(path + bodyText, md5hex(path + bodyText), md5hex(path))`
   → 把 `x3` 回传给 Python；Python 侧自己拼 `XYS_` + 自写 md5/base64 即可（除 x3 外都是纯算法）。父代理已实测"页面真值 x3 → 200，伪造 → 406"，这条链路成立。
3. **顺便确认 x-s-common**：页面里枚举 `Object.getOwnPropertyNames(window)` 里含 `xsc/common` 的对象；`x-s-common` 在当前请求头里存在，若 Python 侧需要它，同样用页面出值。

### 路线 B（若要纯 Node 复现 x3）：补"接线"而不是补环境

- 用同样的 webpack 钩子（父代理已对 `seccore_signv2` 成功过一次）导出 **payload 依赖的前置对象**：在整个 bundle 的模块作用域里搜 `fbejkbakrbadskfe`（注意它可能由 `String.fromCharCode` 拼出来，直接搜会落空 → 改为在页面里 hook `window[fbejkbakrbadskfe]` 的 getter 打堆栈）。
- 拿到后按 `env/patch_env.mjs` 里 `stubs` 的方式注入，再跑 `run.mjs`；若 `mnsv2` 出现，`signer/server.mjs` 立即自动切到可用状态（它已内置同样的 boot 流程，只是现在返回 `mnsv2_unavailable`）。
- 注意顺序纪律：**先 seed（localStorage：`webSsk/b1b1/b1/p1/dsllt/websectiga/sec_poison_id`）→ 再加载 payload → 再出值**；本 harness 已按此顺序实现（`run.mjs` 的 `SEED`）。

### 路线 C（不推荐）：继续在 jsdom 里堆环境
L0→L6 已证明环境项不是瓶颈；继续补 `canvas`/`WebGL`/字体等只会改变 payload 内部指纹值，不会让它开始注册 `mnsv2`。

### 已知边界（本次未做到）
- 未复原 payload 的跳转条件：`fbejkbakrbadskfe` 与那个未定义 uncurried 目标到底是什么语义（需要页面侧堆栈，见路线 A/B）。
- 未产出任何 `mnsv2`/`x3` 值，也未伪造。
- 未验证 `XYW_`（`_webmsxyw` 路径）——本 payload 在 Node 里连注册都没到。

---

## 五、交付物与复现

| 文件 | 作用 |
|---|---|
| `harness/run.mjs` | **主入口**：`node harness\run.mjs` → 抽取 + 7 级阶梯 + 主运行 + 签名探针 + x-s-common 枚举 → `out/run_result.json` |
| `harness/extract_sdk.mjs` | 从 `sec_scripting_resp_181/103` 取 `data.data` 原样落盘 + sha256 |
| `harness/sdk_runtime.js` / `sdk_runtime_103.js` | 落盘的 payload（原样） |
| `harness/sdk_manifest.json` | 源文件/代码的字节数与 SHA-256 |
| `harness/env/patch_env.mjs` | jsdom 环境与 11 组补丁（`native/navigator/geometry/document/perf/apis/canvas/crypto/storage/errorStack/shims`） |
| `harness/sandbox.mjs` | 执行器 + XHR 前后快照 + `XYW_` 信封解码工具 |
| `harness/debug_probe.mjs` | VM 操作码级插桩（构建 `out/sdk_debug_*.js` 诊断副本，不改原件） |
| `harness/probe_global.mjs` / `probe_swallow.mjs` / `probe_shim.mjs` / `probe_async.mjs` | 缺口定位四组实验（访问器探针 / 容错 VM / bind shim / 异步泵） |
| `harness/ladder2.mjs` / `harness/autopatch.mjs` | 自动补缺口尝试（万能桩 + Proxy），含 history |
| `harness/out/run_result.json` | 机器可读全部证据 |
| `harness/probe_mnscode.mjs` | **新增**：跑 `signer/mns_code.js`（页面导出的 mns 实体）+ DOM 宽容 shim，验证 `mnsv2` 可用性、确定性、真实样本输出 → `out/mns_code_probe.json` |
| `harness/out/ladder2.json`、`out/sdk_debug_*.js` | 中间产物（诊断副本） |
| `signer/server.mjs` | 父代理约定的长驻协议：启动 `{"ready":true,"mnsv2":false,"reason":"mnsv2-not-registered"}`；每行输入 `{"sign","x5","path"}` → 输出 `{"x3":null,"error":"mnsv2_unavailable"}`；**mnsv2 一旦在沙箱里注册成功，自动改为返回 `{"x3":"mns0301_…"}`** |

复现要点：
1. `cd harness && npm install`（已装好 jsdom 29.1.1，`node_modules` 在 `harness/`）
2. `node run.mjs` → 期望输出：L0~L6 全 `TypeError: func.apply is not a function`；主运行 `ok` 但 `mnsv2=undefined`；XHR 未 hook；`out/run_result.json` 落盘
3. `printf '%s\n' '{"sign":"/api/sns/web/v1/homefeed{}","x5":"u1","path":"/api/sns/web/v1/homefeed"}' | node ..\signer\server.mjs`

---

## 六、收口（按 skill 格式）

- **到达层级**：S0（payload 可执行，签名值未生成）。`mnsv2` 未注册，`x3` 未产出。
- **当前路线与外部依赖**：R3 补环境（jsdom+vm）。已排除环境值类缺口；剩余依赖是**页面侧接线实体**（`fbejkbakrbadskfe` + 一个 uncurried 目标），只能从页面 bundle/运行时取得。
- **适用范围**：payload `sha256=22cd14aa…`（sec_scripting_resp_181）、jsdom 29.1.1、Node 24.13.0、Firefox-152 UA。
- **结论强度**：`排除`（环境值不是瓶颈：7 级阶梯同错）；`观察+证明`（缺 `self.fbejkbakrbadskfe`、`call.bind(undefined)` 致命、XHR 未 hook、mnsv2 未注册，均有插桩证据）。
- **失效条件**：payload 版本变化（sha256 变）、页面接线方式变化、或小红书把 `mnsv2` 改成运行时下发。

> 建议父代理下一步：走路线 A 的第 2 步（页面出 `x3`），或路线 A 第 1 步（`defineProperty` 守 `mnsv2` 拿注册堆栈）后再回到本 harness；`signer/server.mjs` 已按约定就绪，mnsv2 一到位即可无缝切到纯 Node 出值。

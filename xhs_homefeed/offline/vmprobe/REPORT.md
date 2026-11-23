# mnsv2 JSVMP 纯 Node 动态插桩报告

目录：`D:\ds_work\js_reverse_projects\xhs_homefeed\offline\vmprobe\`
约束遵守：零真实请求、零浏览器、`samples/` `harness/` `signer/` 只读（`signer/mns_code.js` 仅在 `--entity` 对照里 `readFileSync` + `runInContext`，未修改）。

---

## 0. 结论先行（一句话）

`scripting_mnsv2.json` 这份 `type=mnsv2` payload **不是 `window.mnsv2` 的安装器**，而是一套「宿主环境审计器」：它建 13 个 `__plugin*` 探针、跑完、把审计令牌 `<14hex>:<62hex>:` 交给一个宿主回调，然后**同步结束，返回 `undefined`，全程不向 `window` 写任何东西**。所以「补环境 → 等它注册出 `window.mnsv2`」这条路在这份 payload 上不成立，不是补得不够多的问题。

依据强度（观察 / 支持 / 排除 / 证明）：

| 结论 | 强度 | 依据 |
|---|---|---|
| payload 在纯 Node 里能**跑完**（不再崩） | **证明** | R3 起 `stage=post-load`，576 次 VM 内调用，无未捕获异常 |
| 它**不安装** `window.mnsv2` | **证明** | 三路取证：`win_set` 事件 0 条；IIFE 返回值 `undefined`；`--no-trace`（不用 Proxy）结果相同 |
| 它是**环境审计器**而非注册器 | **支持** | IIFE 结束时局部表恰为 13 个 `__plugin*` + `root`；令牌格式 `<ts>:<hash>:`；读值顺序与自动化标记清单 |
| `mns0201_` / `mns0301_` 的差别是**程序代次**，不是环境评级 | **支持（强）** | 同一实体跨 7 级补丁阶梯、跨不同输入前缀恒定；两代信封尺寸类别不同（144B vs 92B，不是同一信封的字段变化） |

**a / b 未达成**，最后一轮未满足的依赖见 §6。

---

## 1. 复跑

```powershell
cd D:\ds_work\js_reverse_projects\xhs_homefeed

# 生成插桩副本（只读原样本）
node offline/vmprobe/instrument.mjs

# 一条命令出结果（a/b 验收口径）
node offline/vmprobe/run.mjs "<sign_string>" <x5> <pm>
#   → {"x3":"…"} 或 {"error":…,"lastMissing":…}
#   当前实际输出：见 §7 原样粘贴

# 逐轮复现（每轮只加一层，见 §3）
node offline/vmprobe/run.mjs "/api/sns/web/v1/homefeed{}" b59db743d13851dd0ee28e72cc8c936f 6cb167ba87e1a756420d916fc234803c --layer=0
node offline/vmprobe/run.mjs … --layer=1
node offline/vmprobe/run.mjs … --layer=3 --patch=1
node offline/vmprobe/run.mjs … --layer=3 --patch=2
node offline/vmprobe/run.mjs … --layer=3 --patch=3 --no-trace
node offline/vmprobe/run.mjs … --layer=3 --patch=3 --hook=fn      # 钩子返回值矩阵

# 静态旁证
node offline/vmprobe/disasm.mjs 0 70          # 字节码反汇编（含 window[d] 等操作数解码）
node offline/vmprobe/mns_compare.mjs          # mns0201/mns0301 版式对比
```

---

## 2. payload 结构（静态）

- 外层：`(function(){ function Nami(){…} ; Nami()(window,{"b":<38084B base64 字节码>,"d":<285 项常量表>}); })();`
- VM：5643 条指令 × 5 字段 `[opcode, a, b, c, d]`，43 种 opcode 在用。
- 操作数种类表 `_ace_30a6`（**这条之前被搞错过，值钱的修正**）：

| kind | 语义 | 实现 |
|---|---|---|
| 0 | `undefined` | 外层 IIFE 第 3 参 |
| 1 | 寄存器 `_ace_beb2d[i]` | |
| 2 | `arguments[i]`（引用） | |
| 3 | **作用域链名字查找** `_ace_e85c3(d[i])` | 不是 window！ |
| 4 | **`window[d[i]]`**（宿主全局读） | `_ace_ec373(0, window, d[i], 1)` |
| 5 | `this` | |
| 6 | `d[i]`（可写常量槽） | |
| 7 | `arguments`（常量） | |
| 8 | 局部表 `_ace_c21d9[i]`（本构建 isRef=0） | |

- 名字全是运行时拼的：`d` 表 80 个字符串里 78 个是**单字符**（`Q W E R … 0 1 2 3 _`），所以 `fbejkbakrbadskfe` / `mnsv2` / `0301` 这类标识符**在文件里搜不到字面量**，只能靠运行时抓。

---

## 3. 每轮补丁 → 报错变化 → 结论（可复跑）

| 轮 | 施加的补丁 | 第一个"致命"调用 | VM 抛错序列（按发生顺序） | 结论 |
|---|---|---|---|---|
| **R0** | `--layer=0`：裸 vm 全局，只挂 `window/self` | **pc=62** `call` on `d_key=fbejkbakrbadskfe`，`funcType=undefined`，`d_thisIsWindow=true`，`argc=0`，`d_isRef=1` | `navigator.platform`(pc68) → `document.createElement`(pc64) → `process is not defined`(pc137) → `RegExp` 非法 flags `vm\|repl\|bootstrapNodeJSCore\|tryModuleLoad\|evalmachine\|runInContext`(pc150) → `Bind must be called on a function`(pc58) → 最终 `func.apply is not a function`(pc1216/1079) | 与本任务"已知事实 1"完全一致；被调值确实是 `undefined`，`ref` 是描述对象四字段 |
| **R1** | `--layer=1`：最小 DOM/存储/性能桩 | **pc=153** `call` on `d_key=remove`，`d_thisIsWindow=false`，`funcType=undefined` | 少了很多 `createElement`；`remove` 新出现 | 不是宿主钩子缺失，是我元素桩缺 `ChildNode.remove()` |
| **R2** | `PATCH-1`：元素面补齐（`remove/insertAdjacentHTML/matches/classList/attributes/parentNode/getRootNode…`） | 回到 **pc=62** `fbejkbakrbadskfe` | `remove` 报错消失 | DOM 面够了；真正的第一道缺失项就是 `window.fbejkbakrbadskfe` |
| **R3** | `PATCH-2`：`window.fbejkbakrbadskfe = ()=>undefined` + `window.seccallback = ()=>undefined` | **无**（`failCount=1`→0，`stage` 从 `payload-load` 变 `post-load`） | 只剩 3 条 VM 内部 catch 的探测异常（`RegExp '$[a-z]dc_'`、`process`、`.stack`） | **payload 跑通了**。但 `typeof window.mnsv2 === "undefined"` |
| **R4** | `PATCH-3`：`Window/Location/Navigator/Document/Element…` 全部做成 function，并把 `globalThis`/`navigator`/`document`/`location`/`screen` 的原型接到对应 prototype | 无 | 同上 | 读值从 `Window/Location/Navigator: undefined` 变 `function`，但 **结果不变**：仍不注册 |
| **R5** | 钩子返回值矩阵 `--hook=undefined/string/number/true/obj/fn` | 无 | 无 | **6 种返回值结果完全相同**：`fbejkbakrbadskfe()` 的返回值不参与注册决策（是 canary / 埋点，不是"返回实体"的钩子） |
| **R6** | `--no-trace`：去掉 window Proxy，用真 global | 无 | 无 | 结果不变 → **不是 Proxy 破坏了身份判断** |

---

## 4. 插桩器（`instrument.mjs`）注入点

生成 `out/mnsv2.instrumented.js`（`out/manifest.json` 记录每个锚点命中数，全部 `=1`，否则拒绝生成）：

| ID | 位置 | 作用 |
|---|---|---|
| P1 | `_ace_e85c33` 之前 | 定义探针 `__P`（在 VM 闭包内，可直接读 `_ace_51303/_ace_beb2d/_ace_ba023/_ace_c21d9/_ace_2c26d`） |
| P2/P3 | 主分发 `_ace_62a26` + 嵌套执行体 `_ace_b1eb1` | 环形飞线（最近 64 条 pc:opcode）+ `try/catch` 失败快照（`invoke_fail`） |
| P4 | 操作数 kind 4（`window[d[i]]`） | 记录全局名、`typeof`、值摘要、前缀 pc |
| P5 | `_ace_e85c3`（作用域链名字查找） | 记录命中/未命中 + 当前作用域键 |
| P6/P7 | `call` / `new` 指令 handler | 记录描述对象四字段真实值、`argc`、`argTypes`、返回值、飞线 |
| P8 | IIFE 尾部 `return _ace_62a26(...)` | 记录最终返回值 + 局部表/作用域表内容 |

日志只落盘（`out/run-L*-<ts>.log`），stdout 只有一行 JSON。所有探针在异常时**先记录再 `throw` 原异常**，不改变 VM 控制流。

---

## 5. 反推出的宿主钩子契约

### 5.1 `window.fbejkbakrbadskfe()` — **唯一的硬缺失项**

```
调用点：pc=62  opcode=24 (call)
描述对象：{ _ace_45681: 0, _ace_72e9: window, _ace_79887: "fbejkbakrbadskfe", _ace_0d6ab: 1 }
解引用后：func = window["fbejkbakrbadskfe"] = undefined
参数：argc=0
期望：typeof === "function"（否则 `func.apply` 立即 TypeError）
返回值：不需要（6 种返回值测试结果一致，见 R5）
```

- 名字是**运行时用单字符常量拼出来的**（`d` 表只有单字符），所以 `grep fbejkbakrbadskfe samples/` 只命中 1 处，且是上一轮实验日志 `harness/out/ladder2.json`——**它是这份 payload 自带的名字，不是逐会话随机**（同一名字在两次不同会话的样本里一致，推翻 README 里"钩子名每次会话随机"的说法）。
- 它不在 `vendor-dynamic.js`、也不在 `ds` payload 的导出名里。

### 5.2 `window.seccallback` — 协议接线的存在性探测

`vendor-dynamic.js` @228579 里，`updateSign()` 在请求 `/api/sec/v1/scripting` **期间临时**写 `window["seccallback"] = async (...) => {...}`，请求回来 `delete window[p]`。payload 只是**读一下它是否存在**（`typeof` 判定），不调用。所以"页面正在走 scripting 协议"这件事被当作真页面的证据之一。

### 5.3 读值清单（真页面应该是什么样）

`self.X / window.X` 的完整读取顺序（R6 日志，49 条去重）：

```
self → Math → self → require(undefined) → document → navigator → location
→ Object → Window → window → String → escape → Array → Boolean → Date → RegExp → JSON → Function
→ Location → Navigator → encodeURIComponent → "undefined" → console
→ seccallback → window → navigator → document → navigator
→ _phantom / __nightmare / _selenium / callPhantom / callSelenium / _Selenium_IDE_Recorder / external
→ constructor → fbejkbakrbadskfe → Image ×2 → mnsv2
```

判读：
- `require`、`_phantom`、`_selenium`、`external` 等**在真浏览器里也是 undefined**，属于自动化标记探测，**必须保持缺失**（"正确缺失"，别补）。
- `Window/Location/Navigator` 在真浏览器里是构造器 → 已在 PATCH-3 补成 function，但**不影响注册**（R4），说明构造器身份不是闸门。
- 最后读的是 `window.mnsv2` 自己（存在性判断），随后**没有任何写入**。

### 5.4 它到底"算"出了什么

最后一次业务动作（pc 1194→1216）：

```
pc=1204  Array.join(":")  →  "6169c5e84f3937:9d5f7de7303038f3b47a78e47be756e7bec58ccce17d45f9:"
pc=1216  Function.prototype.call.bind(undefined).call(<plain object>, "<token>")
```

即：把 `<14 hex>:<62 hex>:` 这个**环境审计令牌**交给一个 bound-call 转发的宿主回调。上一轮实验（`harness/out/ladder2.json`）在同一位置抓到过 `6169c1e84f3937:9a5f…` 同格式令牌 → 格式稳定，内容随环境/随机变化。

IIFE 结束时（P8）：`retType: undefined`，`localKeys = [__pluginElementAppend, __pluginElementCreate, __pluginElementRender, __pluginElementTagname, __pluginErrorStack, __pluginImageCreate, __pluginNodeJs, __pluginPlatform, __pluginWindowPrototype, __pluginReadOnlyAppCodeName, __pluginReadOnlyPlatform, __pluginReadOnlyUserAgent, __pluginWebdriver, root]`，`scopeKeys = ["0"…"13"]`，`scopeWinSelf = false`。

→ 13 个探针 = 环境审计；**没有一个是"签名实体"**。

---

## 6. 还差什么（明确、可执行）

按"如果还要继续"的顺序：

1. **`window.mnsv2` 不是这份 payload 装的。** 装它的是页面侧接线：`vendor-dynamic` 的 `seccore_signv2` 里 `var v = window.mnsv2(c,u,p)` —— 它只**读**。同族更大的实体 `signer/mns_code.js`（288KB，module 4455）才是 `globalThis.mnsv2` 的写入者，`signer/sdk_env.cjs:100` 就是 `const fn = globalThis.mnsv2`。所以要么拿到**同一代的实体文件**（会 `window.mnsv2 = …` 的那份，不是 `mnsv2` 这个审计 payload），要么在页面里出值。
2. **审计令牌的接收方**没复原：`<14hex>:<62hex>:` 交给 bound-call 转发后 `ret=undefined`，我们没有它的**语义契约**（谁消费、是否回写 `window.mnsv2`）。这是唯一还可能"补一发就通"的口子，但需要拿到同会话的 `type=sign` / `type=sdt` payload 才能对齐（本任务输入里没有）。
3. 若坚持"审计必须通过"：`__pluginErrorStack` 依赖 `Error.stack` 文本，`__pluginWindowPrototype` 依赖 `window` 的原型链归属；当前 Node(V8) 下这两项与 Firefox 基线必然不同（`Error.stack` 格式、`Function.prototype.toString`、`document.all` 语义）。这属于 [原始 SDK 运行](../../../.dsh/skills/hello-js-reverse-skill/references/original-sdk-runtime.md) §"沙箱原生性" 那一类，不是补 DOM 桩能解决的。
4. 已知**不需要**再试的（已排除）：UA/platform/webdriver/硬件参数、`b1`/`webSsk`、`__bc` 注入、`Reflect` 补丁、未定义全局返回可调用 stub、DOM 宽容 shim、`Window/Location/Navigator` 构造器身份、`fbejkbakrbadskfe` 的返回值、window Proxy。

---

## 7. 原样输出（未润色）

### 7.1 `node offline/vmprobe/run.mjs "<sign>" <x5> <pm>`（默认 layer=3 patch=3）

```json
{"ok":false,"typeofMnsv2":"undefined","error":"window.mnsv2 is not a function","stage":"post-load","throws":["Invalid flags supplied to RegExp constructor '\\$[a-z]dc_' @pc=1027 instr=[0,6,106,0,4]","process is not defined @pc=137 instr=[24,6,94,0,8]","Cannot read properties of undefined (reading 'stack') @pc=77 instr=[44,6,198,0,4]"],"pc":77,"instr":[44,6,198,0,4],"log":"…\\out\\run-L3-…log","final":{"retType":"undefined","scopeKeys":["0","1","2","3","4","5","6","7","8","9","10","11","12","13"],"localKeys":["__pluginElementAppend","__pluginElementCreate","__pluginElementRender","__pluginElementTagname","__pluginErrorStack","__pluginImageCreate","__pluginNodeJs","__pluginPlatform","__pluginWindowPrototype","__pluginReadOnlyAppCodeName","__pluginReadOnlyPlatform","__pluginReadOnlyUserAgent","__pluginWebdriver","root"],"scopeWinSelf":false,"d8":285},"windowReads":3,"missingOnWindow":[],"functionOnWindow":[],"invokeCount":576}
```

### 7.2 R0（复现"已知事实 1"）

```json
{"ok":false,"typeofMnsv2":"undefined","error":"func.apply is not a function","stage":"payload-load","pc":1079,"instr":[24,6,94,0,5],"lastMissing":"fbejkbakrbadskfe","lastMissingDetail":{"pc":62,"mode":"call","funcType":"undefined","d_const":"number:0","d_this":"obj:[object Object]","d_thisIsWindow":true,"d_key":"fbejkbakrbadskfe","d_keyType":"string","d_isRef":true,"argc":0,"argTypes":[],"ring":"43:33,44:53,45:8,46:8,47:8,48:8,49:8,50:8,51:8,52:8,53:8,54:8,55:8,56:8,57:8,58:8,59:8,60:25,61:28,62:24"},"failCount":2,"invokeCount":246}
```

### 7.3 钩子返回值矩阵（R5）

```
hook=undefined  typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
hook=string     typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
hook=number     typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
hook=true       typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
hook=obj        typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
hook=fn         typeofMnsv2=undefined  err=window.mnsv2 is not a function  ok=False
```

---

## 8. `mns0201_` 与 `mns0301_`：程序代次，不是环境评级

### 8.1 版式对比（`mns_compare.mjs` 实测）

| 来源 | 总长 | 前缀 | body 长度 | padding | 解码字节 | mod 16 |
|---|---|---|---|---|---|---|
| 站点真实、服务端 **200**（`samples/homefeed_request_248.json` 的 `x-s` 反解） | **200** | `mns0301` | 192 | 无 | **144** | **0**（= 9 个 AES 块） |
| 本仓库另一代实体 `signer/mns_code.js`、服务端 **406**（`signer/out_x3.txt`） | 132 | `mns0201` | 124 | 有 | **92** | **12**（非块对齐） |

### 8.2 判定：**程序代次（版本）**

依据（按强度）：

1. **同一实体的前缀跨环境恒定**。`mns_code.js` 在 README §6 记录的 7 级 jsdom 补丁阶梯里，以及本报告 R0–R6 各种环境组合下，只要出值就是 `mns0201_`；同一实体的 body 长度还随**输入**变（128 / 136 / 132 都出现过）而前缀不变 → 前缀不跟环境走，跟二进制走。**（支持，强）**
2. **两代信封尺寸类别不同**：144B（块对齐）vs 92B（非块对齐），相差 52B ≈ 3.25 个 AES 块。若是"环境评级"，评级值只会改变**字段内容**，不会让整个信封改变块数并改变填充规则。**（支持）**
3. **改环境不翻前缀**：README §6 的实验（页面内删 `__bc` / 改 `_dsn`/`_dsl`/`_dsf`、干掉 canvas/audio/getComputedStyle）前缀仍是 `mns0301_`，且当次会话 `__bc` 长度 2466 vs 7558 也不影响前缀。**（支持）**
4. 反向排除：若是"环境评级决定前缀"，`type=mnsv2` 的审计令牌（`<14hex>:<62hex>:`，见 §5.4）里必然有那么一位被拿去当"评级"，但 R5 显示钩子返回值（最可能承载评级的通道）对结果**零影响**，且 payload 压根不出 x3。**（排除）**

**强度落点**：`程序代次` = 支持（强），不是"证明"——证明需要同一代两次不同环境出值后前缀仍一致且密文可解；本机拿不到 `0301` 那一代的可执行实体，这一条只能停在"多组环境证据一致"。

---

## 9. 产物

| 文件 | 说明 |
|---|---|
| `instrument.mjs` | 生成插桩副本 `out/mnsv2.instrumented.js` + `out/manifest.json`（锚点命中数必须全为 1） |
| `run.mjs` | 一条命令跑 payload：`{x3}` / `{error,lastMissing,…}`；`--layer/--patch/--hook/--no-trace/--entity` |
| `disasm.mjs` | 字节码反汇编（解出 `window[d]`、作用域名、常量槽） |
| `mns_compare.mjs` | `mns0201_`/`mns0301_` 版式与字面量检索 |
| `out/mnsv2.instrumented.js` | 插桩副本（只读样本的复制品） |
| `out/run-L*.log` | 每轮探针日志（读值全量、作用域未命中、call/new 明细、失败快照、throws） |
| `out/manifest.json` | 插桩元数据 + 源样本 sha256 |

## 10. 收口五项

- **到达层级**：S1 边缘。payload 侧：纯 Node 完整执行（证明）；产物侧：本 payload 不出 x3（证明）。`x3=mns0301_…` 未达成。
- **当前路线**：R3（vm + 手补环境 + 源码级插桩诊断），无外部依赖、无浏览器、无网络。
- **适用范围**：`scripting_mnsv2.json`（54227B，sha256 见 `out/manifest.json`），2026-11-23 抓取的那份。
- **结论强度**：关键结论均标注了 观察/支持/排除/证明；"审计器不注册"为证明级，"代次"为支持（强）。
- **失效条件**：站点换 payload（`b` 字节码变）→ 所有 pc 坐标失效，但插桩锚点（7 个源码片段）在 Nami 家族里稳定，`instrument.mjs` 会自检命中数并拒绝误改。

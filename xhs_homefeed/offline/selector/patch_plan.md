# S2 装载点改造计划（mns 安装器接受外部程序缓冲）

- 目标文件（只读）：`signer/mns_code.js`（288 347 字符 / 288 362 字节，单行）
- 产物目录（自建）：`offline/selector/`
- 约束：零网络、零浏览器、`samples/` `signer/` `harness/` `offline/hooks/` `offline/vmprobe/` 只读未改
- 复跑：`node offline/selector/run.mjs`（一命令跑完 A 回归 + B 外部程序两例；`out/run.json` 落盘全量）
- 结论强度：**装载能力 = 证明（S1）**；`mns0201_` 值服务端是否接受不在本轮范围（README §6 记 406）

---

## 0. 一句话

`_0x30754b` **不是**被赋值的变量，而是编译器 `_0x1233dd` 的**第一个形参**；它一路来自调用点那个 `__$c` **字符串字面量**（hex 原文），不是编译产物。
因此唯一的程序入口就是 `var __$c = '<hex>'`（@53996）与 `glb['_AUuXfEG27Xa3x'](__$c,[…env…])`（@287142）这两处——把它们之间的值换掉，就等于给安装器换程序。

---

## 1. 定位：`_0x30754b` 从哪来

### 1.1 文件骨架（9 条顶层语句，`probe_01_toplevel.cjs`）

| # | 偏移 | 长度 | 内容 |
|---|---|---|---|
| 0 | 0 | 1662 | `var _0x5ae8=[…184 项字符串表…]` |
| 1 | 1662 | 118 | `var _0xc8b2=function(i){return _0x5ae8[i]}` |
| 2 | 1780 | 22 | `var _0xe762c0=_0xc8b2` |
| 3 | 1802 | 477 | 字符串表轮转 IIFE |
| 4 | 2279 | 53 | `var glb = typeof window==='undefined'?global:window` |
| 5 | **2332** | 51664 | **`glb[_0xe762c0(0x73)] = function(_0x1f8d7a,_0x4ede15,_0xb2668e){…}`（安装器本体）** |
| 6 | **53996** | 233096 | **`var __$c = '<233082 hex>';`（程序字面量，内容 54008…287090）** |
| 7 | 287092 | 50 | `var glb=…`（同名 var 再赋值一次，值相同） |
| 8 | **287142** | 1205 | **`glb['_AUuXfEG27Xa3x'](__$c,[,,typeof globalThis!==…])`（调用点，env 数组 @287169）** |

运行期确认（`probe_14_offsets.cjs`）：`_0xc8b2(0x73) === '_AUuXfEG27Xa3x'`、`_0xc8b2(0x64) === '__bc'`。
即安装器的**发布名**是 0x73 号字符串，而 0x64 号字符串是它存程序的字段名。

### 1.2 `_0x30754b` 的真实身份 = 形参，不是赋值

```
_0x1233dd(_0x30754b, _0x1019bd, _0x3064f2, _0x26e9ab, _0x5d7e17, _0x2c01e5, _0x469ec1, _0x1e438f)   @22869
           ^^^^^^^^^ 形参 1 = 程序 hex 全文
```

调用链（每个箭头都能用 `probe_14_offsets.cjs` 打印的偏移复跑验证）：

```
@287142  glb['_AUuXfEG27Xa3x'](__$c, [ …env… ])
            │  __$c = 字面量 @54008…287090（233082 hex = 116541 字节）
            ▼
@2352    installer function(_0x1f8d7a, _0x4ede15, _0xb2668e)      _0x1f8d7a = 程序
            ├─ @15946  this[_0xc8b2(0x64)] = _0x1f8d7a            → window.__bc = 程序（旁路存证，不参与编译）
            ▼
@22794   return _0x31ad27(_0x1f8d7a, codeStart, codeLen/2, [], env, third)
            ▼
@52754   function _0x31ad27(_0x541033, …)                           _0x541033 = 程序
            ├─ 状态机（派发串 '3|1|2|0|4|5'）
            │   case'1'  env.d=0; env.$0=env; env[1]={}             ← 建作用域链根
            │   case'2'  frame={}; depth = env.d+1
            │   case'0'  frame['$'+depth]=frame; for i<depth: frame['$'+i]=env['$'+i]   @53073
            │   case'4'  frame.length=args.length; frame[i]=args[i]
            ▼
@~53100 case'5'（函数尾部）: return … _0x1233dd(_0x541033, …, _0x5f1d55, …, null)[1]
            ▼
@22869   function _0x1233dd(_0x30754b, …)                            _0x30754b = 程序
```

### 1.3 为什么说"来自字面量而不是编译结果"

- `_0x1233dd` 的第一件事就是按 **hex 字符对**读：`parseInt(''+_0x30754b[i]+_0x30754b[i+1],16)`（@23927/@23949）。字节流来自形参本身。
- 编译产物是另外两个东西：`_0x390b16 = {p:[], q:[]}`（@21941 起填充：`p` = 常量/字节值数组，`q` = 每个分组的 `[from,to)`），以及按 pc 建出来的闭包 `_0x57c9e7 = function _0x30ce91(){…}`（@24086 附近）。它们都是 `_0x30754b` 的**下游**。
- 所以"改造安装器"这件事只有两个语义位置：**换 `__$c` 的值**（唯一），或换 `_0x1f8d7a` 的实参。二者是同一处。

---

## 2. 装载点清单（所有"程序来源"写死的位置）

| # | 偏移 | 代码 | 角色 | 能否在不改语义下换成外部 hex |
|---|---|---|---|---|
| P1 | **53996 / 内容 54008–287090** | `var __$c = '<233082 hex>';` | **唯一程序字面量**（VTKBBQFM 容器） | **能** —— 只替换引号之间的内容（默认改法） |
| P2 | **287142 / env@287169** | `glb['_AUuXfEG27Xa3x'](__$c,[…26 槽…])` | 程序的**入参处** | 能（但不必动；env 是另一条轴） |
| P3 | 15946 | `this[_0xc8b2(0x64)] = _0x1f8d7a` | 把程序回写到 `window.__bc`，**不参与编译** | 不用改；它是"程序确实换掉了"的**防回落锚点** |
| P4 | 22794 / 53073 / 22869 | `_0x31ad27(_0x1f8d7a,…)` → `_0x1233dd(_0x30754b,…)` | 纯透传 | 不用改 |

**没有**其它程序来源，已逐项排除：

- `String.raw`、`__makeTemplateObject`：全文 **0 命中**。
- `__bc` 在源码里只出现 **1 次**（@1413，位于字符串表 `_0x5ae8` 内），是**名字**，不是数据。
- `_0x5ae8` 184 项里最长的是 21 字符（`[object\x20Arguments]`），无一可当程序。
- 容器**内部**没有再嵌第二份程序：整份 hex 里 `56544b424251464d`（magic）只出现 **1 次**。
- 容器常量池之后还有 **17 317 字节**（`out/run.json` → `loadPoint.container.tailBytes`）**安装器从不读取**（解析到 `q` 分组结束就 `return`）。它是死区/别的代的余量，不是装载点；但**属于** hex 的一部分，喂外部程序时必须同样带全（否则是残缺容器）。

---

## 3. 改法（默认 literal，备选 global）

### 3.1 `mode:'literal'`（默认，最高保真）

```
var __$c = '<原 233082 hex>';     →     var __$c = '<外部 hex>';       // 引号、分号、位置都不动
```

**为什么不改变原有语义**（transform-validation 第 2 级：行为相同）：

1. 被改的只有**一个字符串字面量的内容**；`__$c` 的声明位置、作用域（eval 顶层 `var` → `window.__$c`）、读取次数（1 次，@287142）都不变。
2. 替换前后的字符串都是**原始字符串**，没有任何对象身份/枚举面差异（对比 §3.2、§3.3 的两种改法，它们都会扰动输出）。
3. 机械自检 `verifyPatch()`：把外部 hex 还原回去必须与原文**逐字节相同**（`restoredEqualsSource:true`，`288347 === 288347`）；且原文那串 hex 必须已不在副本里。
4. 行为自检：喂回安装器自带程序时，**改造副本输出 === 原文输出，逐字节相同**（`run.mjs` 用例 A0 vs A1：`mns0201_bLFaAYrxu2KDBSpBKf…`，len 136）。为此把随机源钉死：`Math.random` 走固定序列、`Date.now()`/`new Date()`/`performance.now()` 全部固定（`lib/env.cjs` 的 `freeze`）。

### 3.2 `mode:'global'`（省内存 / 超大程序）

```
var __$c = '<hex>';   →   var __$c = __MNS_EXT_PROGRAM__;    // eval 前 window.__MNS_EXT_PROGRAM__ = hex
```

语义上等价（同一个字符串值），但**实测会扰动输出**：程序会枚举 `window` 自身面，多一个全局键就换一个结果。
证据：`A1b` → `mns0201_Vy/nmGbKqjywI0NjnA…` ≠ `A0`。
→ 只在"程序大到不想拼 23 万字符副本"时用，且**不能**用来做回归等价证明。

### 3.3 诊断用 `wrapEnv`（env 数组套透明 Proxy）同样会扰动

`A1c` 输出与 `A1b` 相同（`Vy/nmGb…`）而不同于 `A0`，说明扰动来自**观测手段本身**（env 数组的对象身份/被程序自身读取），不是来自 literal 置换。
→ `observeEnv`/`envOverrides` 只在**诊断轮**开，不参与回归基线。

### 3.4 为什么不用 Proxy 拦截 `glb[...]`

不需要：安装器与解释器完全按原样执行，程序只是一个字符串参数。
而且拦截 `glb[...]` 会改变调用者身份（`this`）与 `typeof` 观测面，属于"多改一处无收益"。

---

## 4. 回归证据（`node offline/selector/run.mjs` → `out/run.json`）

| 用例 | 内容 | 结果 |
|---|---|---|
| **A0** | 原文（0 改造）+ 自带程序，冻结随机源 | `mns02XX_<TOKEN>`（len 136） |
| **A1** | 改造副本 + 外部喂入**自带程序** | 与 A0 **逐字节相同**；`prefixOk=mns0201_`、`lenOk=true`、`antiFallback={__$c==input, __bc==input}`、`globalsAdded=24` |
| A1b | global 模式对照 | `mns0201_Vy/nmGb…`（≠A0，记录扰动） |
| A1c | literal + env Proxy 对照 | `mns0201_Vy/nmGb…`（≠A0，记录扰动） |
| A2 | 自带程序 env 槽位并集（6 轮） | `[2,3,4,8,10,11,12,16,17,18,20,21,22,24]`（随机分支下偶发还读 25） |
| C1 | 负向：奇数长度 | `EXTERNAL_PROGRAM_REJECTED:input_odd_hex_length(1001)`（stage=static） |
| C2 | 负向：篡改 magic | `…container:bad_magic(got "?TKBBQFM" 00544b42…, want "VTKBBQFM")` |
| C3 | 负向：截断 code 段 | `…container:code_section_overruns_buffer(code_end=3300 > total=600)` |
| C4 | 负向：非 hex | `…input_non_hex_chars` |

→ 拒绝阶梯确实可区分"输入形态 / 头字段 / 段越界 / 解释器"四层，且**不会**静默按内嵌程序跑（`antiFallback.__bc==input` 恒为必过条件）。

> 注意：`mnsv2()` 每次调用都会推进随机源，**一次装载只能取一个值**；回归比较必须对比"同一个装载的同一次调用"。

---

## 5. 外部程序实测（`page_state.json`）

### 5.1 容器格式（从安装器自身解析顺序反推，`lib/container.cjs`）

```
偏移(字节)            字段                       本项目实测
0..8                 magic  "VTKBBQFM"           三份程序都命中
8                    version(丢弃)                0
9..12                跳过                           —
12..16               XOR key（每字节取低 2 bit）   自带=0x6b / page.bc=0x1f / page.c=0x79（用于常量池字符串解码）
16..24               跳过                           —
24..28               u32 codeLen(以 hex 字符计)    自带 188046 / page.bc 3244 / page.c 2250
28..                 code 段（codeLen/2 字节）     自带 94023 B / page.bc 1622 B / page.c 1125 B
28+codeLen/2         u16 常量分组数                自带 319 / page.bc 55 / page.c 12
其后                 每组 = varint count + count×varint；q[] 记 [from,to)
之后剩余             tail（安装器不读）            自带 17317 B / page.bc 150 B / page.c 0 B
校验失败即：`throw new Error('err:d93135:'+<前 8 字节 ascii>)`   @20883
```

### 5.2 用例 B 的真实输出

| 用例 | 静态检查 | 运行结果 |
|---|---|---|
| **B1 `page.__bc` 7558 hex / 3779 B** | ✅ 通过（magic/版本/key/code 1622 B/常量 55 组 1922 值/tail 150 B） | ❌ `EXTERNAL_PROGRAM_REJECTED:runtime_error(TypeError: function encodeURIComponent() { [native code] } is not a constructor)`，`stage=2.interpreter`，`antiFallback` 两项 `true`（`__$c`/`__bc` 都是 7558 → **没有回落**） |
| **B2 `page.__c` 2466 hex / 1233 B** | ✅ 通过（code 1125 B / 常量 12 组 66 值 / tail 0） | ❌ `EXTERNAL_PROGRAM_REJECTED:runtime_error(TypeError: Cannot use 'in' operator to search for 'undefined' in 0)`，`stage=2.interpreter`；失败早于任何 env 槽位读取 |
| B3 同 B1 但把 mns 槽 5 换成构造器桩 | — | 前进一格：改为读槽 3（`undefined`）的 `.body` → 说明它要的是 **document 类** |

**结论（强度：证明）**：安装器**确实接受了**外部程序——容器被校验、被编译、被执行（窗口上多出 4~6 个随机名函数/数字全局，见 `globalsAdded`），`window.__bc` 也如实等于外部 hex。
拒绝发生在**解释器阶段**，不是"没换进去"。

### 5.3 env 槽位差分表

env 槽位 = 调用点数组下标（`envArrayAt=287169`），VM 用 `frame.$0[i]` 取。

| 槽 | 绑定（0201/mns 代） | 自带程序是否读 | 外部程序是否读 | 备注 |
|---|---|---|---|---|
| 0,1 | `<hole>`（VM 会把 `[1]` 改写成 `{}`） | 否 | 否 | 作用域链根 |
| 2 | `globalThis` | ✅ | 否 | |
| 3 | `undefined` | ✅（24 次） | ✅（要 `.body`） | **外部程序期望 document 类** |
| 4 | `performance` | ✅ | 否 | |
| 5 | `encodeURIComponent` | 否 | ✅（`new` 它） | **外部程序期望构造器** |
| 6 | `Array` | 否 | 否 | |
| 7 | `TextEncoder` | 否 | 否 | |
| 8 | `Date` | ✅ | 否 | |
| 9 | `Math` | 否 | 否 | |
| 10 | `Uint8Array` | ✅ | 否 | |
| 11 | `document` | ✅（42 次） | 否 | |
| 12 | `setTimeout` | ✅ | 否 | |
| 13 | `RegExp` | 否 | 否 | |
| 14 | `unescape` | 否 | 否 | |
| 15 | `parseInt` | 否 | 否 | |
| 16 | `Object` | ✅ | 否 | |
| 17 | `navigator` | ✅ | 否 | |
| 18 | `InstallTrigger` | ✅ | 否 | jsdom 里是 `undefined`（真页面同理，合理缺失） |
| 19 | `Set` | 否 | 否 | |
| 20 | `Function` | ✅ | 否 | |
| 21 | `String` | ✅ | 否 | |
| 22 | `Error` | ✅ | 否 | |
| 23 | `chrome` | 否 | 否 | |
| 24 | `Event` | ✅ | 否 | |
| 25 | `Reflect` | 偶发 | 否 | |

**外部程序需要的槽（实测读到 + 期望类型）**：`3 → document 类（读 .body）`、`5 → 构造器（被 new）`。
把它两槽按此改写后能过 env 层，但立刻死在 `undefined['ΙIΙ']`（@1362 处 VM 自己的帧标记）——即**装载到一个未定义的宿主全局**，属更深一层的 env/指令代差，不是 `loadExternal` 的能力问题。

→ **S3 的含义（写给下一步）**：7558 的 `__bc` 与 233082 的 `__$c` **不是同一代程序**：容器同构、env 槽位不同、且带着 0201 解释器不认的宿主依赖。仅靠"换程序缓冲"拿不到 `mns0301`；要 `mns0301` 需要 **0301 那一代的安装器**（发布 `_AUuXfEG27Xa3x` 的同款，但版本不同），或把 env 槽位表整表重构 + 补齐缺失宿主全局。

---

## 6. 风险

1. **环境兜底是"补丁"不是"等价"**：`lib/env.cjs` 对 `Node.prototype.{appendChild,removeChild,insertBefore,replaceChild}` 做了"抛错吞掉"的兜底——真页面里这些调用会抛错、但被程序自己 `try/catch` 掉（`signer/jsdom_with_bc.cjs` 同款做法）。**不做这层兜底时**：裸 jsdom → `removeChild(undefined)` 直接打断；裸 `vm` → 程序静默不注册 `mnsv2`（`probe_02/probe_03`）。所以"jsdom 里 eval 就有 mnsv2"这句话的前提是**带着这层兜底**。
2. **随机源**：`mnsv2()` 每次调用推进 `Math.random`；同一装载内多次调用值不同。别拿两次调用比较。
3. **literal 模式会改变文件长度**（外部程序多长就多长），后续任何"按固定偏移定位"的二次改造都会失效 → 一律先 `locateProgram()` 重新定位。
4. **安装器无条件把程序写到 `window.__bc`**（@15946）：宿主页面若已有 `__bc`（如页面那份 7558），会被覆盖。这是原程序行为，不是本次改造引入；但用它跑真实会话前必须先备份该值。
5. **值层未收口**：本轮只证明"能装载外部程序且不静默回落"（S1）。`mns0201_` 值本身在服务端是 406（README §6），不要把它当可提交签名。
6. **代差风险已被本轮实测坐实**：不要假设同 magic 就能互通——`page.__c`(2466) 与 `page.__bc`(7558) 都通过容器校验，却在解释器层不同位置失败。

---

## 7. 产物

| 文件 | 说明 |
|---|---|
| `load_external.cjs` | 交付接口 `loadExternal(hexProgram[,opts]) -> {mnsv2, window, meta}`；`loadEmbedded()`；`inspect()`；`diagnose()`；`envContract()`；CLI：`--embedded / --page-bc / --page-c / <hexfile>` |
| `run.mjs` | 一条命令复跑 A（回归+等价）与 B（外部程序）两组用例，落盘 `out/run.json` |
| `lib/patch.cjs` | 定位 + literal/global 两种置换 + `verifyPatch` 逐字节还原自检 |
| `lib/container.cjs` | VTKBBQFM 容器静态解析（magic/version/xorKey/code/常量分组/tail） |
| `lib/env.cjs` | jsdom 窗口工厂（DOM 兜底 / UA / localStorage 种子 / 冻结随机源 / env 观测与槽位覆盖） |
| `probe_00…14_*.cjs` | 取证脚本（骨架、顶层语句、容器、DOM 动作、槽位阶梯、等价性、偏移表等） |
| `out/*.beauty.js` | 只读分析用的换行缩进副本（未改语义） |
| `out/run.json` | 本轮全量结果 |

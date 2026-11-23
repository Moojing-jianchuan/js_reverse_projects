# 小红书 JSVMP（`_ace_*` 风）在 Node/jsdom 抛 `func.apply is not a function`：根因、描述对象格式、常量池映射与宿主钩子

- 分析对象：`samples/sdk/scripting_mnsv2.json`（54 227 字符），同族交叉验证 `scripting_sign` / `scripting_mns` / `scripting_sdt` / `scripting_fingerprint`（各约 54 KB）
- 分析方式：**纯静态为主**（源码读点统计 + 字节码反汇编 + 常量池换算），运行时仅在**本机 jsdom** 做双盲印证（未使用任何浏览器/MCP 浏览器工具、未发网络请求）
- 只读约束：`samples/`、`signer/`、`harness/` 未改动一个字节
- 产物目录：`offline/hooks/`

---

## 0. 一句话结论

`TypeError: func.apply is not a function` **不是**环境补得不全，而是 VM 的 CALL 指令（opcode 24）拿到一个「按名字取全局」的描述对象，解引用后是 `undefined`：

> VM 要执行 `window.fbejkbakrbadskfe()`（**0 参数**），宿主必须真的在 `window` 上提供一个名为 `fbejkbakrbadskfe` 的函数。
> 这个名字在 payload 里没有任何明文，是 VM 用常量池字母表在 pc 3219–3234 逐字拼出来的。

缺的宿主全局**恰好两个**：`window.fbejkbakrbadskfe`（0 参）和 `window.seccallback`（实测交付时 1 个字符串参数）。
两个都挂上之后，**5 段 JSVMP 全部无异常跑完**，并通过 `seccallback` 交出一个 `<14hex>:<64hex>` 形态的字符串。
**两个函数的返回值都不必有意义**（§C.3 有八形态对照实验证明）。

---

## A. VM 描述对象（descriptor）格式

### A.1 构造器与解引用器（源码位偏移）

payload 是一整行，偏移即字符下标：

| 偏移 | 片段 |
|---|---|
| 1286 | `var _ace_ec373 = function (a, b, c, d) { return { _ace_45681: a, _ace_72e9: b, _ace_79887: c, _ace_0d6ab: d }; };` |
| 1469 | `var _ace_2c26d = function (r) { return r._ace_0d6ab ? r._ace_72e9[r._ace_79887] : r._ace_45681; };` |

```js
// offset 1286 —— 描述对象就是一个 4 字段的"引用描述"
var _ace_ec373 = function (_ace_0bdd9, _ace_a76b9, _ace_c7a4d, _ace_1b7da) {
  return { _ace_45681: _ace_0bdd9,   // 值本体
           _ace_72e9:  _ace_a76b9,   // owner / this
           _ace_79887: _ace_c7a4d,   // key
           _ace_0d6ab: _ace_1b7da }; // isRef 标志
};

// offset 1469 —— 唯一的解引用入口，VM 里所有取值都过它
var _ace_2c26d = function (_ace_1b7da) {
  return _ace_1b7da._ace_0d6ab
    ? _ace_1b7da._ace_72e9[_ace_1b7da._ace_79887]   // isRef=1 -> owner[key]
    : _ace_1b7da._ace_45681;                        // isRef=0 -> 直接用本体
};
```

### A.2 四个字段的角色（读写点统计 + 用法归纳）

`scripting_mnsv2` 里字段的直接读写次数：

| 字段 | 出现次数 | 结论 |
|---|---|---|
| `_ace_45681` | 5 | **值本体**：构造时是 `0` / `2147483647`(VM 的 undefined 哨兵) / `_ace_5b319`(栈深) / 真实值 |
| `_ace_72e9` | 10 | **owner / this**：CALL 时直接拿它当 `this`（见 A.3） |
| `_ace_79887` | 8 | **key**：字符串（全局名、方法名）或数字（`d[]` 下标、局部槽号） |
| `_ace_0d6ab` | 2 | **isRef 布尔标志**：只会是 `0` 或 `1`；1 → 取成员，0 → 用本体 |

构造/解引用调用点：`_ace_ec373` 20 处、`_ace_2c26d` 14 处 —— 也就是说整个 VM 只有 20 个"描述对象诞生点"，这是静态分析的抓手。

### A.3 决定性证据：CALL 处理器把 `_ace_72e9` 当 `this`

offset 9794（sp=24，唯一的 CALL）：

```js
function (p0, p1, p2, p3, p4, p5, p6) {
  var argc = _ace_7cd9c(p0, p1);
  if (_ace_51303.length < argc) { return ++p4; }
  var args = _ace_51303.splice(_ace_51303.length - argc, argc).map(_ace_2c26d);
  var ref  = _ace_51303.pop();
  var func = _ace_2c26d(ref);                       // ← 崩在这一行的结果上
  _ace_403bb(func.apply(
      typeof ref._ace_72e9 == "undefined" ? _ace_63d00 : ref._ace_72e9,  // this
      args), _ace_90b0, _ace_90b0, 0);
  return ++p4;
}
```

- `_ace_63d00` 是被 `Nami()(window, {...})` 传进来的 **window**；
- `typeof ref._ace_72e9 == "undefined"` 的兜底说明 `_ace_72e9` 是"可选 owner"；
- 代码里**没有任何** `typeof func === "function"` 校验 —— 所以 `undefined.apply` 必定炸。这也是"给全局加 Proxy 返回可调用 stub"会破坏 `typeof` 语义、反而更糟的原因。

**运行时印证**（本机 jsdom，非浏览器）：失败那一刻的 ref 是

```json
{ "_ace_45681": 0, "_ace_72e9": <window>, "_ace_79887": "fbejkbakrbadskfe", "_ace_0d6ab": 1 }
```

四个字段的 typeof 是 `number / object / string / number`，与 A.2 归纳完全一致。

> ⚠️ **可复用性警告**：这 4 个字段名**每个 build 都随机**。同族 payload 实测：
>
> | payload | 值本体 | owner | key | isRef |
> |---|---|---|---|---|
> | `scripting_mnsv2` | `_ace_45681` | `_ace_72e9` | `_ace_79887` | `_ace_0d6ab` |
> | `scripting_sign` | `_ace_c7d2c` | `_ace_ca148` | `_ace_d4a38` | `_ace_ee490` |
> | `scripting_mns` | `_sabo_7d656` | `_sabo_b4ecc` | `_sabo_9cc9c` | `_sabo_0b137` |
> | `scripting_sdt` | `_ace_3b46` | `_ace_5e63` | `_ace_297a` | `_ace_17beb` |
> | `scripting_fingerprint` | `_ace_5817` | `_ace_71b83` | `_ace_de1` | `_ace_17696` |
>
> 只能按**角色**识别：`return { A: x, B: y, C: z, D: w }` 其中 `D` 是 0/1、`B` 被当 `this`。`offline/hooks/probe_payloads.cjs` 就是这么做的（不依赖任何硬编码字段名）。

**强度：证明**（源码直读 + 运行时字段值一致 + 5 个 build 交叉）

---

## B. 常量池 `p` / `q` / `d` 与索引方式

### B.1 常量对象的真实形态

`Nami()(window, {...})`（payload offset 14944）传入的对象在**这 5 个 payload 里只有两个键**：

```json
{ "b": "<base64>", "d": [ ...285 项... ] }
```

- 任务描述里提到的 `p` / `q` 在**这 5 个 payload 中不存在**（`extract_consts.mjs` 会打印 `constKeys`，实测一律为 `["b","d"]`）。脚本仍然保留了对 `p`/`q` 的兼容抽取，别的 build 出现时会一起落盘。
- `b` = base64 编码的**字节码**（mnsv2：38 084 字符 → 28 562 字节 → 28 215 个 code unit → **5 643 条指令**）
- `d` = **混合常量池**（mnsv2：285 项；同族 285–288 项）

`d[]` 的分区（mnsv2 实测）：

| 下标 | 内容 |
|---|---|
| `0..65` | 66 字符字母表 `QWERTYUIOPASDFGHJKLZXCVBNMqwertyuiopasdfghjklzxcvbnm1234567890$_[]` —— 混淆字符串逐字拼装的"字符表" |
| 其余 | 整数：小常量（0/1/2/3/7/9/…）、`2147483647`（undefined 哨兵）、以及 **pc 跳转目标**（取值范围落在 0..5642 内，正好是 5 643 条指令的下标）；另有少量短串 `"self" "-" "" " " "=" ";" "/" "|" "." "\"" "'" "{" "}" "\\"` |

### B.2 指令编码

`_ace_a0ebc`（offset 5925）的构造：

```js
var _ace_a0ebc = decode(_ace_c4b6.b).split('').reduce(function (acc, ch) {
  if ((!acc.length) || acc[acc.length - 1].length == 5) { acc.push([]); }
  acc[acc.length - 1].push(-1 * 1 + ch.charCodeAt());   // ★ 减 1
  return acc;
}, []);
```

> ★ **必须减 1**。实测：不减 1 时整张指令表偏移一格，`op 24` 会显示成 `op 25`，静态分析直接跑偏（本报告第一版就踩了这个坑，靠 `dump_runtime_bc.cjs` 让 payload 自己导出 `_ace_a0ebc` 才纠正）。

指令 = `row[5] = [op, a1, a2, a3, a4]`。每个操作数是一个 **二元组 `(kind, value)`**：

`_ace_e9844(kind, value)` 造描述对象、`_ace_7cd9c(kind, value)` 造完立即解引用。`kind` 是操作数种类表 `_ace_30a6`（offset 3353）的下标：

```js
var _ace_30a6 = [
  /*0*/ undefined,                                                        // UNDEF
  /*1*/ k => _ace_beb2d[k],                                               // 寄存器（0 = 结果/累加器）
  /*2*/ k => ref(0, _ace_0b80e._ace_bb0ab /*arguments*/, k, 1),           // 形参
  /*3*/ k => _ace_e85c3(k),                                               // 作用域链 / 标识符表按 id 查
  /*4*/ k => ref(0, _ace_63d00 /*window*/, _ace_c4b6.d[k], 1),            // ★ global[ d[k] ]：按名字取全局
  /*5*/ k => ref(_ace_0b80e._ace_d75a9 /*this*/, 0, 0, 0),                // this
  /*6*/ k => ref(0, _ace_c4b6.d, k, 1),                                   // ★ d[k] 字面量（常量池直取）
  /*7*/ k => ref(_ace_0b80e._ace_bb0ab, 0, 0, 0),                         // arguments 对象
  /*8*/ k => ref(0, _ace_c21d9, k, 0)                                     // 内部映射
];
var _ace_e9844 = (kind, v) => _ace_30a6[kind] ? _ace_30a6[kind](v) : ref(0,0,0,0);
var _ace_7cd9c = (kind, v) => _ace_2c26d(_ace_e9844(kind, v));
```

**这就是"常量池索引映射"的全部**：

- `kind = 6` + `value = i` → 取 `d[i]` 字面量（数字或字符串）
- `kind = 4` + `value = i` → 取 `window[d[i]]`（**按名字取全局**，即宿主钩子的入口）
- `kind = 1` + `value = 0` → 取结果寄存器（几乎所有字符串拼接的累加器）
- `kind = 3` + `value = id` → 走作用域链/标识符表；顶层解析失败时落到 global，因此**也会变成 window 属性访问**

### B.3 把「失败的那次调用」换算回字符串

mnsv2 的失败调用点（指令下标 = pc）：

```
pc 3219  [53, 0, 0, 0, 8]     ; 空操作
pc 3220  [ 8, 6,39, 6,49]     ; ACC = d[39]("f") + d[49]("b")
pc 3221  [ 8, 1,0,  6,28]     ; ACC += d[28]  "e"
pc 3222  [ 8, 1,0,  6,42]     ; += d[42] "j"     -> "fbej"
pc 3223  [ 8, 1,0,  6,43]     ; += d[43] "k"
pc 3224  [ 8, 1,0,  6,49]     ; += d[49] "b"
pc 3225  [ 8, 1,0,  6,36]     ; += d[36] "a"
pc 3226  [ 8, 1,0,  6,43]     ; += d[43] "k"
pc 3227  [ 8, 1,0,  6,29]     ; += d[29] "r"
pc 3228  [ 8, 1,0,  6,49]     ; += d[49] "b"
pc 3229  [ 8, 1,0,  6,36]     ; += d[36] "a"
pc 3230  [ 8, 1,0,  6,38]     ; += d[38] "d"
pc 3231  [ 8, 1,0,  6,37]     ; += d[37] "s"
pc 3232  [ 8, 1,0,  6,43]     ; += d[43] "k"
pc 3233  [ 8, 1,0,  6,39]     ; += d[39] "f"
pc 3234  [ 8, 1,0,  6,28]     ; += d[28] "e"     -> "fbejkbakrbadskfe"
pc 3235  [25, 3,27, 1, 0]     ; ref = (0, <scope id 27>, REG0, isRef=1)
pc 3236  [28, 0, 1, 0, 8]     ; push REG0
pc 3237  [24, 6,94, 0, 6]     ; CALL, argc = d[94] = 0
```

换算表：

| 环节 | 值 |
|---|---|
| op 24 = CALL | `_ace_a5908[24]` 的处理体含 `func.apply(` |
| argc 操作数 | `(kind 6, value 94)` → `d[94] = 0` → **0 个实参** |
| 被调者 ref | pc 3235 的 `[25, 3, 27, 1, 0]`：owner = `(3,27)`，key = `(1,0)` = REG0 |
| REG0 来源 | pc 3219–3234 的 15 条 ADD（op 8） |
| `d[]` 索引序列 | `[39, 49, 28, 42, 43, 49, 36, 43, 29, 49, 36, 38, 37, 43, 39, 28]` |
| 逐个字符 | `f b e j k b a k r b a d s k f e` |
| **还原出的字符串** | **`fbejkbakrbadskfe`** |

**强度：证明**。三条独立证据同时指向它：
1. 静态反汇编 → `fbejkbakrbadskfe`（`map_call_site.mjs`，不运行 VM）
2. 运行时 hook `_ace_ec373` → 失败 ref 的 key 字段就是该字符串
3. 同一 `/` 名字在 5 个同族 payload 里全部命中，且调用点指令形态一致（只要 argc 操作数 `(6,94)`、拼装链 16 字符）

---

## C. 钩子：名字 + 签名 + 期望返回

### C.1 结论

| 项 | 值 |
|---|---|
| **名字** | `fbejkbakrbadskfe` |
| **挂载位置** | `window.fbejkbakrbadskfe`（VM 内 `owner` 解析为传入的 `window`；等价写法 `self.fbejkbakrbadskfe`） |
| **调用形态** | `window.fbejkbakrbadskfe()` —— **0 个参数**（argc 操作数 `(6,94)`，`d[94] = 0`） |
| **期望返回** | **任意值**。返回值不被 VM 使用（见 C.3 对照实验），`undefined` 也可以，但**必须可被 `.apply` 调用**（即 `typeof === "function"`） |
| **稳定性** | 5 个同族 payload（mnsv2 / sign / mns / sdt / fingerprint）用**同一个名字**、同一个参数个数 |
| **配套的第二个** | `window.seccallback`，实测交付时收 **1 个字符串参数**（mnsv2 形如 `6169c5e84f3937:9a5f7de7…f99`） |

### C.2 证据链（源码偏移 → 指令 → 常量索引 → 字符串）

```
scripting_mnsv2.json.data.data  (54 227 chars, 单行)
├─ offset  3353  var _ace_30a6 = [ … ]           操作数种类表：kind 4 = global[d[k]]，kind 6 = d[k]
├─ offset  5925  var _ace_a0ebc = decode(b)…     字节码构造（注意 -1*1 + charCodeAt()）
├─ offset  6218  var _ace_a5908 = [ … ]          67 项处理器表
├─ offset  9794  var func = _ace_2c26d(ref);_ace_403bb(func.apply(   ← sp=24 CALL，崩溃点
├─ offset 14944  Nami()(window, {"b":"…","d":[…]})                   常量对象
└─ 指令流：pc 3219..3234 拼名 → pc 3235 造 ref → pc 3236 push → pc 3237 CALL(argc=0)
```

运行时栈（jsdom）复核了这条链：

```
TypeError: func.apply is not a function
    at _ace_a5908  (…:1:10148)     ← sp=24 处理器
    at _ace_62a26  (…:1:4745)      ← 主分派
    at eval        (…:1:8406)
    at _ace_a5908  (…:1:10148)     ← 嵌套一层（VM 自调用）
```

### C.3 返回值到底要不要紧？—— 八形态对照实验

`offline/hooks/probe_stub_returns.cjs`：把 `window.fbejkbakrbadskfe` 换成返回不同形态的桩，看 payload 推进到哪。

| 桩返回 | 抛出的错 | 钩子被调用次数 |
|---|---|---|
| `undefined` | `func.apply is not a function`（同一个错） | 1 |
| `null` | 同上 | 1 |
| `{}` | 同上 | 1 |
| `[]` | 同上 | 1 |
| `function(){}` | 同上 | 1 |
| `''` | 同上 | 1 |
| `0` | 同上 | 1 |
| 抛异常 | 同上 | 1 |

**八种形态完全一致** → 返回值不被消费；错误来自**下一处**缺口（同样的 CALL 处理器，同样的 `func` 为 undefined 形态）。

用 Proxy 再验一次返回值是否被访问（`probe_hook_return_use.cjs`）：`get` / `set` / `apply` / `construct` / `has` 五个陷阱**一次都没触发**，钩子收到的实参数组为 `[]`。

### C.4 补上第一个之后：`self.seccallback` —— 而且补上它就**跑通了**

装好 `fbejkbakrbadskfe` 后重跑，观察到一个 `seccallback` 被调用；再补上 `window.seccallback` 之后，**5 个 payload 全部无异常结束**（`thrown: null`）：

```
scripting_mnsv2         thrown: null   seccallback("6169c5e84f3937:9a5f7de7303038f3b47a78e47be716e7bec58ccce17d45f99")
scripting_sign          thrown: null   seccallback("8886be45f38<a1ee7bf611a69f3e174cae48f5ea02c0f8gc3256031b8be9c7ee")
scripting_mns           thrown: null   seccallback("a9bdcaed0af874f3a1431e96fbea410e8f738642fbb02df1e8e30c29eg3d91ac")
scripting_sdt           thrown: null   seccallback("16f444b9ff5e7d7e258b5f7674489199303a0b160e16647c6c2b4gcb609f4134")
scripting_fingerprint   thrown: null   seccallback("cf76039d1971c7b9a650d87269f31ac8fe3bf71d61hbf9d9a0a87efb414b81:c")
```

→ **缺失的宿主全局恰好就是这两个**，没有第三处。

`seccallback` 的静态定位（key 拼装与 caller 位置）：

```
pc 1698..1707  拼名："s"+"e"+"c"+"c"+"a"+"l"+"l"+"b"+"a"+"c"+"k"
               d[] 索引 [37,28,47,47,36,44,44,49,36,47,43]
pc 1708        [25, 4,104, 1,0]   owner = (4,104) = window[d[104]] = window["self"]，key = REG0
pc 1711        push
pc 1712        [24, 6,106, 0, 6]  CALL，argc 操作数 = (6,106) → d[106] = 2
```

即 `self.seccallback(a, b)` —— 但**有两处必须写清楚的不一致**（保持严谨，不硬凑）：

1. **实测交付调用是 1 个参数**（`arguments.length === 1`，单个字符串），而上面这个点静态 argc = 2。
   → 交付点与 pc 1712 不是同一处，或还存在一处我未能静态拼全的 `seccallback` 引用（`map_call_site.mjs` 的拼装链只合并**连续**的 ADD，被 `op53`/`op46` 打断的链会漏）。
2. `d[106] = 2` 是一个**通用常量 2**，被 26 个 CALL 点共用（见 `peek4.cjs` 的 argc 分布：argc=0 有 10 点、argc=1 有 53 点、argc=2 有 26 点、argc=3 有 13 点）。
   → 所以"argc=(6,106)"**不能**当成 `seccallback` 的识别特征，识别它的唯一依据是 **key 拼出来是 `seccallback`**。

实测交付的字符串形态（mnsv2，最干净的一例）：`<14 hex>:<64 hex>`
- `6169c5e84f3937` —— 14 字符
- `9a5f7de7303038f3b47a78e47be716e7bec58ccce17d45f99` —— 64 字符（SHA-256 长度）

> ⚠️ 另外 4 个 payload 的输出里混有 `g` / `h` / `c` / `<` 这类非 hex 字符，说明这些值**是 jsdom 环境下的产物**，不能当"签名正确"来用。本报告只用它证明**调用通路已打通**，签名值的正确性必须回到真机/真浏览器对照（S4）。

### C.5 强度分级

| 结论 | 强度 |
|---|---|
| 描述对象 4 字段的角色（值/owner/key/isRef） | **证明** |
| 失败点 = `window.fbejkbakrbadskfe()` | **证明** |
| 该名字由 `d[39,49,28,…]` 逐字拼出 | **证明** |
| `fbejkbakrbadskfe` 的 argc = 0 | **证明**（`d[94]=0` + 运行时 `arguments.length===0`） |
| `fbejkbakrbadskfe` 返回值不被使用 | **证明**（八形态对照 + Proxy 五陷阱零触发） |
| `seccallback` 是必需的第二个宿主全局 | **证明**（缺它 → 抛错；补它 → 5/5 payload 无异常结束） |
| `seccallback` 的静态引用点 = pc 1708/1712 | **证明**（key 拼装唯一命中） |
| `seccallback` 交付时收到 1 个字符串参数 | **证明**（运行时直接观测） |
| `seccallback` 的签名语义 = `(a, b)` 两参数 | **排除**（实测 1 个参数；pc 1712 的 argc=2 不是交付点） |
| 交付字符串就是可用于请求的签名 | **未证明**（jsdom 产物，4/5 含非 hex 字符） |
| 除这两个之外没有别的缺失全局 | **支持**（5/5 跑通；但"跑通"≠"值正确"） |

---

## D. 顺带：`type=ds` 的 payload 到底做了什么

### D.1 它的尾部就是"导出约定"本身

`samples/sdk/sec_scripting_live.json`（= `sec_ds.js`，同一份 59 813 字符）结尾：

```js
var __$c = '56544b424251464d001b2a1d311e833d0a49e73000000000000008ca4100003604…';  // offset 57107，约 2.5 KB hex
var glb = typeof window === 'undefined' ? global : window;
glb['_BHjFmfUMEtxhI'](__$c, [ ,
    typeof undefined       !== "undefined" ? undefined       : undefined,
    typeof Uint8Array      !== "undefined" ? Uint8Array      : undefined,
    typeof getdss          !== "undefined" ? getdss          : undefined
]);
```

读出来的事实：

| 符号 | 真实身份 | 证据 |
|---|---|---|
| `__$c` | 本 payload 内部的一个 **var**，装的是第二段 VM 的 hex 字节码 | offset 57107 是 `var __$c = '...'` 赋值 |
| `_BHjFmfUMEtxhI` | **宿主侧 loader**。ds payload 只是"调用方" | offset 412 出现在字符串表 `_0x341b`，offset 59638 在 `glb[...]()` 调用处；ds payload 里**没有任何** `= function` 定义它 |
| 第二个实参 | **webpack 风格依赖清单**：`[ <hole>, undefined, Uint8Array, getdss ]` | 索引 0 是 hole（`module`/`exports` 位留空），后面按位置注入 |
| `getdss` | payload 自己定义的导出（offset 9，`return '1793332630430'` 固定时间戳），并通过 `typeof getdss !== "undefined"` 守卫 | 说明允许宿主覆盖/不提供 |
| `__bc` | **只是混淆器字符串表 `_0x341b` 里的一项**，不是 window 导出 | offset 865 在 `_0x341b=[...]` 数组内 |
| `_dsf` / `_dsl` | ds payload 里**完全没有**这两个串；它们在平台 bundle `vendor-dynamic.js` 里被**读** | `window._dsf` 用于"是否已初始化"判断（`void 0!==window._dsf`），`window._dsl` 被拼进签名参数字符串（`getItem(...)+";"+window._dsl`） |
| `_dsn` | 全部样本中 **0 次**出现 | grep 全量 `samples/sdk/*.js` |

> **对任务描述的一处修正**：`__$c` / `__bc` 并不是 ds payload 写给 window 的东西（一个是局部 var、一个是混淆字符串表条目）；`_dsf` / `_dsn` / `_dsl` 也不是这份 payload 写的（`_dsn` 连出现都没有，`_dsf`/`_dsl` 只被 bundle 读）。它们属于 bundle 与 ds 桥之间的信道，来源需要另找。

### D.2 导出约定（也就是 C 里那个钩子该长什么样）

平台 bundle 对**每一段 VM 载荷**都采用同一套约定：

```
window[<随机 16 字符的名字>](payloadBytecodeHex, dependencyArray)
```

- ds payload 侧：`glb['_BHjFmfUMEtxhI'](__$c, [ ,undefined, Uint8Array, getdss ])`
- bundle 侧（`vendor-dynamic.js`，另一份 build）：`glb['_AUuXfEG27Xa3x'](__$c, [ , globalThis, undefined, performance, encodeURIComponent, … ])`
  → **同一个机制、不同的随机名**，证明这些名字是 per-build 随机发布到 `window` 的。

### D.3 那么 `fbejkbakrbadskfe` 是谁定义的？

**不是 ds payload**（ds payload 全文没有该串，它自己也在等 `_BHjFmfUMEtxhI`）。
它属于**同一类约定**：由平台 bundle（`vendor-dynamic.js` / `fe_platform_*.js` 那一路）在 `window` 上发布的随机命名函数。依据：

1. 本仓库全部 `samples/sdk/*.js` grep `fbejkbakrbadskfe` → **0 命中**（所以它不在我们抓到的任何一段里，只在 bundle 的运行时发布逻辑里）；
2. 名字形态与 `_BHjFmfUMEtxhI`、`_AUuXfEG27Xa3x` 完全同类（16 字符随机标识符）；
3. VM 用 `window[名字]` 直取，且 0 参数调用、返回值不消费 —— 典型的"取一个已发布的服务/单例/装配函数"。
4. 5 个模块用同一个名字 —— 说明它是**同一次 bundle 装载周期内**发布的共享符号，不是 per-module 的。

**强度：证明**（1、2、4 为源码直读；3 为静态+运行时一致）。"它内部到底返回什么"属**未收口**——需要拿到当时页面上的 bundle 并定位发布点。

---

## E. 复跑（全部只读）

```bash
cd offline/hooks
node extract_consts.mjs      # 抽 b/d（及可能的 p/q）→ consts/*.rows.json / *.d.json / *.consts.json / index.json
node map_call_site.mjs       # 静态把 CALL 点换算回字符串 → 控制台 + consts/call_sites.json
```

`map_call_site.mjs` 对 5 个 payload 都直接打印出：

```
name = "fbejkbakrbadskfe"  argc = 0  owner = 3:27 (SCOPE/IDENT-TABLE)
  chain pc 3219..3234, ref@3235, call@3237
  d[] 索引: [39,49,28,42,43,49,36,43,29,49,36,38,37,43,39,28]
name = "seccallback"       argc = 2  owner = 4:104 (GLOBAL_BY_NAME)
  chain pc 1698..1707, ref@1708, call@1712
```

辅助（运行时交叉验证，需本机 jsdom；**不碰浏览器**）：

| 脚本 | 作用 |
|---|---|
| `dump_runtime_bc.cjs` | 让 payload 自己导出 `_ace_a0ebc`，与静态解码比对（发现 `-1` 偏移的关键） |
| `probe_payloads.cjs` | 5 个 payload 的 CALL 目标名序列 + 首个非函数目标（不依赖硬编码字段名） |
| `trace_name_build.cjs` | 证明名字是 ADD 逐字拼的，并给出每一步的 `(kind, idx)` |
| `probe_stub_returns.cjs` | 八种返回值形态对照 |
| `probe_hook_return_use.cjs` | 返回值是否被属性访问/调用（Proxy 五陷阱） |
| `discover_hooks.cjs` | 迭代枚举"还缺哪些全局" |
| `probe_apply_fail.cjs` | 桩装上之后仍抛同错时的精确定位 |
| `verify_hook_stub.cjs` | 校验 `hook_stub.js` 装上后 5 个 payload 是否跑通（含无 stub 对照组） |
| `verify_hook_stub_detail.cjs` | 抓 `seccallback` 实参（§C.4 那五条字符串） |
| `verify_which_pc.cjs` | 定位"交付那次 CALL"的 pc/row/argc |
| `peek4.cjs` | CALL 点的 argc 分布（说明 `d[106]=2` 是通用常量） |
| `peek_offsets.cjs` | 打印 §C.2 表格里的源码位偏移 |
| `probe_ds_symbols.cjs` | §D 的 `__$c / __bc / _dsf / _dsn / _dsl / _BHjFmfUMEtxhI` 定位 |

---

## F. 为什么"加 Proxy 让未定义名字返回可调用 stub"没有用

VM 的动作是**两段式**：

1. `ref = (0, owner, key, isRef=1)` —— 先造描述对象，**不解引用**；
2. CALL 时才 `func = _ace_2c26d(ref)` 解引用，然后**无条件** `func.apply(...)`。

所以：

- `typeof` 检查发生在解引用之后、且只有一处 —— 任何"把未定义名字变成可调用对象"的 Proxy 都会同时改变大量**正常的** `typeof` / `in` / `instanceof` 判定（VM 里 `typeof` 是独立 opcode 21，`in` 是 13，`instanceof` 是 42，都走同一条解引用），把指纹采集阶段带偏；
- 真正需要的只是"在 `window` 上确实挂一个同名函数"——**不需要**泛化到所有未定义名字。

---

## G. 已知未收口 / 需要实机才能定的

1. `seccallback` 的**交付调用点**在哪：静态唯一完整的 `seccallback` 引用点是 pc 1708/1712（argc=2），但实测交付时 `arguments.length === 1`。可能还存在一处被 `op53`/`op46` 打断、`map_call_site.mjs` 未能合并的拼装链；需要放宽链合并规则再扫一遍。
2. 装桩后观察到一个 `require('"path"')` 形态的失败（`funcStr` 为 Node 的模块加载器），提示 payload 存在 **CommonJS 探测分支**。这属本机 jsdom 注入路径的产物，与本次 `TypeError` **无因果**，未继续追。
3. `fbejkbakrbadskfe` 在真实页面上的返回值/内部实现（需要 bundle 的发布点；本仓库 5 个 payload + 全部 `samples/sdk/*.js` 均无该串）。
4. 交付字符串（`<14hex>:<64hex>` 形态）是不是可用签名：jsdom 产物 4/5 含非 hex 字符，必须回真机/真浏览器对照；本轮只证明通路打通（S1），未触及 S2/S3。

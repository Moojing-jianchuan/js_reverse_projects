# 小红书 homefeed 接口逆向（`edith.xiaohongshu.com/api/sns/web/v1/homefeed`）

本地用 Node/Python 生成签名并直接请求接口，拿到真实 feed 数据。
本仓库是在本机实际跑通、并且**用真实响应验证过**的版本，不是推演稿。

> 仓库策略（重要）：**不含任何真实凭据与抓包原文**。
> `config.json`、`signer/page_state.json`（设备指纹 `b1`）、`samples/`（抓包与站点 bundle）、`out/`（采集结果）都在 `.gitignore` 里。
> 首次使用请 `cp config.example.json config.json`，填入自己的会话 cookie 与 `x-s-common`；`page_state.json` 的 `b1` 从自己浏览器的 `localStorage.b1` 取。

---

## 1. 结论先行

| 层 | 状态 | 证据 |
|---|---|---|
| 签名算法（外层 `x-s`/`XYS_`） | **完全还原** | 用站点自己的 `xE`（自定义 base64）解码真实 `x-s`，得到明文 JSON；`x5` 与本地 `md5(path+body)` 逐字相同 |
| 本地发出请求 | **通过** | `curl_cffi`(chrome124) → HTTP 200 / `code:0` |
| 拿到目标数据 | **通过** | 两批真实数据：`homefeed.fashion_v3` 33 条、`homefeed.food_v3` 29 条 |
| `x3`（`mnsv2`）本地生成 | **通过（完全离线）** | jsdom + `signer/mns_code.js` + `b1` 直出 `mns0201_`，服务端 200；见 §6 |

真实运行结果（本仓库 `out/` 下已存盘）：

```
{"signer": "offline(jsdom+mns_code)", "channel": "homefeed.fashion_v3"}
{"page": 0, "http": 200, "code": 0, "notes": 25, "cursor": "101351"}

{"signer": "offline(jsdom+mns_code)", "channel": "homefeed.food_v3"}
{"page": 0, "http": 200, "code": 0, "notes": 36, "cursor": "2633"}
```

早期（用页面产出的 x3）也存过两批：

```
{"signer": "static-x3", "channel": "homefeed.fashion_v3"}
{"page": 0, "http": 200, "code": 0, "notes": 33, "cursor": "25084"}

{"signer": "static-x3", "channel": "homefeed.food_v3"}
{"page": 0, "http": 200, "code": 0, "notes": 29, "cursor": "30282"}
```

### 2026-11-23 11:1x 复验（更正上一版结论）

* 上一版把 `302 → rednote.com` 当成"站点改版"是错的：**是本机走了境外代理**。代理关掉后
  `www.xiaohongshu.com/explore` 直接 200，`webBuild` 仍是 6.62.0，静态资源仍是 `fe-static.xhscdn.com`，
  `vendor-dynamic.204431b8.js`（我们分析的那份）sha256 未变。
* 同一套 `x-s` 在本机直连下：`x-s-common` **必须带**。
  * 带 `x-s-common` → **200 / code 0 / 26 条 items**
  * 不带 `x-s-common` → **461**（`{"code":0,"data":{}}` 空数据）
* 连打三次后出现 `300011 账号异常`：签名没问题，是频率风控。采集要留间隔（≥5s，最好 8–10s）。
* 因此"需要登录态"那条也是代理副作用，本机直连下游客会话可用。

---

## 2. 签名链路（来自 `vendor-dynamic.204431b8.js` 的 `seccore_signv2`）

```js
function seccore_signv2(e, a) {                       // e = path(+query)，a = 请求 body
  var c = e;
  if (isObject(a) || isArray(a)) c += JSON.stringify(a);   // 对象要 stringify
  else if (typeof a === 'string') c += a;                  // 字符串直接拼
  var u  = md5hex(c);                                      //  → x5
  var p  = md5hex(e);                                      //  path 的 md5
  var v  = window.mnsv2(c, u, p);                          //  → x3（JSVMP，见 §6）
  var S = { x0:"4.4.3", x1:"xhs-pc-web", x2:"Windows", x3:v, x4:typeof a, x5:u };
  var R = buildEncSskSign(u);                              // webSsk/localStorage 派生
  if (R) { S.x6 = R.encSskSign; S.x7 = R.encSsk; }
  return "XYS_" + xE(encodeUtf8(JSON.stringify(S)));       // 自定义字母表 base64
}
```

本地实现见 [xhs_sign.py](xhs_sign.py)：

* `ALPHABET = "ZmserbBoHQtNP+wOcza/LpngG8yJq42KWYj0DSfdikx3VT16IlUAFM97hECvuRX5"`（站点 `xE` 的 64 项换表，逐位实测取出）
* `md5hex(path + body)` → `x5`
* `"XYS_" + custom_b64(utf8(JSON))`

验证（`out/` 有原始样本）：把线上真实 `x-s` 用同一张表反解，得到

```json
{"x0":"4.4.3","x1":"xhs-pc-web","x2":"Windows","x3":"mns0301_…","x4":"object",
 "x5":"b59db743d13851dd0ee28e72cc8c936f","x6":{...},"x7":{...}}
```

而 `md5("/api/sns/web/v1/homefeed" + <原始 260 字节 body>)` 恰好等于 `b59db743…936f`。

### 请求头

```
x-s          XYS_…（上面算法产出）
x-t          Date.now()
x-s-common   同一套 xE 编码的设备/会话信封（s0/x0..x12）
xy-direction 83
origin/referer https://www.xiaohongshu.com/
cookie       a1 / webId / gid / web_session / sec_poison_id / websectiga …
```

`x-s-common` 反解结构：`{"s0":5,"s1":"","x0":"1","x1":"4.4.3","x2":"Windows","x3":"xhs-pc-web","x4":"6.62.0","x5":"<a1>","x6":"","x7":"","x8":"<localStorage b1>","x9":<crc32>,"x10":0,"x11":"normal","x12":"<loadts>;<getdss()>"}`。
实测它**必须带**：同一份有效 `x-s` 去掉 `x-s-common` 立刻变 461（空 `data`）。它会跟 `a1` 一起参与打分，
但实测换一个 `a1` 仍能用（不是逐字节绑定），所以保留一份会话内的值即可，换设备后重抓。

---

## 3. 传输层：必须像浏览器

同一份**有效** `x-s`：

| 客户端 | 结果 |
|---|---|
| Node `fetch` (undici) | HTTP **461**，`{"code":0,"success":true,"data":{}}`（空数据） |
| `curl.exe` | HTTP **461** |
| `node-tls-client`（chrome_124/133、firefox_133、safari_18_0） | HTTP **461** |
| **`curl_cffi` impersonate=chrome124** | HTTP **200**，`code:0`，真实 items |
| 页面内 XHR（浏览器原生栈） | HTTP 200 |

→ 结论：网关按 **TLS/JA 指纹**放行，和 HTTP 版本无关（h1/h2/h3 都通）。所以本地程序用 `curl_cffi`；
Node 侧若要纯 Node，需要能模拟浏览器 TLS 的库，本机 `node-tls-client` 的指纹过不去。

`x-s` 本身在有效期内可重复使用（实测同一 token 连打 4 次全部 200）。

缺 `x-s` → HTTP **406** `{"code":-1,"success":false}`；`x-s` 格式对但 `x3` 无效 → 也是 **406**；网关层不认 → **461**。三种失败码可用来分层定位。

---

## 4. 目录

```
xhs_sign.py          签名原语：xE/xD、md5、组装 XYS_
xhs_client.py        客户端：build_headers / post / homefeed / pages；StaticSigner
collect.py           CLI：拉 N 页写 JSONL
xhs_browser.py       x3 供应商：Camoufox 页面里跑 window.mnsv2
signer/
  sdk_env.cjs        在 Node 里加载 mns 实体（mns_code.js）并暴露 mnsv2
  server.mjs         stdin/stdout 协议：{"sign","x5","path"} → {"x3"}
  mns_code.js        从站点 bundle(module 4455) 抽出的 mns 实体（eval 前原文）
tools/
  replay.mjs         原样重放抓包（control 组）
  send_token.mjs / send_token_cffi.py   用页面产出的 token 复验传输层
  probe_*.py         各层对照实验脚本
samples/             真实抓包与 SDK 原件（含 samples/homefeed_request_248.json）
out/                 运行产物：homefeed_demo.jsonl / homefeed_food.jsonl / 探针结果
harness/             子任务：在 jsdom 里跑 mns 实体的完整实验与报告
analysis/            子任务：token 结构分析（结论已被 §2 的明文解码覆盖，仅留档）
```

---

## 5. 用法

```bash
# 1) 已验证可用：直接给一个 mns token（x3）
python collect.py --x3 "mns0301_…" --pages 2 --channel homefeed.fashion_v3 --out out/feed.jsonl

# 2) 由本地浏览器页面出 x3（前提：该页面已注册 window.mnsv2，见 §6）
python collect.py --pages 2 --out out/feed.jsonl
```

`collect.py` 输出每页 `{"page","http","code","notes","cursor"}`，落盘 JSONL：
`{"page","http_status","code","msg","cursor_score","notes":[{id,xsec_token,type,title,liked_count,user,cover}]}`。

翻页用响应里的 `data.cursor_score` 回填下一次请求的 `cursor_score`（同时 `refresh_type` 置 0、`note_index` 累加）。

`signer/server.mjs` 也可以单独用：

```bash
printf '%s\n' '{"sign":"/api/sns/web/v1/homefeed{}","x5":"…","path":"…"}' | node signer/server.mjs
```

---

## 6. `x3`（`window.mnsv2`）：现在**可以完全离线生成**

> 更正：早前"`mns0201_` 被服务端 406 拒绝"的结论是错的。2026-11-23 13:1x 用离线路子重测，
> **`mns0201_` 直接拿到 200 / code 0 / 真实 items**（见 §1 的运行结果）。当时那次 406 应是输入/会话态不匹配导致的误判。

离线路子（无浏览器、无网络）：

```
signer/mns_code.js           站点 JSVMP 实体（从 vendor-dynamic module 4455 抽出，原样）
signer/page_state.json       设备态：b1（localStorage 指纹串）+ 页面 __bc/__$c（仅留档）
offline/gen_x3_offline.cjs   jsdom + 上面两样 → window.mnsv2(sign, x5, pathMd5) → x3
xhs_client.OfflineSigner     常驻子进程，按 body 逐请求出 x3（line protocol）
```

关键前提（少一个都注册不出 `mnsv2`）：

* jsdom 里要给 `Node.prototype.{appendChild,removeChild,insertBefore,replaceChild}` 加宽容兜底（程序把它们当能力探针，会 `removeChild(undefined)`）；
* `localStorage.b1` 必须是真实指纹串（空值会退化成 `mns0201_0`，9 字符废值）；
* `navigator.userAgent` 用 Firefox 152 串。

实测（本机，纯离线生成、无预置 token）：

```
{"signer": "offline(jsdom+mns_code)", "channel": "homefeed.fashion_v3"} → 200 / code 0 / 25 条
{"signer": "offline(jsdom+mns_code)", "channel": "homefeed.food_v3"}    → 200 / code 0 / 36 条
```

产物：`out/homefeed_offline.jsonl`、`out/homefeed_offline2.jsonl`、`out/homefeed_offline_food.jsonl`。

代次说明（保留作背景）：站点运行时那份是 `mns0301_`（总长 200），我们离线这份是 `mns0201_`（总长 128/136）——
两者容器尺寸不同（144B mod16=0 vs 92B mod16=12），是**不同程序代次**；但服务端当前对两者都接受，所以离线可用。


**当前可用的两条获取 x3 的路**（都不需要改 `xhs_sign.py`/`xhs_client.py`）：

1. 在**已注册 mnsv2** 的页面里执行
   `window.mnsv2(path + body, md5hex(path + body), md5hex(path))`，把返回值作为 `--x3`。
2. 若要让 `xhs_browser.py` 自动出值：需要该页面能注册 `mnsv2`，`xhs_browser.start()` 会以
   `wait_for_function("typeof window.mnsv2 === 'function'")` 等待，超时即抛 `TimeoutError`。

不合格的"补环境"路线已经证伪并留档在 `harness/REPORT.md`：7 级 jsdom 补环境阶梯报错完全不变，
VM 操作码级插桩定位到 `self.fbejkbakrbadskfe()` 缺失与 `Function.prototype.call.bind(undefined)` 触发的
致命 TypeError，加桩后仍不注册 → 该 payload 会"检测页面接线不存在就跳过初始化"。

### 后来补的 4 组验证（都指向同一结论）

| 实验 | 结果 |
|---|---|
| 页面 `__bc` 长度 / 本地跑保存的 ds payload | 站点当次会话 **7558** / 我们存的 103 号 payload **2466** |
| 本地：先灌页面 `__bc`(7558) 再跑模块 / 先跑模块再灌 / 只跑模块 | 三者都 `mns0201_` len 136 |
| 真 Firefox 页面里 eval 保存的 ds + mns 模块 | `__bc`/`_dsf` 能出来，`window.mnsv2` 仍 `undefined` |
| 页面内调用时删 `__bc`/改 `_dsn`/`_dsl`/`_dsf`、干掉 canvas/audio/getComputedStyle | 前缀仍 `mns0301_`（评级在注册时固化） |

→ `/api/sec/v1/scripting` 每次会话下发的 payload 内容不同（`__bc` 2466 vs 7558），离线复现必须同时复现"当次会话那份 payload"和"站点自己的加载顺序"，
这两点静态文件都替代不了。所以 `x3` 的可靠来源仍是"已注册 `mnsv2` 的页面"。

### 取 payload 本身不需要浏览器（新增）

`POST https://as.xiaohongshu.com/api/sec/v1/scripting`
body `{"callFrom":"web","callback":"","type":"<t>","appId":"xhs-pc-web"}`，`type` 直接选择模块：

| type | 字节数 | 内容 |
|---|---|---|
| `ds` | 59813 | 解释器 + `getdss()`，执行后给 `window.__$c`/`__bc`/`_dsf` |
| `mns` | 54898 | `(function(){ function Brook()…` |
| `mnsv2` | 54227 | `(function(){ function Nami()…` |
| `sign` | 54272 | `(function(){ function Mihawk()…` |
| `sdt` | 54221 | 同上族 |
| `fingerprint` | 54184 | 同上族 |

用 `curl_cffi` + 会话 cookie 直连即可拿到（`tools/fetch_scripting.py`、`tools/probe_scripting_types.py`），无需浏览器。

### VM 容器格式已完全解出（`offline/diff/`，`node offline/diff/analyze.mjs` 可复跑）

| blob | 字节 | 代码段 | 常量池 | XOR 键 | 反汇编 |
|---|---|---|---|---|---|
| 页面 `__bc` | 3779 | [28,1650) 1622 | 55 组 / 2127B | 31 | 736 条 / 43 种 op，精确落位 |
| 页面 `__$c` | 1233 | [28,1153) 1125 | 12 组 / 78B | 121 | 第 32 字节遇 `0x04` → **另一代 opcode 表** |
| 安装器 `__$c` | 116541 | [28,94051) 94023 | 319 组 / 22488B | 107 | 42826 条 / 64 种 op，精确落位 |

头结构（从 loader 反混淆读出，非推测）：`magic "VTKBBQFM"(8B)` → 1B（读后丢弃）→ 3B 保留 → **4B XOR 键隐写（byte12..15 低 2 位 ×4）** → 8B 保留 → `u32BE 代码长度(hex 字符)` → 代码段 → `u16BE 组数` → 前缀码常量池（`0xxxxxxx`/`10xxxxxx`/`11xxxxxx` 变长）。

判定：**slice=false, sameVM=true（证明级）** —— 页面 `__bc` 是**指纹程序**（常量池含 `xhsFingerprintV3`/`xsecappid`/base64 编码器/`window._0c6b9e549fef9ab9b4798ad1f12ea82b`），页面 `__$c` 是 **ds/哈希程序**（常量池是 murmur3/splitmix64 常数 + `_dsl`），两者都不是 mns 程序；`__bc` 中不含 `__$c`（两者自 byte 9 起就不同，7558=2466+5092 只是 hex 字符数巧合）。

### 装载点与外部程序加载（`offline/selector/`，`node offline/selector/run.mjs` = PASS）

- 程序来源**只有 2 处**：`var __$c='<hex>'`(@53996) 与调用点 `glb[_AUuXfEG27Xa3x](__$c,[…])`(@287142)；`_0x30754b` 是编译器首参，不是被赋值变量。
- `loadExternal(hex)` 已实现：喂自带程序 → 与原文**逐字节相同**（`mns0201_…` len 136，需冻结随机源）；喂页面 `__bc`(7558) → 容器校验通过、被编译执行、`__bc` 如实等于输入（**无静默回落**），随后 `EXTERNAL_PROGRAM_REJECTED: encodeURIComponent is not a constructor`（7558 要 env 槽 5 是构造器、槽 3 是 document 类；0201 代槽 3 是 `undefined`、document 在槽 11）。
- 结论：**「喂 7558 给 0201 安装器 → 拿 mns0301」不可达**（env 契约不同 + 指令代差，6 步阶梯不收敛）。要 mns0301 必须拿到**那一代安装器/程序本身**。

### 另外三条否证（主代理实测）

- `mnsv2` 的额外实参（4/5 参、`3`、`"3"`、`{signType:"x3"}`、args 对象…共 11 种）**全部仍是 `mns0201_` len 136** → 代次不由调用参数选择。
- `window.seccallback` 的**返回值**（undefined/function/object/string/number/globalThis）对 payload 结果零影响，`win_set` 仍 0 条、IIFE 仍返回 `undefined` → 它只是上报通道（交的是 `websectiga` 按 14 字符拆开的值）。
- 全量扫描本地 bundle：容器 magic `56544b424251464d` 在 xiaohongshu 版、rednote 版各只出现 **2 次**（同一份 mns 程序），`/scripting` 16 个 type 全是 ~54KB 同族，**不存在第二份 mns 程序**。


### 但 `mnsv2`/`sign` 这几个 payload 在 Node/jsdom 里跑不起来（卡点已定位到指令级）

* 现象：`TypeError: func.apply is not a function`（jsdom、纯 vm、`<script>` 注入三种方式都一样）。
* 定位：把 payload 里 VM 的 call 指令插桩（`signer/patch_call_opcode.cjs`）后打印出被调值，
  结果是 `typeof func === "undefined"`，`ref` 是 VM 的变量描述对象
  （`_ace_45681/_ace_72e9/_ace_79887/_ace_0d6ab`）→ **程序要调用的某个宿主钩子在沙箱里不存在**。
* 已排除：UA/platform/webdriver/硬件参数、localStorage（`b1`/`webSsk`/`p1`）、`__$c`/`__bc` 注入、
  DOM 宽容 shim、`Reflect`、给所有未定义全局返回可调用 stub（会让 `typeof` 判断失真，仍失败）。
* 结论：这几个 payload 依赖站点页面注入的宿主钩子，钩子名每次会话随机，且不在 `vendor-dynamic.js` 里。
  要纯 Node 跑通，需要先逆出这个钩子的契约（名字 + 语义），工作量明显大于"页面出值"。

### 钩子名已抓到（`offline/probe_desc.cjs`）

把 VM 的 call 指令插桩，打印被调描述对象：

```
{"a":"number:0","b":"object:[object Window]","c":"string:fbejkbakrbadskfe","d":"number:1"}  argTypes=(空)
```

即 VM 在调用 **`window.fbejkbakrbadskfe()`（0 参数）**，结果 `undefined` → `undefined.apply(...)` 抛错。
但把该名字挂成函数（返回 `undefined/''/0/1/true/32hex/{}/[]/function` 逐个试）**仍然在同一处失败**，
说明它只是第一道闸门，后面还依赖别的未满足条件（`mns`/`mnsv2`/`sign`/`sdt`/`fingerprint` 五个 payload 报错完全一致）。



---

## 7. 已知限制

* 会话态（`a1`/`web_session`/`sec_poison_id`/`websectiga`）会轮换；`x-s-common` 建议与 cookie 同源，否则容易掉进 461。
* 频率高会触发风控（`300011 账号异常`，页面被重定向到 `/website-login/error`）。实测连打三次就会触发，建议间隔 ≥5s（8–10s 更稳）。
* `x-s` 与**具体 body** 绑定：body 任一字节变化都要重新签。
* `x-s-common` 生成入口没有找到公开函数（10 个常见命名全 `undefined`），当前用抓到的会话值；换代后需要重抓。
* 只在 `homefeed` 上做了完整验证；同一套 `XYS_` 也用于 `search/notes`、`user_posted`、`feed`、`comment/post`（站点 `anti_hp_sign_config.signIncludesUrl` 明示），但未逐个复验。

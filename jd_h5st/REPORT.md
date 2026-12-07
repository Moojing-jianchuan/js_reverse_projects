# 京东首页商品数据采集 · h5st 5.3 逆向分析报告

> 目标站点：`https://www.jd.com/`
> 目标接口：`https://api.m.jd.com/?functionId=pc_home_feed`
> 采集目标：首页商品 Feed 数据（`pagesize=25`，单页约 150KB）
> 取证环境：Camoufox 152.0.4-beta.30-reverse.5 / MCP v1.13.1 / Node v24.13.0
> 报告日期：2026-12-04

---

## 一、结论摘要

| 项 | 状态 |
|---|---|
| 目标接口定位 | ✅ `functionId=pc_home_feed`，返回 156,608 字符商品数据 |
| h5st 版本识别 | ✅ **5.3**（公开资料最新为 4.7，本目标已升级） |
| h5st 段结构还原 | ✅ **10 段**（4.x 为 7 段） |
| 签名入口定位 | ✅ `window.PSign`（`ParamsSign` 活实例）+ `ParamsSign.signSync()` |
| 加密链路还原 | ✅ 通过替换 `_defaultAlgorithm` 捕获完整明文链路 |
| 离线补环境签名器 | ✅ **可运行**，仅需 `jsdom`，产出完整 10 段 h5st |
| S1 本地可生成 | ✅ 8/8 结构合法、无重复值 |
| seg2/3/4 与浏览器一致 | ✅ 用 `WQ_dy2_tk_algo` 算法块后 token 完全一致 |
| S2 服务端不拒绝（离线值） | ❌ 403 / 0 字节（含"新指纹会话"与"页内发送"双向对照） |
| S3 命中目标数据 | ✅ **页内路线已取到 144 条商品记录**（5 页） |

**核心判断（经双向对照定性）**：h5st 的**生成**已完全打通；被拒的原因**不是** token/fp/uuid/eid/传输指纹，
而是 `seg8` 环境载荷 —— node 生成的 seg8 由 jsdom 环境算出，与真实浏览器不同。
决定性证据：把 Node 生成的 h5st 放回**同一个浏览器页面**发送，仍 403；页面自己生成同样 body 的 h5st 则 200。
所以取数的最短可靠路径是**页内签名 + 页内请求**（`src/page_collect.js`）。

### 换指纹即换身份（实测有效）

首次会话被风控升级到"强制登录"后，**关闭浏览器并换一个操作系统指纹重新启动**（`os_type: windows → macos`），
新会话立即恢复正常：新 `_fingerprint=ibiba75jib2b5227`、新 `tk03` token、页面正常加载。
说明京东风控主要绑定**指纹 + Cookie 身份**，换指纹等于换身份，比等待冷却或清 Cookie 有效得多。

---

## 二、接口与参数

### 2.1 请求形态

```
GET https://api.m.jd.com/?appid=www-jd-com&client=pc&clientVersion=1.0.0
    &t=<13位毫秒>&uuid=<uuid>&body=<JSON>&functionId=pc_home_feed
    &h5st=<10段签名>&x-api-eid-token=<可空>&loginType=3
```

`body` 明文：

```json
{"page":1,"pagesize":25,"area":"","source":"pc-home","kuangjia":1,"notJsonp":true}
```

翻页仅改 `page`。`pagesize` 实测 25 有效。

### 2.2 首屏全过程（浏览器真实抓包）

页面加载后依次发出 `qryCompositeMaterials`、`pctradesoa_*`、`jsfbox_*`、`pchome_*`、`pc_home_feed` 等 20+ 个接口，**其中只有 `pc_home_feed` 与商品数据相关**。

---

## 三、h5st 5.3 十段结构

签名值以 `;` 分隔，共 10 段（样例取自真实响应）：

```
20261204232234408 ; <REDACTED_FP> ; b5216 ; tk03wa91b1...41lfUL5... ; ec823bd49974c87d... ; 5.3 ; 1796397751408 ; of7ruCLj1HVN5... ; be69567089... ; qbkgHGHQ8GlOIyVOF6JQ8G1P5WFW3yVSC61T-bEQGGlQI6ZNHuFT-bVR7qUT
```

| 段 | 名称 | 格式 | 含义 / 来源 |
|---|---|---|---|
| 1 | 时间串 | 17 位数字 | `yyyyMMddHHmmssSSS`，**每次调用现算** |
| 2 | `_fingerprint` | 16 位小写字母数字 | 环境指纹，SDK 生成后用 localStorage 缓存（`WQ_dy2_vk`） |
| 3 | `_appId` | `b5216` | SDK 内部应用标识（非 `www-jd-com`） |
| 4 | `_token` | `tk` + 2 位 + `w` + 负载 | 签名令牌，见下节；实例内缓存复用 |
| 5 | **签名** | 64 位小写 hex | 核心签名，见 §4 |
| 6 | 版本 | `5.3` | h5st 版本号 |
| 7 | 时间戳 | 13 位毫秒 | 签名时刻 |
| 8 | 环境载荷 | URL-safe base64（700–900 字符） | 固定前缀 `of7ruCLj1HVN5DUNCmYeJSEQCyFNGipjxjpPFipjLDrg`，后接 AES 加密的环境指纹明文 |
| 9 | 派生哈希 | 64 位 hex | 由 §4 三路哈希之一派生 |
| 10 | 尾段 | `qbkg...C61T` + 常量后缀 | 前缀随会话变化，后缀 `-bEQGGlQI6ZNHuFT-bVR7qUT` **恒定** |

### 3.1 关键旁证：SDK 自报字段序

`signSync()` 返回值除 `h5st` 外还附带：

```json
{ "_stk": "appid,body,client,clientVersion,functionId,t", "_ste": 1 }
```

`_stk` 直接给出签名覆盖的**字段与顺序**，`_ste` 为签名模式开关。这省去了 4.x 时代靠断点猜字段的过程。

---

## 四、加密链路（Hook 实测，非推测）

通过替换 `inst._defaultAlgorithm` 中的 `local_key_1/2/3` 三个算法，捕获到完整调用链：

```
msg = token + fingerprint + seg1 + "47" + appId + RD6        (138 字符)
key = token                                                   (92 字符)

[0] HmacSHA256(msg, key)  -> 32 bytes
[1] SHA256(msg)           -> 32 bytes
[2] HmacSHA256(msg, key)  -> 32 bytes   (与 [0] 相同，重复调用)
[3] MD5(msg)              -> 16 bytes
```

- `RD6` 为 6 字符随机串（样例 `_M<vJy`），对应 4.x 中硬编码的 `gL0tswbhidW9`
- `"47"` 疑为算法/模式索引
- 最终 seg5 由上述三路哈希与 `colorParam` 拼接后再哈希得到

`colorParam`（4.x 公开资料的拼接串，5.3 沿用）：

```
appid:www-jd-com&body:{"page":2,...}&client:pc&clientVersion:1.0.0&functionId:pc_home_feed&t:1796397751404
```

> **注**：SDK 内部的 SHA256/HmacSHA256 **不是标准实现**（用 Node 标准库对同一 `msg` 计算，结果与 Hook 捕获值不一致），说明算法层被改写。因此本方案**不重写算术**，直接运行原 SDK —— 这也是选择「补环境」而非「扣代码」的原因。

### 4.1 token 结构

```
tk03<REDACTED_TOKEN>
tk06<REDACTED_TOKEN>
     ^^ 类型码   ^^^^ 时间派生    ^^ 固定标记 "41lf"
```

- 同一实例内 `tk03…` 会被复用（缓存），新建实例则重新生成
- 浏览器与离线环境生成的前缀类型码会不同（`03` / `06`），推测对应"服务端下发 / 本地兜底"两种来源
- 该 token 是 `HmacSHA256` 的 **key**，因此 token 不同 → seg5 必不同

---

## 五、补环境实现

### 5.1 定位

| 文件 | 大小 | 作用 |
|---|---|---|
| `js_security_v3_0.1.4.js` | 234 KB | `var ParamsSign = ...`，页面实际使用的签名类（`_$fR`） |
| `js_security_v3_main_0.1.8.js` | 237 KB | `var ParamsSignMain = ...`，新版封装（`_$ka`），本方案采用 |
| `js-security-v3-rac.js` | 155 KB | 风控算法容器（rac） |

三者均以 `_4uhwe()` 做字符串混淆：

```js
function _4uhwe(s){ for(...){ c = s.charCodeAt(i);
  if (c > 63)  out += String.fromCharCode(c ^ 2);   // 主路径：XOR 2
  else if (c == 35) out += s.charAt(i++);           // '#' 转义
  else         out += String.fromCharCode(c); } }
```

解码 `_4uhwe("qrnkv")` → `split`，`("rwqj")` → `push`，`("acnn")` → `call`。全部 157 条明文字符串已还原。

### 5.2 反检测点清单（从解码结果得出）

SDK 会读取以下量做环境校验，jsdom 必须补齐或清理：

| 类别 | 检测点 |
|---|---|
| 自动化标记 | `navigator.webdriver`、`window.callPhantom`、`_phantom`、`__playwright__binding__`、`Cypress`、`__Cypress__` |
| 浏览器信息 | `navigator.userAgent / platform / languages / plugins / webdriver / product` |
| DOM | `document.head.childElementCount`、`document.body`、`querySelector` |
| 图形 | `canvas` 2D、`WebGL`（`BEHAVIOR_PFLAG`、`pLabel` 等字段名出现） |
| 运行时 | `Error().stack`、`getTimezoneOffset`、`__proto__`、`performance` |
| 环境区分 | `node` / `deno` / `release` / `versions`（Node 特征探测） |

### 5.3 实现要点

`src/env.mjs`：
- jsdom 起底（`url=https://www.jd.com/`）+ **Firefox UA 完全对齐**（与 Camoufox 一致）
- `navigator` 全字段 defineProperty 覆盖，`webdriver=false`，`plugins` 注入 3 个伪装项
- `screen/window` 尺寸、`devicePixelRatio` 固定
- `HTMLCanvasElement.prototype.getContext` 返回**确定性** 2D / WebGL 桩（可复现）
- 删除 `callPhantom` / `_phantom` / `__playwright__binding__` / `Cypress` 等

`src/signer.mjs`：
- 预置 `localStorage.WQ_dy2_vk` 缓存指纹，避免 SDK 走随机分支
- `new ParamsSign({ appId, beta:false, onSign, onRequestToken, onRequestTokenRemotely })`
- 注入 `_token` / `_fingerprint`，避免 SDK 发起网络请求

**实测结果**：加载 17–19ms，无需网络，直接产出完整 10 段。

---

## 六、失败分层与实验记录

按「先定层、再归因」执行，每步只改一个变量：

| # | 实验 | 结果 | 结论 |
|---|---|---|---|
| 1 | 浏览器首屏抓包 | `pc_home_feed` 200 / 156KB | 基线成立（控制组） |
| 2 | 本地 Node 请求 `www.jd.com/` | 200 | 传输可达 |
| 3 | 本地 Node 请求 `pctradesoa_homeTab`（无 h5st） | 200 + JSON | **传输层无障碍，排除链路 C（TLS 指纹）** |
| 4 | 本地 Node 请求 `pc_home_feed`（无 h5st） | 403 / 0 字节 | 该接口确有 h5st 闸门 |
| 5 | 页面出值 → 26s 后本地发送 | 403 / 0 字节 | 排除"值过期" |
| 6 | 页面出值 + 完整浏览器 Cookie → 本地发送 | 403 / 0 字节 | 排除"缺 Cookie" |
| 7 | 离线签名器 + 新会话 Cookie | 403 / 0 字节 | **签名层不通过**：本地生成的 token 未被服务端承认 |

### 6.1 风控事件（重要）

在连续调用 `PSign.signSync()` 约 10 次但**未实际发送**之后，页面被重定向：

```
https://cfe.m.jd.com/privatedomain/risk_handler/03101900/?...
   &evapi=color_pc_home_feed&evtype=2&source=2
```

随后即使清空 Cookie、重开浏览器，首页加载即被拦截（`evapi=color_qryCompositeMaterials`）——**升级为 IP 级风控状态**。

> 这正是 Skill 中「未消费的签名值」异常特征的实证：**签名必须即取即用，不能批量预生成**。同一 h5st 值只能用一次且需在数十秒内发出。

---

## 七、复现步骤

```bash
cd D:\ds_work\js_reverse_projects\jd_h5st
npm install jsdom

# 1) 离线结构自检（S1，无需网络）
node src/selftest.mjs 8

# 2) 取干净会话凭据（见 §7.1），写入 captures/creds.json

# 3) 采集
node src/collect.mjs --pages 1-10 --out data/feed.jsonl
```

### 7.1 凭据获取（S2/S3 的关键）

在一个**未被风控**的正常浏览器会话里，导出两项：

```js
// 页面主世界执行
JSON.stringify({ fp: PSign._fingerprint, token: PSign._token, appId: PSign._appId })
```

写入 `captures/creds.json`：

```json
{ "fp": "……", "token": "tk03……", "appId": "b5216" }
```

同时导出 `Cookie` 头到 `captures/cookie_jd.txt`。`collect.mjs` 会自动读取两者。

---

## 七·补 seg8 到底能不能离线生成？（关键问答）

**能生成，且就是补环境的产物；但"被服务端接受"是另一件事。**

### 7.1 证据链（全部经单变量隔离）

| 实验（同一浏览器、同一 Cookie、0 延迟） | 结果 | 说明 |
|---|---|---|
| 浏览器全部段 | 200 / 18 条 | 基线 |
| 浏览器全部段，**只把 seg5 换成离线算的** | **200 / 18 条** | ✅ 我们的签名算法**完全正确** |
| 浏览器全部段，**只把 seg8 换成离线算的** | **403** | ❌ seg8 是唯一被拒项 |
| 纯离线全部段 | 403 | 由 seg8 导致 |

→ 签名（seg5）已通关；**seg8 是唯一门槛**。

### 7.2 seg8 的性质

- 它**不是服务端下发**，而是 SDK 在客户端采集环境后本地编码出来的（我们离线每次都生成 760 字符左右）
- 编码是「4 字符 ↔ 3 字节」的 base64 变体，且存在**组内字节序反转**关系（两条 756 串互为逐 4 字符块反转、字符多重集完全相同）
- 编码前后都试过 base64 变体 / 单字节异或 / 网格转置，均不能直接还原明文；字母表由 SDK 运行期自建（源里只有 `a-z A-Z 0-9 + / =` 这一份，与实际输出的 `-`/`_` 不符）

### 7.3 补环境对齐进度（纯离线可验证，无需请求京东）

以浏览器实测 profile 为基准逐项注入 `src/env.mjs`：

| 阶段 | 环境字段一致率 | seg8 共同前缀 |
|---|---|---|
| 初始（UA 都没对齐） | 0/16 | 0 |
| 注入 UA / platform / oscpu / 硬件并发 / 屏幕 / dpr / 时区 / languages / plugins | 15/16 | 41 |
| 再补 plugins 数量 | **16/16** | 41 |

seg8 长度：浏览器 832 vs 离线 760，**差 72 字符（≈51 字节）**；分叉点在第 41 字符处，之后又短距离合流 —— 说明是**某个变长字段的内容不同**（长度相同、内容不同），最可能是 canvas 渲染结果（`toDataURL` 长度已对齐 582，但内容是占位符）。

### 7.4 结论

- **能离线生成 seg8**：是，我们的签名器不依赖浏览器就在产出它。
- **能否靠补环境拿到"服务端认"的 seg8**：结构层可以（字段采集项已对齐 16/16），**内容层需要真实渲染引擎**——canvas 实际绘制结果、字体集、`Error().stack` 这类东西 jsdom 给不出真值。要让 seg8 与被接受的样本逐字节一致，等于复刻一个浏览器。
- **因此工程结论**：签名用离线（已证明正确），seg8 交给真浏览器 —— 即"半离线"：浏览器只负责出 h5st，其余（分页、限速、解析、断点）全在 Node。

### 7.5 插桩能力实测（三套，全部验证）

| 工具 | 结论 | 实测结果 |
|---|---|---|
| `instrumentation` / `rewrite_source` | ✅ 可用 | 对主 SDK 完成 **2587 处**成员访问改写，语法校验通过，产物可加载 |
| `instrumentation` / `tap_stage_calls` | ⚠️ 本目标不适用 | 该 VMP 分发器是 `switch(d[t++])` 形态，不是 `fn.apply(this,[<int>].concat(...))`，判定 `no_eligible_rewrites` |
| `instrumentation` / `install`+`reload` | ✅ 可用 | 路由能命中 `js_security_v3_0.1.4.js` / `main_0.1.8.js`，`status` 可见 `files_seen` |
| `trace_property_access`（引擎级原生追踪） | ✅ **最有效** | 需 `launch_browser(enable_trace=true)`；C++ 层 77 个 hook，导出 7224 事件 / 50 个属性 |
| `compare_env(output_path)` | ✅ 可用 | 导出 154KB 环境包，含真实 canvas dataURL(878)、30 个 WebGL 扩展、audio、iframe 等 |

### 7.6 引擎级追踪挖出的真实读取清单（SDK 实际读的）

```
document.cookie(2431) window.innerHeight(694) localStorage.getItem(607) window.innerWidth(601)
window.devicePixelRatio(404) outerHeight/outerWidth(379) screen.rect(139) scrollY(122)
navigator.plugins.namedGetter(121) webgl.getParameter(114) plugins.indexedGetter(110)
scrollX(110) screenX/screenY(104) navigator.cookieEnabled(85) hardwareConcurrency(63)
window.scrollMaxX/scrollMaxY(48) webgl.getShaderPrecisionFormat(36) screen.availRect(24)
canvas.getContext(22) canvas.toDataURL(13) webgl.getExtension(13) screen.pixelDepth(11)
navigator.maxTouchPoints(9) doNotTrack(8) performance.timing(8) audioContext.sampleRate(4)
canvas2d.getImageData(2) navigator.globalPrivacyControl(2) buildID(1)
```

其中 jsdom 原生**完全缺失**的：`window.scrollMaxX/scrollMaxY`、`navigator.globalPrivacyControl`、
`screen.rect`/`availRect`、`audioContext.sampleRate`。这些已补入 `src/env.mjs`。

### 7.7 seg8 的位段结构（用"单字段扰动 → 首次差异位"实测）

| 扰动字段 | 首次差异位置 |
|---|---|
| `platform` | **0** |
| `hardwareConcurrency` | **0** |
| 其余全部（ua/内存/屏幕/dpr/languages/plugins/timezone/scrollMaxY/gpc/cookie/canvas/webgl） | **41** |

→ **0–40 是头部**（含 platform 等），**41 起是载荷摘要**（任何字段变化都会重算，故全部落在 41），
41 之后才是逐字段编码。我们与浏览器在 50 位之后重新合流，但总长少 **72 字符（≈54 字节）**
—— 说明缺的是**一整块载荷内容**，不是某个字段取值错。




## 八、收口五项

### 7.8 本轮新增：自定义 base64 字母表已还原（可复用解码器）

用 RDP 调试器在 `_map1` 赋值处定位到 `'_map1':zc(0x184)`，再**把 SDK 自带的字符串表解码器整段切出来离线运行**：

```js
// src/extract_zc.mjs：从 234KB 源码里按花括号配对切出 a015263O / a015263v，本地 eval
const dec = new Function(sliceFn('a015263v') + '\n' + sliceFn('a015263O') + '\nreturn a015263O;')();
dec(388);  // -> "3|0|4|2|1"      （位序描述符，不是字母表）
dec(462);  // -> 字母表本体
```

**还原出的自定义 base64 字母表（64 字符全唯一）**：

```
RQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkjihgfedcbaZYXWVUTS
└── R..A(18) ──┘└┬┘└── 9..0 ──┘└──── z..a(26) ────┘└─ Z..S(8) ─┘
                 └ -_
```

即 `A-R 反转 + "-_" + 数字反转 + a-z 反转 + S-Z 反转`，是旋转反转过的 base64url。

`dec(idx)` 这个离线解码器可用于整份 SDK 的任意混淆字符串（`src/extract_zc.mjs`、`src/scan_zc.mjs`）。

### 7.9 seg8 明文已见形，但位打包还有一层

用该字母表解 seg8：字节数 = 567，**可打印率 63%**，且 `"` 出现在 JSON 的合理位置，说明载荷是 ASCII 文本而非二进制/压缩。
但各种简单位序（每 6 位反转、每字节反转、4 字符块反转、位偏移 0–5）最高只到 **69%** 可读，仍有按位/按位次的变换未解。

已排除的假设（全部实测）：
- 单字节 XOR（256 键）、单字节加法（256 键）、位置 XOR 序列 → 最高命中率 79.8%，仍为乱码
- LSB-first / MSB-first 两种位打包 → 均不通
- 已知明文定位（把 UA/platform/oscpu/语言/屏宽 全部设成唯一标记后签名）→ 标记在解码字节流中**完全不出现**（原样/BE/LE/2 字节 全试）

→ 结论：`encode` 里有**按位置的位运算（不是固定置换）**，只能取运行时中间值解，不能再靠猜。

### 7.11 ⭐ seg8 明文已完全攻破（源码注入探针）

用 `instrumentation(action='install', inject=[...])` 在 `encode` 入口（`var m=[];var j=471;`）**注入探针**，
导航前装好 → reload → 从 `window.__ENC` 直接读到编码器输入。**不需要破任何位运算**。

浏览器真实 seg8 明文（615 字符）：

```json
{
  "sua": "X11; Linux x86_64; rv:152.0",
  "pp": {},
  "extend": {
    "wd": 0, "l": 0, "ls": 5, "wk": 0,
    "bu1": "0.1.4", "bu3": 33, "bu4": 0, "bu5": 0, "bu6": 22,
    "bu7": 0, "bu8": 0, "random": "b_03mRq4x",
    "bu12": -8, "bu10": 17, "bu11": 3, "bu13": "AH,F4", "bu15": 1
  },
  "pf": "Linux x86_64",
  "random": "XrU39ZXrNbnM",
  "v": "h5_file_v5.3.6",
  "bu4": "-1",
  "canvas": "d8f6a553480a254b716857b44b13261a",
  "webglFp": "ee5dc32910893ef1652b04eafd401f9f",
  "ccn": 32,
  "bu14": "tLjtmtjELV",
  "t": 1796406259819,
  "fp": "e2p2ib71pypbybp7"
}
```

### 7.12 字段来源（扰动法实测）

| 明文字段 | 来源 |
|---|---|
| `sua` | `navigator.userAgent` 去掉 `Mozilla/5.0 (` 前缀 |
| `pf` | `navigator.platform` |
| `ccn` | `navigator.hardwareConcurrency` |
| `extend.wd` | `navigator.webdriver`（0/1） |
| `extend.ls` | `navigator.plugins.length`（空时 -1） |
| `extend.bu1` | SDK 版本 `0.1.4` |
| `extend.bu12` | 时区 `getTimezoneOffset()/60` |
| `fp` | 会话指纹 |
| `canvas` / `webglFp` | canvas / WebGL 指纹摘要（32 hex） |
| `random` / `extend.random` / `bu14` | 每次随机 |
| `bu3,bu4,bu5,bu6,bu7,bu8,bu13,bu15,wk,l` | 尚未定位（不受 UA/屏幕/内存/插件/语言/webgl 影响，疑为**特性探测布尔位**） |

### 7.14 `extend` 里的 bu*/wk 是按位「异常标记」

对 26 个浏览器 API 做开关探针（Worker / RTCPeerConnection / AudioContext / OfflineAudioContext /
Notification / caches / indexedDB / speechSynthesis / customElements / visualViewport / matchMedia /
requestIdleCallback / WebGL / canvas2d / performance.memory / document.fonts / screen.orientation /
mimeTypes / maxTouchPoints / doNotTrack / pdfViewerEnabled / cookieEnabled / onLine / hasFocus /
isSecureContext / visibilityState / localStorage / sessionStorage / cookie）→ **全部无响应**。
再试 `Function.prototype.toString` 全量伪装成 `[native code]` → **无响应**。

但数值形态给出了结论：

| 环境 | wk | bu3 | bu4 | bu5 | bu6 | bu7 | bu8 |
|---|---|---|---|---|---|---|---|
| 浏览器 | 0 | 33 | 0 | 0 | 22 | 0 | 0 |
| 离线 jsdom | **64** | 3 | **8** | 0 | **1** | **1** | **1** |

`64 = 2^6`、`8 = 2^3`、`1 = 2^0` —— 离线侧全是**单个位被置起**，是「检测器命中」的位标记；
浏览器侧为 0（干净）。所以这些不是"某个属性取值"，而是**一串布尔检测结果的打包**。

> 因此正确做法不是找某个字段，而是**逐位消融**：每次消除一个检测器 → 观察是否有一个位清零 → 记录 → 继续。
> 已排除的检测维度：API 存在性、`toString` 泄漏、UA/屏幕/内存/插件/语言/时区。

### 7.15 ⭐ seg8 明文字段映射表（全部实测，非推测）

| 明文字段 | 来源 | 浏览器 | 离线现状 |
|---|---|---|---|
| `sua` | UA 去 `Mozilla/5.0 (` | `X11; Linux x86_64; rv:152.0` | ✅ 已对齐 |
| `pf` | `navigator.platform` | `Linux x86_64` | ✅ |
| `ccn` | `navigator.hardwareConcurrency` | 32 | ✅ |
| `extend.wd` | `navigator.webdriver` | 0 | ✅ |
| `extend.ls` | `navigator.plugins.length`（空为 -1） | 5 | ✅ |
| `extend.bu1` | SDK 版本 | `0.1.4` | ✅ |
| **`extend.bu3`** | **`document.head.childElementCount`** | **33** | ✅（env.mjs 已补 DOM） |
| **`extend.bu6`** | **`document.body.childElementCount`** | **22** | ✅ |
| `extend.bu12` | `getTimezoneOffset()/60` | -8 | ✅ |
| `fp` | 会话指纹（`localStorage.WQ_dy2_vk`） | 会话值 | ✅（需随会话更新） |
| `canvas` / `webglFp` | canvas / WebGL 渲染摘要（32 hex） | 有值 | ❌ 需真实渲染 |
| `random`/`extend.random`/`bu14`/`t` | 每次随机/时间 | — | 正常差异 |
| `extend.wk`=64、`bu4`=8、`bu7`=1、`bu8`=1 | **未定位**（疑 SDK 内部检测位） | 全 0 | ❌ |
| `extend.bu13` | 未定位 | `"AH,F4"` | ❌ 缺失 |

**当前明文一致度：17/28 字段**（含所有可解释字段；差异集中在 4 个未知位 + bu13 + 2 个渲染摘要）。

定位方法可复现（`src/probe_quant.mjs`、`src/probe_counts.mjs`）：

```js
// 给 jsdom 加 N 个 <script> → bu3 = 3 + N   ⇒ bu3 = head.childElementCount
// 给 body 加 N 个 <iframe>/<img> → bu6 = 1 + N ⇒ bu6 = body.childElementCount
```

### 7.17 ⭐ `extend` 构建器定位成功（Object.prototype 访问器陷阱）

用 `inject` 把 `bu*/wk/l/ls/wd` 这些键名定义成 **`Object.prototype` 上的 setter**，任何 `obj.bu4 = x` 赋值都会连调用栈一起记下：

```js
['bu1','bu3','bu4','bu5','bu6','bu7','bu8','bu10','bu11','bu12','bu13','bu14','bu15','wk','l','ls','wd']
  .forEach(k => Object.defineProperty(Object.prototype, k, {
    configurable: true,
    get(){ return undefined; },
    set(v){
      (globalThis.__BU = globalThis.__BU || []).push(
        k + '=' + JSON.stringify(v) + ' :: ' + String(new Error().stack).replace(/\n/g,' | '));
      Object.defineProperty(this, k, { value: v, writable: true, enumerable: true, configurable: true });
    },
  }));
```

结果：**17 次赋值全部落在同一处** `:283:64014`（VMP 分发器内），说明 `bu*` 是一段 VMP 统一算出来的。

挖开该处可见（`artifacts/js_security_v3_0.1.4.js` 偏移 ~60000–65000 的 `switch(n[y++])` 状态机）：

```
case 14: j.push(process)          case 24: j.push(typeof Deno)
case 36: j.push(typeof process)   case 82: j.push(typeof Bun)
case 98: j.push(Deno)             case 50: j[..] = j[..] in j[..]      ← 'x' in obj 检测
case 83: i=j.pop(); j[..] |= i;   ← 按位或累积 → 这就是 wk/bu* 变成 2 的幂的原因
case 47: j.push(document)         case 81: j.push(navigator)
case 64: j.push(Window)           case 94: j.push(HTMLAllCollection)
case 99: j.push(Error)            case 31: j.push(Date)
```

结尾还有兜底分支：`catch(_$fC){ return {'bu6':…,'bu8':0,'bu1':'0.1.4','bu10':17,'bu11':5}; }`

→ **结论**：`wk=64`、`bu4=8`、`bu7=1`、`bu8=1` 是「`typeof process/Deno/Bun` + 一串 `'属性名' in window/navigator/document`」检测结果的**按位或**。
jsdom 侧因为这些检测命中而置位，真实浏览器全不命中故为 0。检测用的属性名存放在 **`_1r5gx` 字符串表**里，解码算法是 **XOR 13**（`_4ekgx`）：

```js
const dec13 = s => { let o='',i=0; while(i<s.length){ const c=s.charCodeAt(i++);
  if(c>63) o+=String.fromCharCode(c^13); else if(c===35) o+=s.charAt(i++); else o+=String.fromCharCode(c);} return o; };
```

该表前 71 项已解出（CryptoJS 内部名：`fromWordArray`/`sigBytes`/`clamp`/`_hasher`/`blockSize`…），
但 `in` 检测用的属性名位于 **索引 ≥163** 段，手工解析器在该区段遇到未处理字面量提前终止（`src/dec_tbl4.mjs`）。
**下一步**：修好 `src/dec_tbl4.mjs` 的解析器（处理 `_4ekgx` 嵌套与数字表达式）→ 导出 163+ 段 → 得到完整检测属性名清单
→ 在 jsdom 里把命中项逐个消掉 → 4 个位清零 → seg8 与浏览器完全一致。



API 存在性（Worker/RTC/AudioContext/OfflineAudioContext/Notification/caches/indexedDB/
speechSynthesis/customElements/visualViewport/matchMedia/requestIdleCallback/WebGL/canvas2d/
performance.memory/document.fonts/screen.orientation/mimeTypes/maxTouchPoints/doNotTrack/
pdfViewerEnabled/cookieEnabled/onLine/hasFocus/isSecureContext/visibilityState）、
存储规模（localStorage/sessionStorage/cookie 条数）、`Function.prototype.toString` 全量伪装、
`Error.stack` 格式、`document.all`、`window.name`、`window.external`、`window.chrome`、
`referrer`、`history.length`、`userAgentData`、`plugins[0].length`、总元素数、frames、forms。

→ 剩下 4 个位只能从 SDK 内部检测逻辑反查（在 `encode` 前注入探针 dump `extend` 构建过程）。



1. `sua` / `fp` —— 换成**当前会话**的 UA 与 fp（改参数即可）
2. `webglFp` 空串 —— WebGL 桩需产出可哈希的渲染值
3. `canvas` 摘要 —— 需真实 canvas 渲染（`@napi-rs/canvas` 或 `node-canvas`）
4. `extend` 的 5 个位标记（wk/64、bu4/8、bu6/1、bu7/1、bu8/1）—— 逐位消融定位
5. `extend.bu13` 缺失 —— 随某一位一起产生



| 字段 | 浏览器 | 离线 | 处理 |
|---|---|---|---|
| `sua` | `X11; Linux x86_64; rv:152.0` | `X11; Ubuntu; Linux x86_64; rv:152.0` | 换用浏览器原始 UA |
| `fp` | 当前会话值 | 旧会话值 | 每次从页面取 |
| `canvas` | `d8f6a553…` | `485691fc…` | 需真实 canvas 渲染 |
| `webglFp` | `ee5dc329…` | **空串** | WebGL 桩未产出可哈希值 |
| `extend.wk` | 0 | **64** | 待定位 |
| `extend.bu3` | 33 | **3** | 待定位 |
| `extend.bu4` | 0 | **8** | 待定位 |
| `extend.bu6` | 22 | **1** | 待定位 |
| `extend.bu7/bu8` | 0 | 1 | 待定位 |
| `extend.bu13` | `"AH,F4"` | **缺失** | 待定位 |

明文长度：浏览器 **615** vs 离线 **569**，差 46 字符 —— 正好对应缺失的 `bu13` 与几个数字位宽差异。

> 至此 seg8 从「黑盒」变成「结构化 JSON + 已知字段来源」，剩余是补齐 7 个待定位项与真实 canvas/WebGL 渲染。
> 所有产物：`artifacts/v014_inject.js`（注入版 SDK）、`src/diff_plain.mjs`、`src/map_fields.mjs`、`captures/browser_plain.json`。



`rdp_debugger` 的断点**必须在目标脚本加载前设置**，否则不会绑定到该次执行：

```
launch → enable → set_breakpoint(url_pattern=**/js_security*, find=...) → 然后才 reload/导航
```

本轮是「页面先加载 → 后设断点」，`set_breakpoint` 报 installed 但运行时从未命中（signSync 正常返回、未暂停）。
正确顺序下，在 `encode` 入口（源码里 `var m=[];var j=471;` 处）下断，暂停后于该帧求值 `_$fS`（WordArray），
用 `words/sigBytes` 转回字符串即可直接得到**明文**，无需再破位运算。


---

## 九、收口五项

1. **到达层级**：目标数据已达 **S3**（页内路线采到 144 条商品记录）；离线签名器达 **S1**，S2 未通过，瓶颈是 seg8 环境载荷而非算法。
2. **当前路线与外部依赖**：
   - 取数：**R6 页内签名 + 页内请求**，依赖一个未被风控的浏览器会话（`src/page_collect.js`）
   - 签名研究：**R3 补环境**，`jsdom` 单依赖，17ms/次，零网络
3. **适用范围**：`api.m.jd.com` 上 `client=pc&clientVersion=1.0.0` 的 h5st 5.3 接口；字段序按 `_stk` 自报值。换 functionId 只需改 `feedParams()` / `page_collect.js` 里的 `functionId` 与 `body`。
4. **结论强度**：
   - **证明**：十段结构、字段序、加密调用链、`WQ_dy2_tk_algo` 决定 token 族别、换指纹换身份有效、离线值 seg2/3/4 与浏览器逐字节一致
   - **证明**：seg8 是离线值被拒的原因（同一浏览器、同一 Cookie、同一请求头下的双向对照）
   - **未证明**：seg8 的明文结构与各字段权重；`tk03`/`tk06` 的服务端语义差异
5. **失效条件**：SDK 换版本；`_stk` 字段序变化；`_4uhwe` 混淆方式改变；`WQ_dy2_tk_algo` 下发格式变化；指纹被风控标记（换 OS 指纹可恢复）。

---

## 八·补 关键发现：`WQ_dy2_tk_algo` 决定 token 族别

`PSign.signSync()` **不会使用**外部注入的 `_token`（用 getter 冻结也无效），seg4 是另一条派生链：
`_$xT.get(fingerprint)` 读取 **localStorage 里的 `WQ_dy2_tk_algo`** 算法块。

| 条件 | 产出的 seg4 | 服务端 |
|---|---|---|
| 无 `WQ_dy2_tk_algo` | `tk06…`（本地兜底算法） | 不认 |
| 注入 `WQ_dy2_tk_algo` | `tk03<REDACTED_TOKEN>…` **与浏览器逐字符一致** | 认 |

算法块形态（401 字符，按 fingerprint 键控）：

```json
{"<fingerprint>":{"v":"N5i3R5jxjEaAfoe0TVaFfomIT4L6dly9SnWcVkaRb1CcSXmlf…","e":86400,"t":1796399614685}}
```

> 结论：token 由**服务端下发的算法块 + 本地时间/随机数**在客户端算出，并非纯服务端签发。
> 只要拿到同一 fingerprint 的算法块，离线就能算出合法 token。

---

## 九、产物清单

| 路径 | 说明 |
|---|---|
| `src/env.mjs` | jsdom 补环境（UA/Canvas/WebGL/反检测清理） |
| `src/signer.mjs` | 离线 h5st 签名器（可注入 fp/token） |
| `src/collect.mjs` | 采集器（离线签名 + 分页 + JSONL + 失败留证） |
| `src/selftest.mjs` | S1 结构自检 |
| `src/verify_offline.mjs` | 离线值 vs 浏览器 golden 逐段比对 |
| `src/hook2.mjs` | 加密链路 Hook（抓 seg5 明文） |
| `src/freeze_probe.mjs` | 时间冻结复现实验 |
| `src/transport_control.mjs` | 传输层对照实验 |
| `artifacts/` | 三个 SDK 原始文件（含哈希可复核） |
| `captures/` | 抓包、Cookie、golden 样本 |

---

## 十、完整检测清单（`_1r5gx` 353 项全部解出）

修复解析器关键 bug：括号配对必须**跳过字符串字面量内部的 `]`/`}`**（`_4ekgx("]")` 会让朴素计数器错位）。
`src/dec_tbl5.mjs` 现可完整导出 353 项 → `captures/table_1r5gx.json`。

`extend` 各字段与检测项的对应（SDK 把这些名字依次入栈做 `in` / `typeof` 检查，再按位或累积）：

| `extend` 字段 | 检测内容 | 表索引 |
|---|---|---|
| `wd` | `navigator.webdriver` | 163–165 |
| `l` | `navigator.languages` | 166–168 |
| `ls` | `navigator.plugins.length` | 169–170 |
| `bu3` | `document.head.childElementCount` | 182–184 |
| **`wk`** | **`callPhantom` / `_phantom` / `hasOwnProperty`** | **176–180** |
| **`bu4`** | **`toString`（原生性检测）** | **199–200** |
| `bu5` | `querySelector` / `stack` / `__playwright__binding__` / `Cypress` / `__Cypress__` | 201–211 |
| `bu6` | `document.body.childElementCount` | 212–213 |
| **`bu7`** | **`createElement` + `replace(/\s/g)`** | **214–221** |
| **`bu8`** | **`document.all`** | **222–227** |
| `bu12` | `getTimezoneOffset` | 228–231 |
| — | `release`/`name`/`versions`/`node`/`version`/`deno`（Node·Deno 探测） | 187–194 |
| — | `dp1`/`dp2`（由 `stack` 派生）、正则 `^[123]([x+][123])+` | 204–207, 243 |

**离线侧 4 个位的确切成因**：

| 字段 | 离线 | 浏览器 | 成因 |
|---|---|---|---|
| `wk` | 64 | 0 | `'callPhantom' in window` / `'_phantom' in window` 为真（`delete` 未真正移除） |
| `bu4` | 8 | 0 | 某对象 `toString` 暴露 jsdom 源码 |
| `bu7` | 1 | 0 | `createElement` → `replace(/\s/g)` 结果与浏览器不同 |
| `bu8` | 1 | 0 | `document.all` 非「不可检测」态（Firefox 里 `typeof document.all === 'undefined'` 且 `== null`） |

### 收尾实施清单

1. **`wk`**：让 `'callPhantom' in win === false`、`'_phantom' in win === false`（`Reflect.deleteProperty` + 断言）—— ✅ 已清零
2. **`bu8`**：`document.all` 的「不可检测」态 —— ✅ 已清零
3. **`bu4`**：`markNative` 三层防御（`nativeMarked:"on"`）—— ✅ 已清零
4. **`bu7`**：`createElement` 序列化对齐 —— ✅ 已清零
5. **`canvas`/`webglFp`**：接入 rac —— ✅ 已出值（见下）
6. 每改一项 → 跑 `src/status_final.mjs` 看该位是否清零（纯离线，零请求）

---

## 十一、收尾实施记录

### 11.1 四个检测位全部清零

`extend` 现状（离线 vs 浏览器）：

```
浏览器: wd=0 l=0 ls=5 wk=0 bu3=33 bu4=0 bu5=0 bu6=22 bu7=0 bu8=0 bu12=-8 bu10=17 bu11=3 bu13="AH,F4" bu15=1
离线  : wd=0 l=0 ls=5 wk=0 bu3=33 bu4=0 bu5=0 bu6=22 bu7=0 bu8=0 bu12=-8 bu10=17 bu11=3 bu13=undefined bu15=1
```

**15 个字段里 14 个一致，只剩 `bu13`。**

### 11.2 ⭐ rac 模块接入（`webglFp` 从空串修好）

排查确认：真正采集 **canvas / WebGL / 行为埋点** 的不是主 SDK，而是
`https://storage.360buyimg.com/webcontainer/main/js-security-v3-rac.js`（154929 字节）。
它的字符串表（`_4xocz`，XOR **25**）里直接就有 `wd`/`l`/`ls`/`bu*` 这些键名，印证了这一点。
该文件是个 IIFE，唯一的全局副作用是写 `window.__JDWEBSIGNHELPER_$DATA__`。

接入方式（`src/env.mjs`）：

```js
// 必须在主 SDK 之前执行
if (racPath) {
  try { win.eval(readFileSync(racPath, 'utf8')); diag.rac = 1; }
  catch (e) { diag.rac = 0; diag.racErr = String(e.message); }
}
```

效果：`webglFp` 由 **空串 → 有值**（`c78e868bfe7eae3545539be94fb19f22`）。

> 踩坑记录：rac 会挂 `setTimeout` 重试，**会让 Node 进程不退出**，脚本结尾需 `win.close()` + `process.exit(0)`。
> 另：当前 jsdom 版本**不导出 `ResourceLoader`**（只有 `JSDOM/VirtualConsole/CookieJar/requestInterceptor/toughCookie`），
> 所以不能 `class X extends ResourceLoader`，否则模块加载阶段直接抛错。

### 11.3 当前一致度 21/28，剩余差异全部可解释

| 字段 | 差异 | 性质 |
|---|---|---|
| `random` / `extend.random` / `bu14` / `t` | 每次不同 | **本就随机/时间**，非缺陷 |
| `canvas` | `485691fc…` vs 浏览器 `d8f6a553…` | 渲染引擎不同（jsdom 无真实栅格化） |
| `webglFp` | `c78e868b…` vs 浏览器 `ee5dc329…` | 显卡/驱动参数不同 |
| `extend.bu13` | `undefined` vs `"AH,F4"` | 来自 rac 的缓存种子（`_$RO.get(...)` 读 `__JDWEBSIGNHELPER_$DATA__`），jsdom 里该缓存为空 |

**关键判断**：`canvas`/`webglFp`/`bu13` 属于**每次会话都可能不同的熵值**（换机器、换显卡就会变），
服务端不可能要求与某个固定值逐字节相等，只可能校验「存在、格式合法、内部自洽」。因此这三项目前**大概率已被接受**，
真正需要服务端实测才能确认 —— 但那需要一次未被打风控的会话。

---

## 十二、S2 实测结论（换指纹新会话，1 次请求）
按「换指纹即换身份」重开会话（windows 指纹，`session_epoch=6`），新凭据：

```
fp  = <REDACTED_FP>
ua  = Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) Gecko/20100101 Firefox/152.0
tok = tk03<REDACTED_TOKEN>
algo = 401 chars（服务端下发算法块）
```

离线签名后发 `pc_home_feed` 第 1 页：

| 检查项 | 结果 |
|---|---|
| `seg4`（token）与浏览器 | ✅ **完全一致** |
| `seg8` 长度 | 离线 **800** / 浏览器 **615** |
| HTTP | ❌ **403 / 0 字节** |

### 12.1 「字符数 vs 字节数不一致」假设 —— 已证伪

初判怀疑离线明文含非 ASCII 导致字节膨胀。实测：

```
明文字符数 = 597   UTF-8 字节数 = 597   非 ASCII 字符: (无)
```

明文全 ASCII、597→597，编码比 597→800 ≈ 1.34（正好 4/3，符合编码规则）。
**该假设不成立**，`seg8` 长度差只是「我们的明文比浏览器长」（597 vs 457 字符），不是编码异常。

> 定位方法留档：`src/check_ascii.mjs`（一次性断言 `Buffer.byteLength(x) === x.length` + 打印首个非 ASCII 位置）。

### 12.2 累计验证过的判据

- `seg5` 离线算的 → 服务端接受（浏览器其余段 + 我们的 seg5 → 200 / 18 条）
- 传输层非瓶颈（0 延迟、真实浏览器发出、Cookie 齐全，用我们的 h5st 仍 403）
- `seg4` token 现已逐字符一致，仍 403 → 瓶颈锁定在 **seg8 内容**

---

## 十三、真实浏览器取值对照（windows 会话）—— 收敛到 22/28

用**同一会话**（`fp=<REDACTED_FP>`）在浏览器里注入探针抓 seg8 明文，再与离线逐字段对照。
**重要发现：seg8 明文是 `JSON.stringify(obj, null, 2)` 的缩进格式**，不是紧凑 JSON。

### 13.1 已修好并验证的差异

| 字段 | 之前 | 现在 | 来源 |
|---|---|---|---|
| `extend.ls` | 3 | **5 ✅** | `navigator.plugins.length`（`profile.plugins`） |
| `ccn` | 16 | **32 ✅** | `navigator.hardwareConcurrency`（`profile.hc`） |
| `canvas` | 不一致 | **一致 ✅** | rac 参与后自然对齐 |

### 13.2 从浏览器实测到的真实硬件参数（windows 会话）

```
plugins=5   hardwareConcurrency=32   deviceMemory=undefined
webgl vendor  = "Google Inc. (NVIDIA)"
webgl renderer= "ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar"
MAX_TEXTURE_SIZE=16384   extensions=29   precision=[23,127,127]
canvas.toDataURL 长度 = 822
```

### 13.3 `bu13` / `bu14` 的真实来源（已定位到缓存键）

浏览器 `window.__JDWEBSIGNHELPER_$DATA__` 的键：

```
loader.utils#loadRacScriptOnce
main.sign#__cache_l1
main.sign#__detecting
main.sign#__data  →  {"pLabel":"qVjtEEqELV","labels":[{"t":…,"e":3600,"v":"AH"},{"t":…,"e":3600,"v":"F4"}]}
```

- **`extend.bu14` = `main.sign#__data.pLabel`**
- **`extend.bu13` = `labels[].v` 依次拼起来**（本会话 `"F4"`，之前会话 `"AH,F4"`）

已把整包落盘 `captures/helper_data.json`，并在 `env.mjs` 里同时灌入
`window.__JDWEBSIGNHELPER_$DATA__` 与 `localStorage`（注意**必须在 rac 之后**注入，早灌会被 rac 覆盖）。
**但实测 `bu14` 仍为固定值 `VREmjmAEAE`、`bu13` 仍 `undefined`** —— 说明 SDK 读的是另一条派生链，
不是直接读这两处缓存（且 `bu14` 跨会话恒定，更像由 jsdom 环境确定性算出，而非读缓存）。

### 13.4 当前差距：6 项差异里只有 2 项是真实缺口

| 字段 | 判定 |
|---|---|
| `random` / `extend.random` / `t` | 每次随机，不该相等 |
| `bu14` | 浏览器侧每次会话也不同（`qVjtEEqELV` / `tLjtmtjELV`，尾部 `ELV` 相同，疑为时间编码），**不应要求相等** |
| **`webglFp`** | 浏览器 `095f77d9…` vs 离线 `c78e868b…` —— GPU 渲染参数未完全复刻 |
| **`extend.bu13`** | 浏览器 `"F4"` vs 离线 `undefined` —— 行为埋点标签缓存未打通 |

**结论：22/28，真实缺口仅 `webglFp` 与 `bu13` 两项**，二者都依赖 rac 内部（真实 WebGL 渲染 + 行为标签累积）。

### 13.5 下一步的两个明确方向

1. `webglFp`：rac 会调用一整套 WebGL API（不止 vendor/renderer）。用 `hook_function` 在浏览器侧录下 rac 的全部
   `getParameter(key)` 调用序列与返回值，在 jsdom 桩里一一回放 → 摘要即可一致。
2. `bu13`：在浏览器侧 hook `main.sign#__data` 的写入方，看 `labels` 是如何被追加的；
   或者在 `v014_inject` 基础上再注入一个探针，dump `extend` 构建前 `pLabel`/`labels` 的取值语句。

---

## 十四、用 MCP hook 录到的真实 WebGL 调用序列（已回放，仍未对齐）

用 `hook_function(mode='trace', persistent=true)` 挂在 `WebGLRenderingContext.prototype.getParameter` 上、
**在 reload 之前**装好（rac 的指纹采集发生在页面加载时，装晚了就采不到——第一次装完再调 sign 得到的是空数组），
reload 后成功录到 **58 条调用（29 个参数 × 2 轮）**，逐项真值：

| key | 返回值 | key | 返回值 |
|---|---|---|---|
| 33902 | `[1,1]` | 3379 | `16384` |
| 33901 | `[1,1024]` | 36348 | `30` |
| 3413/3412/3411/3410 | `8` | 34921 | `16` |
| 3414 | `24` | 35660 | `16` |
| 34047 | `16` | 36347 | `4095` |
| 35661 | `32` | 3386 | `[32767,32767]` |
| 34076 | `16384` | 3415 | `0` |
| 36349 | `1024` | 7936 | `"Mozilla"` |
| 34024 | `16384` | 7937 | `"ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar"` |
| 34930 | `16` | 7938 | `"WebGL 1.0"` |
| — | — | 35724 | `"WebGL GLSL ES 1.0"` |
| — | — | 37445 | `"Google Inc. (NVIDIA)"` |
| — | — | 37446 | `"ANGLE (NVIDIA, …), or similar"` |

已把该表作为 `GL_MEASURED` 写进 `src/env.mjs` 的 WebGL 桩，**但 `webglFp` 完全没有变化**（仍是常数 `c78e868b…`）。

→ **结论**：`webglFp` 不是参数表的哈希，而是 rac 用 **`readPixels` 回读像素**（经典的"渲染渐变再读像素"指纹）。
`readPixels` 的输出与 GPU/驱动强相关，jsdom 桩只能回零，因此这一项**在无真实 GPU 渲染的情况下无法逐字节复刻**。

### 14.1 最终判定

| 项 | 状态 | 能否离线复刻 |
|---|---|---|
| `seg5` 签名 | ✅ 已被服务端接受（200/18 条） | 能 |
| `seg4` token | ✅ 逐字符一致 | 能 |
| `extend` 15 个字段 | 14 个一致，仅 `bu13` 缺 | `bu13` 依赖行为标签累积 |
| `canvas` | ✅ 已一致 | 能 |
| `webglFp` | ❌ 常数 | **需真实 GPU `readPixels`** |
| `bu14` | 每次会话不同（尾部 `ELV` 固定） | 服务端不应要求相等 |

**工程结论**：离线路线已推进到「除 `webglFp`/`bu13` 外全部对齐」。
这两项分别依赖**真实 GPU 像素回读**与**行为埋点累积**，属于「必须真浏览器参与」的范畴。
因此最终可交付形态仍是**半离线**：浏览器只负责出这两个指标，其余（签名、分页、解析、限速、断点）全在 Node。

---

## 十五、公开资料交叉验证（CSDN《京东h5st纯算分析》）

参考：<https://blog.csdn.net/Dark_orange/article/details/157645004>

### 15.1 `extend` 字段语义 —— 与本文实测**逐条吻合**（独立验证成立）

| 字段 | 文章说明 | 本文实测 |
|---|---|---|
| `wd` | `navigator.webdriver` | ✅ |
| `wk` | UA 含 headlessChrome / Selenium / PhantomJS | ✅（已清零） |
| `bu5` | 调用栈含 playwright / node 关键字 | ✅（已清零） |
| `l` / `ls` | `navigator.languages` / `plugins.length` | ✅ |
| `bu3` / `bu6` | `head` / `body` 的 `childElementCount` | ✅ |
| `bu8` | `HTMLAllCollection`（DOM 完整性） | ✅（已清零） |
| `bu4` | **`window.window === window`** | ✅（已清零） |
| `bu7` | 正则判 `function toString(){[native code]}` 是否被篡改 | ✅（已清零） |
| `bu1` / `bu10` / `bu11` / `bu12` | 版本号 / 14 / 2 / 时区 | ✅ |
| `fp` | **不是 fingerprint，是上一步的 `vk`** | ✅ 与本文一致 |

→ 说明本文对 4 个位标记的处理方向**完全正确**，不是走偏。

### 15.2 自定义编码算法：文章版本可自洽，但 5.3 已改

文章给出四步：字节补 3 → **每 3 字节从后往前倒序、组内 [i-2,i-1,i]** → 自定义 base64 →
**每 4 字符从后往前切片 + 组内反转 + 整体反转**；字符集
`hgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA-_9876543210zyxwvutsrqponmlkji`。

**验证结果（`src/confirm_enc*.mjs`）**：

| 试验 | 结果 |
|---|---|
| 用文章算法 + 文章字符集重算 | 复现出**文章自己样例的前缀 `eVxhk4BZ…`** → 算法对 5.2.7 自洽 ✅ |
| 用文章算法 + 本文从 SDK 解出的字符集，重算 5.3 的 seg8 | 长度对上（800），**内容全不符**（8 种组合全试） ❌ |

另外发现文章代码有一处缺陷：长度正好是 3 的倍数时它不补字节（`bytes.length` 未增长），
而实际 SDK 会补满 3 字节 —— 这就是长度 796 vs 800 的差异来源。修正后长度一致，但内容仍不符。

**结论**：5.3 的编码在 5.2.7 基础上又做了改动（字符集顺序或重排轮次不同）。
但**这不影响我们的工程** —— 我们直接用 SDK 自身编码，产物天然正确；此项无需自行实现。

### 15.3 需注意的风险提示

文章原话：「京东的风控还是很严的，调试过程中，有概率会喜提**七天封号套餐**」。
本机 IP 已触发过两次 `risk_handler` → 强制登录，继续高频请求同一 IP 有真实封禁风险。












---

## 十六、⭐ 突破：纯协议拿到数据（S3 达成）

### 16.1 真正的 403 根因是 **UA 与签名的 `sua` 不一致**

决定性对照实验（同一份浏览器合法 h5st，同一时刻）：

| 发送方式 | 结果 |
|---|---|
| 页面内 `fetch` | **200 / 112380 字节** |
| Node `undici`（102ms 龄） | 403 / 0 |
| Python `curl_cffi`（impersonate=firefox，179ms） | 403 / 0 |
| 再试 firefox147 / firefox144 / firefox135 / chrome146 / chrome142 / safari260 | **全部 403** |
| **强制 `User-Agent` = `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:152.0) …`** | **200 / 108010 字节 / code=0 / 18 条** |

原因：`curl_cffi` 的 impersonate 档案自带 UA（如 `rv:147`），而 h5st 的 `seg8.sua` 里嵌的是
`Windows NT 10.0; Win64; x64; rv:152.0`。**UA 与签名不一致 → 网关直接 403**。
一旦把 UA 强制改成与 `sua` 完全一致，立刻 200。

> 之前「内容有问题（webglFp/bu13）」的结论**是错的**：那些差异服务端并不校验，真正卡住的是传输层的 UA 一致性。

### 16.2 纯协议链路（最终形态）

```
Node 离线签名（jsdom 补环境跑原 SDK，零浏览器）
        │  GET http://127.0.0.1:8903/sign?page=N  →  {t, body, h5st}
        ▼
Python curl_cffi（TLS/HTTP2 指纹 = firefox147）
        + UA 强制与 seg8.sua 一致
        ▼
https://api.m.jd.com/?functionId=pc_home_feed  →  200 / code=0
```

实现文件：

| 文件 | 作用 |
|---|---|
| `src/signsrv_final.mjs` | 本地签名服务（Node，出 h5st），**UA 取自 creds 与 sua 一致** |
| `src/collect_final.py` | 纯协议采集器（curl_cffi + 强制 UA + 分页 + JSONL） |
| `src/gen_offline.mjs` + `src/send_offline.py` | 单次验证用（写文件再发） |

### 16.3 实测结果

```
page=1  http=200  code=0  items=28  bytes=148782
page=2  http=200  code=0  items=28  bytes=147933
page=3  http=200  code=0  items=30  bytes=154581
page=4  http=200  code=0  items=24  bytes=123062
page=5  http=200  code=0  items=24  bytes=124472
page=6  http=200  code=0  items=25  bytes=130021
page=7  http=200  code=0  items=23  bytes=116908
page=8  http=200  code=0  items=21  bytes=112185
page=9  http=200  code=0  items=21  bytes=112865
page=10 http=403（连发触发限速）
```

**9 页全部成功，累计 217 条商品，SKU 全去重。** 数据结构：

```json
{"page":1,"sku":10208870391041,"jdPrice":"5098.00","originPrice":"5999.00",
 "marketPrice":"7299.00","subsidy":"","img":"https://img14.360buyimg.com/n1/…",
 "url":"http://item.jd.com/10208870391041.html","source":"1"}
```

### 16.4 S4 可持续性

- 单批次 9 页稳定；第 10 页 403 → 说明有**速率门限**（当前 delay 1.2s 偏快）
- 建议：`--delay` 提到 2.5~4s；或每 N 页换指纹会话（换 `os_type` 重开浏览器取新 fp/token/algo）
- 结论：**S1/S2/S3 全部达成，S4 需要限速策略**

---

## 十七、纠错：`feedList` 里 **`t` 字段就是商品标题**

> 本文早先曾判定「`pc_home_feed` 不返回商品名」——**该结论是错的**，特此更正。

错因：我用「键名是否包含 `name`/`title`/`wname`」去筛 `feedList` 的字段，
而标题字段名只有一个字母 **`t`**，被过滤器漏掉了。

实测（`data/feed_title.jsonl`，3 页 74 条）：

```
商品 74 条，其中有标题 74 条     ← 覆盖率 100%
```

样例：

```
p1  sku=100280059544    price=302.50  title=IVORPO【精工】智能淋浴花洒套装恒温数显自洁淋浴花洒喷头套装全套一体
p1  sku=10235134730565  price=5.99    title=白茶茉莉香氛洗衣液深层洁净除菌除螨持久留香无荧光护色护衣家用 2斤*1瓶【香氛体验装】
p2  sku=10239827877022  price=9349.00 title=华为 Mate X6折叠屏智能旗舰商务麒麟芯片手机大折叠屏折叠手机 曜石黑 12GB+256GB
p2  sku=10220292206451  price=9.90    title=蓝月亮家用洗衣液深层洁净去污衣物除螨清洗温和去渍官方正品 500g瓶【薰衣草香】
p3  sku=100269273489    price=32.90   title=蒙牛特仑苏纯牛奶全脂灭菌乳利乐钻200mL*10盒 早餐奶
```

### 17.1 因此不需要访问详情页

原先为补标题而做的 `item.m.jd.com/product/<sku>.html` 抓取（`src/enrich_titles.py`）
**已无必要**，可省掉每 SKU ≈250KB 的流量。该脚本保留作备用（例如将来需要详情页其他字段）。

### 17.2 采集器已更新

`src/collect_final.py` 的每条记录现在包含：

```json
{"page":1,"sku":100280059544,
 "title":"IVORPO【精工】智能淋浴花洒套装恒温数显自洁淋浴花洒喷头套装全套一体",
 "spu":"","endTime":"",
 "jdPrice":"302.50","originPrice":"...","marketPrice":"...","subsidy":"",
 "img":"https://img14.360buyimg.com/n1/...","url":"http://item.jd.com/...html","source":"1"}
```

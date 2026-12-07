# jd_h5st — 京东首页商品数据采集（h5st 5.3 离线签名）

`api.m.jd.com` 的 `pc_home_feed` 接口受 **h5st 5.3** 签名保护。本项目在 Node 中补环境运行京东官方签名 SDK，
**无需浏览器**即可产出完整 10 段 h5st，并带分页采集与失败留证。

> 完整分析见 [REPORT.md](./REPORT.md)

## 目录

```
jd_h5st/
├─ artifacts/                 SDK 原始文件（从 storage.360buyimg.com 下载）
│  ├─ js_security_v3_0.1.4.js        234 KB  页面实际使用的 ParamsSign
│  ├─ js_security_v3_main_0.1.8.js   237 KB  本方案采用（ParamsSignMain）
│  ├─ js_security_v3_0.1.8.js         65 KB
│  └─ js-security-v3-rac.js          155 KB  风控算法容器
├─ captures/
│  ├─ cookie_jd.txt           浏览器 Cookie 头
│  └─ creds.json              fp / token（S2 关键，需从干净会话导出）
├─ data/
│  └─ feed.jsonl              采集结果（每行一页）
└─ src/
   ├─ env.mjs         jsdom 补环境（UA / Canvas / WebGL / 反检测清理）
   ├─ signer.mjs      离线签名器：genH5st(params)
   ├─ collect.mjs     采集器：分页 + JSONL + 失败留证
   ├─ selftest.mjs    S1 结构自检
   ├─ verify_offline.mjs  离线 vs 浏览器 golden 逐段比对
   ├─ hook2.mjs       加密链路 Hook（抓 seg5 明文）
   ├─ freeze_probe.mjs    时间冻结复现实验
   └─ transport_control.mjs 传输层对照实验
```

## 安装

```bash
npm install jsdom
```

唯一依赖是 `jsdom`。

## 用法

### 1. 离线结构自检（无需网络）

```bash
node src/selftest.mjs 8
```

期望输出 `pass=8 fail=0`。

### 2. 单独生成一个 h5st

```bash
node src/signer.mjs
```

### 3. 采集

```bash
node src/collect.mjs --pages 1-10 --out data/feed.jsonl
```

参数：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--pages` | `1-1` | `1-10` 或 `1,3,5` |
| `--out` | `data/feed.jsonl` | 输出（每行一页） |
| `--cookie` | `captures/cookie_jd.txt` | Cookie 头文件 |
| `--creds` | `captures/creds.json` | fp/token |
| `--delay` | `1200` | 翻页间隔 ms |
| `--pagesize` | `25` | 每页条数 |

连续 3 页失败会**自动停批**（避免把风控打穿）。

## 凭据（S2/S3 的必要条件）

h5st 里有两点必须与**当前服务端认可的会话**一致：

- `seg2` = `_fingerprint`
- `seg4` = `_token`（同时是 seg5 的 HMAC key）

因此需要在**未被风控**的浏览器会话里导出一次：

```js
// 页面主世界（Camoufox MCP: evaluate_js world="main"）
JSON.stringify({ fp: PSign._fingerprint, token: PSign._token, appId: PSign._appId })
```

写入 `captures/creds.json`：

```json
{ "fp": "<fp>", "token": "<token>", "appId": "b5216" }
```

并导出 Cookie 头到 `captures/cookie_jd.txt`。`collect.mjs` 会自动读取。

## 重要约束

1. **签名必须即取即用**。批量预生成但不发送，会被判为异常并触发 `cfe.m.jd.com/privatedomain/risk_handler`
   （本项目已实测复现，见 REPORT §6.1）。
2. 一个 h5st 值只用一次，且建议在 30 秒内发出。
3. 遇到 403 / 0 字节 / 跳 `risk_handler` / 跳 `passport` → **立即停批**，不要重试加速。
4. `tk03` 型 token 会在实例内复用；换实例会重新生成，属于正常行为。

## 各层状态

| 层 | 状态 |
|---|---|
| S1 本地可生成 | ✅ 8/8 结构合法 |
| S2 服务端不拒绝 | ⚠️ 需干净会话的 fp/token |
| S3 命中目标数据 | ⚠️ 同上 |
| S4 可持续（多页/跨天） | 未验证 |

## 换接口 / 换版本

- **换 functionId**：改 `src/signer.mjs` 的 `feedParams()`（`functionId` 与 `body`）。
- **换版本**：把新 SDK 放进 `artifacts/`，改 `createSigner({ sdk })`。若 `_stk` 字段序变化，先读一次 `signSync()` 的返回值确认。
- **算法被改写**：本项目**不重写算术**，直接跑原 SDK，因此 SDK 内部改动无需跟进；只需确认补环境仍然成立。

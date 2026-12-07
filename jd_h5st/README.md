# jd_h5st — 京东首页商品列表 h5st 5.3 纯协议采集

`api.m.jd.com` 的 `functionId=pc_home_feed` 受 **h5st 5.3** 签名保护。本项目在 Node 里用 jsdom 补环境、
直接运行站点自己的签名 SDK，**不重写任何算法、不需要浏览器常驻**，产出完整 10 段 h5st；
传输层用 `curl_cffi` 仿真 TLS 指纹。到货形态：**纯协议分页采集商品列表**。

> 完整取证与逐段证据见 [REPORT.md](./REPORT.md)（§一 ~ §十七）

## 结论摘要

| 层 | 状态 |
|---|---|
| S1 本地可生成 | ✅ 10 段结构合法 |
| S2 服务端不拒绝 | ✅ |
| S3 命中目标数据 | ✅ **纯协议 9 页 / 217 条商品**（SKU 全去重） |
| S4 可持续 | ⚠️ 有速率门限：连续约 9 页后 403，建议 `--delay ≥ 2.5s` 或轮换指纹会话 |

### 五条关键结论

1. **403 的最后一公里不是算法，而是「请求头 UA 必须与签名内嵌 UA 一致」**
   h5st 的环境段（seg8）里嵌着 `sua`。同一份**完全合法**的签名值：
   页面内 `fetch` → 200；Node/进程外 → 403；`curl_cffi` 六种 TLS 档位 → 全 403；
   **把 `User-Agent` 改成与 `sua` 逐字符一致 → 200**。
   TLS 指纹仿真（`impersonate`）是必要条件但不充分。
2. **token 族别由服务端下发的算法块决定**：`localStorage.WQ_dy2_tk_algo`（约 401 字符，按指纹键控）。
   有它 → `tk03…`（服务端认可）；没有 → `tk06…`（本地兜底，被拒）。
   **外部注入 `_token` 无效**，只能灌算法块让 SDK 自己派生。
3. **`PSign.signSync()` 的返回值自带 `_stk`** —— SDK 自报签名字段序
   `appid,body,client,clientVersion,functionId,t`，省掉大半插桩。
4. **`seg8` = 自定义 base64(`JSON.stringify(env, null, 2)`)**，是缩进 JSON 不是紧凑 JSON。
   18 个字段来源用「数量扰动」实测确定，例如 `extend.bu3 = head.childElementCount`、
   `extend.bu6 = body.childElementCount`（必须用真实 DOM 元素凑数，伪造 getter 不生效）。
5. **服务端不校验 `canvas` / `webglFp` / `bu13` 的具体值**（我们与浏览器不同照样 200）。
   为它们装原生 GPU 渲染或 hook `readPixels` 是无效投入。

## 目录

```
jd_h5st/
├─ src/
│  ├─ env.mjs              jsdom 补环境（UA/platform/screen/canvas/WebGL/反检测清理）
│  ├─ signer.mjs           离线签名器 createSigner() / feedParams()
│  ├─ signsrv_final.mjs    ★ 本地签名服务：GET /sign?page=N → {t, body, h5st}
│  ├─ collect_final.py     ★ 纯协议采集器（curl_cffi + 强制 UA + 分页 + JSONL + 停批）
│  ├─ gen_offline.mjs      单次验证用：签一份写到 captures/req.json
│  ├─ send_offline.py      单次验证用：读 req.json 用 curl_cffi 发出
│  ├─ page_collect.js      页内采集（浏览器内签名 + fetch，作为对照方案）
│  ├─ verify_offline.mjs   离线 vs 浏览器 golden 逐段比对
│  └─ …                    探针与实验脚本（见 REPORT 对应章节）
├─ data/
│  ├─ feed_pure.jsonl      纯协议采集结果（9 页 / 217 条，含标题）
│  ├─ feed_title.jsonl     带标题的 3 页样本
│  └─ titles.jsonl         SKU → 标题（详情页补采，备用）
├─ REPORT.md               完整取证链（含 MCP hook 记录、字段映射、纠错章节）
└─ scrub_for_public.py     发布前脱敏脚本（真实 token/指纹 → 占位符）
```

**不在仓库里**（见 `.gitignore`）：`captures/`（真实 Cookie / eid / 已签名请求）、
`artifacts/`（站点 SDK 副本）、`out/`、`node_modules/`。

## 安装

```bash
npm install jsdom        # 签名侧唯一依赖
pip install curl_cffi    # 传输侧
```

## 用法（纯协议）

```bash
# 1) 起本地签名服务（读 captures/creds.json 与 captures/cookie_jd.txt）
node src/signsrv_final.mjs

# 2) 另一个终端分页采集
python src/collect_final.py --pages 1-8 --delay 2.5 --out data/feed.jsonl
```

`collect_final.py` 参数：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--pages` | `1-5` | `1-10` 或 `1,3,5` |
| `--out` | `data/feed_pure.jsonl` | 每行一页（JSONL） |
| `--delay` | `1.2` | 翻页间隔秒；建议 ≥ 2.5 |
| `--pagesize` | `25` | 每页条数 |

每条记录：`page / sku / title / spu / endTime / jdPrice / originPrice / marketPrice / subsidy / img / url / source`。

> **商品标题就是 `feedList[i].t`**。此前用「键名含 name/title」过滤会整体漏掉这个单字母字段，
> 误判成「接口不返回标题」——详见 REPORT §十七。

## 凭据从哪来

h5st 里有两项必须与**当前服务端认可的会话**一致，需在未被风控的浏览器会话里导出一次：

```js
// 页面主世界（camoufox-reverse MCP: evaluate_js world="main"）
JSON.stringify({ fp: PSign._fingerprint, token: PSign._token, appId: PSign._appId })
// 以及 localStorage 的 WQ_dy2_tk_algo（决定 token 族别）
```

写成 `captures/creds.json`：

```json
{ "fp": "<fp>", "token": "<token>", "appId": "b5216", "ua": "<与 seg8.sua 一致的完整 UA>" }
```

并把 Cookie 头导出到 `captures/cookie_jd.txt`。`collect_final.py` 会自动读取
`uuid = __jda`、`x-api-eid-token = 3AB9D23F7A4B3CSS`。

## 重要约束（实测）

1. **签名即取即用**。批量预生成却不发送，会被判为异常并触发风控跳转
   （本项目复现过，REPORT §6.1）。一值一次，30 秒内发出。
2. **UA 必须与签名时的 UA 一致**，否则 403/0 字节。
3. 遇到 403 / 0 字节 / 跳风控或登录 → **立即停批**，不要重试加速。
4. 连续约 9 页会出现速率门限，降低频率或换指纹会话（换 `os_type` 重开浏览器取新 fp/token/算法块）。

## 换接口 / 换版本

- **换 functionId**：改 `src/signer.mjs` 的 `feedParams()`（`functionId` 与 `body`）。
- **换 SDK 版本**：把新文件放进 `artifacts/`，改 `createSigner({ sdk })`；
  若 `_stk` 字段序变化，先读一次 `signSync()` 的返回值确认。
- **算法被改写**：本项目**不重写算术**，直接跑原 SDK，因此 SDK 内部改动无需跟进——
  只需确认补环境仍然成立、UA 仍然一致。

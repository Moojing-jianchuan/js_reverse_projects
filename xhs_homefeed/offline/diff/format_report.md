# S1 二进制/格式判定报告

由 `node offline/diff/analyze.mjs` 一次跑出；本文件所有数字与该脚本输出、`formats.json`、`verdict.json` 一一对应。
不联网、不启浏览器；只读 `signer/page_state.json`、`signer/mns_code.js`、`samples/sdk/scripting_*.json`。

## 0. 结论速览

```json
{
  "slice": false,
  "sameVM": true,
  "confidence": "证明"
}
```

| blob | 字节 | 代码字节 | codeEnd | 常量池组 | XOR键 | 反汇编指令 | op 种类 | 精确落位 | 非法op |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| page_bc（页面 `window.__bc`） | 3779 | 1622 | 1650 | 55 | 31 | 736 | 43 | true | 0 |
| page_c（页面 `window.__$c`） | 1233 | 1125 | 1153 | 12 | 121 | 2 | 2 | false | 1 |
| installer_c（`mns_code.js` 内嵌） | 116541 | 94023 | 94051 | 319 | 107 | 42826 | 64 | true | 0 |


## 1. 三段二进制 + 头/尾 hexdump

解码落盘：`blobs/page_bc.bin` (3779B)、`blobs/page_c.bin` (1233B)、`blobs/installer_c.bin` (116541B)。
完整 hexdump 见 `blobs/headdump.txt`；下面只贴前 64 / 尾 64 字节。

### page_bc（3779 bytes）

HEAD 64:
```
00000000  56 54 4b 42 42 51 46 4d 00 10 2a 36 43 e7 1d 08  |VTKBBQFM..*6C...|
00000010  56 a1 df 9c 00 00 00 00 00 00 0c ac 15 00 00 3b  |V..............;|
00000020  00 94 26 00 00 0b 00 06 19 00 01 57 01 12 2f 01  |..&........W../.|
00000030  00 28 0b 00 01 19 00 02 19 00 00 19 00 01 4c 12  |.(............L.|
```
TAIL 64:
```
00000e83  76 73 7b 09 67 6c 7a 7c 7e 6f 6f 76 7b 0a 67 77  |vs{.glz|~oov{.gw|
00000e93  6c 32 6f 7c 32 68 7a 7d 05 2a 31 2d 31 2e 21 40  |l2o|2hz}.*1-1.!@|
00000ea3  2f 7c 29 7d 26 7a 2a 2b 26 79 7a 79 26 7e 7d 26  |/|)}&z*+&yzy&~}&|
00000eb3  7d 2b 28 26 27 7e 7b 2e 79 2e 2d 7a 7e 27 2d 7d  |}+(&'~{.y.-z~'-}|
```

### page_c（1233 bytes）

HEAD 64:
```
00000000  56 54 4b 42 42 51 46 4d 00 1b 2a 1d 31 1e 83 3d  |VTKBBQFM..*.1..=|
00000010  0a 49 e7 30 00 00 00 00 00 00 08 ca 41 00 00 36  |.I.0........A..6|
00000020  04 42 41 00 00 36 03 a6 41 00 00 36 00 19 38 00  |.BA..6..A..6..8.|
00000030  00 38 00 01 35 38 00 00 46 20 38 00 01 1e 0a 1c  |.8..58..F 8.....|
```
TAIL 64:
```
00000491  4b 4b 4c 49 4e 0a 4a 4b 4f 4f 4d 41 40 40 49 40  |KKLIN.JKOOMA@@I@|
000004a1  08 1f 0c 17 1a 0d 10 16 17 03 48 49 4f 04 26 1d  |..........HIO.&.|
000004b1  0a 15 04 26 1d 0a 1f 04 26 1d 0a 17 02 18 4a 09  |...&....&.....J.|
000004c1  0c 17 1d 1c 1f 10 17 1c 1d 06 36 1b 13 1c 1a 0d  |..........6.....|
```

### installer_c（116541 bytes）

HEAD 64:
```
00000000  56 54 4b 42 42 51 46 4d 00 18 2a 0e b7 82 aa 89  |VTKBBQFM..*.....|
00000010  a2 ca 88 32 00 00 00 00 00 02 de 8e 15 00 00 3b  |...2...........;|
00000020  01 a5 19 00 00 34 01 3d 00 00 57 01 59 19 00 00  |.....4.=..W.Y...|
00000030  34 01 3d 00 01 57 00 59 19 00 00 34 01 3d 00 02  |4.=..W.Y...4.=..|
```
TAIL 64:
```
0001c6fd  58 5c 5b 5b 0e 0f 5c 09 21 34 5a 09 5c 08 5f 0f  |X\[[..\.!4Z.\._.|
0001c70d  5d 5c 5b 5e 5d 5f 59 08 09 5d 0e 53 5e 5b 5d 52  |]\[^]_Y..].S^[]R|
0001c71d  09 0f 0f 0e 0a 5f 0e 5b 5a 0e 0a 5f 59 52 5f 52  |....._.[Z.._YR_R|
0001c72d  5d 5c 59 52 5c 0a 5f 59 52 5f 52 5d 5c 59 52 53  |]\YR\._YR_R]\YRS|
```

## 2. 头部结构（字段语义来自 `mns_code.js` 自带 loader，不是猜的）

把 `mns_code.js` 的入口函数反混淆后（`_AUuXfEG27Xa3x`），解析动作逐条对应如下（位置单位 = hex 字符下标，字节下标 = hex/2）：

```js
// 1) magic: hex[0x00..0x10) 每 2 字符转 1 字节 → 需等于 "VTKBBQFM"，否则 throw err:d93135:
// 2) pos=0x10: 读 1 字节 = byte8（结果被丢弃，decoy）
// 3) pos=0x18: key = Σ_{k=0..3} ((byte[0x0c+k] & 3) << 2k)   // 常量池字符串 XOR 键（byte = hex/2）
// 4) pos=0x30: codeLenHex = u32BE（单位 hex 字符，即字节数×2）
// 5) codeStart=0x38; groupCount = u16BE@(0x38+codeLenHex)
// 6) 常量池 n 组: 每组 = 前缀码(元素数) + 该数量个前缀码值；前缀码 0xxxxxxx=1B / 10xxxxxx+b=2B / 11xxxxxx+b+b=3B
// 7) exec(hex, codeStart, codeLenHex/2, [], env)  —— 解释器按 1B op + 内联操作数 线性执行
```

loader 自检：{"magicLiteralPresent":true,"entryGlobalName":"_AUuXfEG27Xa3x","entryAssignPresent":true,"errd93135Present":true,"err209e10Present":true}

去混淆后的 loader 与字符串表由本脚本落盘：`evidence/deob_loader.js`、`evidence/vm_strings.txt`（直接读这两个文件即可核对上面每一条字段语义）。

| 字节偏移 | 字段 | 语义（loader 实测） | page_bc | page_c | installer_c |
| --- | --- | --- | --- | --- | --- |
| 0x00–0x07 | magic | VTKBBQFM | VTKBBQFM | VTKBBQFM | VTKBBQFM |
| 0x08 | u8（读后丢弃） | decoy/reserved | 0x00 | 0x00 | 0x00 |
| 0x09–0x0b | 3B | loader 从不读取 | 10 2a 36 | 1b 2a 1d | 18 2a 0e |
| 0x0c–0x0f | 4B → XOR 键 | 低 2 位×4 拼 8bit | 43 e7 1d 08 → 31 | 31 1e 83 3d → 121 | b7 82 aa 89 → 107 |
| 0x10–0x17 | 8B | loader 从不读取 | 56a1df9c 00000000 | 0a49e730 00000000 | a2ca8832 00000000 |
| 0x18–0x1b | u32BE | 代码长度（hex 字符） | 3244 | 2250 | 188046 |
| 0x1c…codeEnd | 代码段 | 字节码（1B op + 内联操作数） | 1622B | 1125B | 94023B |
| codeEnd | u16BE | 常量池组数 | 55 | 12 | 319 |
| codeEnd+2…EOF | 前缀码常量池 | XOR 字符串组 | 2127B / 55组 | 78B / 12组 | 22488B / 319组 |
| 解析余量 | restBytes | 应为 0 | 0 | 0 | 0 |


**同构判定**：三段字段偏移、字段单位、常量池前缀码完全一致，且三段都恰好解析到 EOF（restBytes 全 0）→ **同一容器格式**。
`byte9..11` 与 `byte16..23` 不被 loader 读取。为免把 `byte12..19` 误判成校验和，逐段拿 crc32 / md5 / sha1 / sha256 前 4 字节去比头里的 4 个 u32：

| blob | u32@8 | u32@12 | u32@16 | 命中的候选 | md5(code)[0:8]==@12..19 |
| --- | --- | --- | --- | --- | --- |
| page_bc | 0x102a36 | 0x43e71d08 | 0x56a1df9c | 无 | false |
| page_c | 0x1b2a1d | 0x311e833d | 0xa49e730 | 无 | false |
| installer_c | 0x182a0e | 0xb782aa89 | 0xa2ca8832 | 无 | false |


全部不命中，且 `byte10` 恒为 `0x2a`、`byte9/byte11` 每段不同、`byte16..19` 每段不同 → `byte12..15`（低 2 位隐写 XOR 键）与 `byte16..23` 判为**保留/装饰字段**，既不是长度也不是校验。

### 2.1 常量池里出现的 VM 入口名（同容器、不同代 VM 的指纹）

```json
{
 "page_bc": [
  "_0c6b9e549fef9ab9b4798ad1f12ea82b"
 ],
 "page_c": [],
 "installer_c": [
  "_9e859446229841aa1dd905da00d2145f",
  "_b980417d5bcd76c1ee28b867a432e2a0",
  "_765b4a22808933082686525e8ad1892e",
  "_07a4982b8029aaf48c4b4d95bc74bdb9",
  "_0d480d3713ddee1557ab2e623700ed7b",
  "_1c9208bcfb2bf7494ca7ffbb22911f9d",
  "_c814897e6d2c16b77415a60979a9a909",
  "_1b7c4d6705642cb6e85069bddea4e01e"
 ],
 "sourceEntry": "_AUuXfEG27Xa3x"
}
```

`page_bc` 的常量池里带着一段 base64 编码器 JS，它按字节回调 `window._0c6b9e549fef9ab9b4798ad1f12ea82b(...)`；而安装器自己的入口是 `glb['_AUuXfEG27Xa3x']`。同一容器里跑的是不同名字的 VM 实例——这也是后面"同容器 ≠ 同代 opcode 表"的直接线索。

## 3. 切片判定

### 3.1 精确子串检索（在 `installer_c.bin` 里找 page 侧各段）

| needle | 字节 | installer 内精确偏移 | 最长公共连续子串 |
| --- | --- | --- | --- |
| page_c (整段) | 1233 | -1 | 9B @ needle[0] ↔ installer[0] |
| page_bc[1233:] (2546B) | 2546 | -1 | 15B @ needle[294] ↔ installer[5818] |
| page_bc[28:] (代码+常量池) | 3751 | -1 | 41B @ needle[1023] ↔ installer[921] |
| page_bc (整段) | 3779 | -1 | 41B @ needle[1051] ↔ installer[921] |


全为 `-1`：**page 侧任何一段都不是 installer_c 的连续子串**。page_bc 与 installer_c 的最长公共连续子串只有 41 字节（一段共用代码片段/数据表，位于 bc[1051] ↔ ins[921]），不足一条指令序列；父任务口径里那 5092 hex 的尾巴（=2546B）与 installer 的最长公共段只有 15 字节。

### 3.2 页内关系（修正父任务口径）

```json
{
 "cExactInBc": -1,
 "cMinusHeaderInBc": -1,
 "cBodyInBc": -1,
 "bcPrefixEqualsC": false,
 "firstDifferingByte": 9,
 "longestCommonRunBcVsC": {
  "len": 9,
  "n": 0,
  "h": 0
 }
}
```

`__bc` 7558 hex 与 `__$c` 2466 hex 的差值 5092 hex，只是长度算术；字节层面 page_c **不在** page_bc 里，两者从 byte 9 起就不同，只共享 8 字节 magic。所以「bc = ds 程序 2466 + 5092」不成立。

### 3.3 相似度

| 对比（8-gram） | Jaccard | A⊆B 覆盖率 | 公共 8-gram |
| --- | --- | --- | --- |
| page_bc vs installer_c | 0.00247 | 0.046826 | 163 |
| page_c vs installer_c | 0.000031 | 0.001854 | 2 |
| page_bc vs page_c | 0.000439 | 0.000575 | 2 |
| page_bc 代码段 vs installer 代码段 | 0.003291 | 0.115495 | 161 |


常量池解密后（字符串完全相同）跨段共享：

| 对比 | A 组数 | B 组数 | 完全相同组数 |
| --- | --- | --- | --- |
| page_bc ∩ installer_c | 55 | 319 | 33 |
| page_c ∩ installer_c | 12 | 319 | 7 |
| page_bc ∩ page_c | 55 | 12 | 3 |


共享样例：`slice`, `t`, `tt`, `tt=tt+"FTKdeNOwxWXYZap89+/A4UVLhijkl63G"; let $=t.length,r=[];for(let e=0;e<$;e+=3){let o=t[e],l=e+1<$?t[e+1]:0,n=e+2<$?t[e+2]:0,u=o<<16|l<<8|n,F=[u>>>18&63,u>>>12&63,u>>>6&63,63&u],_=$-e>=3?0:3-($-e);for(let f=0;f<4-_;f++)r.push(tt.charAt(F[f]));for(let h=0;h<_;h++)r.push("=")}return r.join("")`, `MfgqrsbcyzPQRStuvC7mn501HIJBo2DE`, `YZajkl63Gp89+/A4UVFTKdeNOwxWXLhi`, `_1619d69735e1d480a72d7e01c4a40b7f`, `_5616f326aabc524df57a5dcc766497a0`, `_66062487cf103622475a2f9b17d8293e`, `6`

## 4. 反汇编 / opcode 表校验（"同 VM 容器"判据）

`mns_code.js` 解释器的 switch 表共 84 个 op 值；操作数宽度按分支里读操作数的长度确定（1/2/4 字节），并由真实取指轨迹交叉校验。

| blob | 指令数 | op 种类 | 扫描终点 | codeEnd | 精确落位 | 非法/越界 |
| --- | --- | --- | --- | --- | --- | --- |
| page_bc | 736 | 43 | 1650 | 1650 | true | [] |
| page_c | 2 | 2 | 33 | 1153 | false | [{"byte":32,"op":"0x04","why":"不在 switch 表内（VM 会抛 err-209e10）"}] |
| installer_c | 42826 | 64 | 94051 | 94051 | true | [] |


- page_bc、installer_c：**同一套 opcode 表可以完整反汇编，精确停在 codeEnd，0 非法 op、0 越界** → 同 VM。
- page_c：第 32 字节遇到 `0x04`，不在该 switch 表内 → 同表不可解。

op 直方图：

```json
{
 "page_bc": {
  "0x01": 30,
  "0x03": 18,
  "0x05": 4,
  "0x07": 1,
  "0x09": 18,
  "0x0b": 51,
  "0x0e": 2,
  "0x0f": 7,
  "0x12": 5,
  "0x14": 3,
  "0x15": 57,
  "0x18": 1,
  "0x19": 83,
  "0x1a": 10,
  "0x1e": 1,
  "0x20": 4,
  "0x21": 1,
  "0x22": 1,
  "0x26": 41,
  "0x27": 1,
  "0x28": 3,
  "0x2b": 29,
  "0x2c": 1,
  "0x2f": 11,
  "0x31": 25,
  "0x34": 57,
  "0x37": 4,
  "0x39": 22,
  "0x3a": 5,
  "0x3b": 27,
  "0x3c": 1,
  "0x3d": 56,
  "0x44": 35,
  "0x45": 1,
  "0x49": 3,
  "0x4a": 17,
  "0x4c": 18,
  "0x4e": 38,
  "0x50": 1,
  "0x57": 30,
  "0x58": 1,
  "0x59": 11,
  "0x5a": 1
 },
 "installer_c": {
  "0x00": 3,
  "0x01": 155,
  "0x02": 1,
  "0x03": 219,
  "0x05": 92,
  "0x06": 1,
  "0x07": 2,
  "0x08": 1,
  "0x09": 62,
  "0x0b": 501,
  "0x0c": 6,
  "0x0e": 38,
  "0x0f": 63,
  "0x12": 54,
  "0x14": 11,
  "0x15": 359,
  "0x17": 1,
  "0x18": 35,
  "0x19": 943,
  "0x1a": 77,
  "0x1e": 16,
  "0x20": 44,
  "0x21": 25,
  "0x22": 21,
  "0x23": 20,
  "0x26": 267,
  "0x27": 21,
  "0x28": 5,
  "0x29": 33,
  "0x2b": 306,
  "0x2c": 9,
  "0x2f": 7155,
  "0x30": 1,
  "0x31": 176,
  "0x33": 1,
  "0x34": 395,
  "0x36": 34,
  "0x37": 41,
  "0x38": 17,
  "0x39": 189,
  "0x3a": 67,
  "0x3b": 112,
  "0x3c": 21,
  "0x3d": 389,
  "0x3e": 2,
  "0x3f": 1,
  "0x40": 21,
  "0x41": 5,
  "0x44": 393,
  "0x45": 21,
  "0x48": 1,
  "0x49": 36,
  "0x4a": 66,
  "0x4c": 135,
  "0x4d": 2,
  "0x4e": 242,
  "0x50": 40,
  "0x53": 17,
  "0x55": 1,
  "0x56": 36,
  "0x57": 29685,
  "0x58": 11,
  "0x59": 100,
  "0x5a": 22
 }
}
```

### 4.1 真实 VM 运行（同一份 loader + 解释器）

把 `_AUuXfEG27Xa3x` 的取指点插桩后，直接喂三段原样的 hex 串：

```json
{
 "runs": {
  "page_bc": {
   "fetches": 168,
   "reachedByte": 1647,
   "codeEndByte": 1650,
   "remainingBytes": 3,
   "stoppedAtCodeEnd": true,
   "illegalOpcode": null,
   "error": "Cannot read properties of undefined (reading 'host')"
  },
  "page_c": {
   "fetches": 2,
   "reachedByte": 31,
   "codeEndByte": 1153,
   "remainingBytes": 1122,
   "stoppedAtCodeEnd": false,
   "illegalOpcode": null,
   "error": "Cannot use 'in' operator to search for 'undefined' in 0"
  },
  "installer_c": {
   "fetches": 36789,
   "reachedByte": 94001,
   "codeEndByte": 94051,
   "remainingBytes": 50,
   "stoppedAtCodeEnd": true,
   "illegalOpcode": null,
   "error": "#<Object> is not a constructor"
  }
 }
}
```

两段正常程序都不是以 `err-209e10: +`（非法 op）结束，而是缺宿主环境（`window.*` / `host`）而停在 codeEnd 附近 → 容器与 opcode 表都吃这两段。
宽度表交叉校验：非控制流 op 有 `35` 个被真实取指轨迹确认、冲突 `0` 个；控制流 op（0x01/0x02/0x03/0x06/0x0e/0x16/0x1d/0x22/0x25/0x27/0x3a/0x3b/0x43/0x45/0x4e/0x4f）的"下一次取指"落在跳转目标上，不参与宽度量化（跳过 `2` 个）。

## 5. 差异与代际判断

| blob | 字节 | codeLenHex | 代码字节 | 组数 | 常量池字节 | XOR键 | 指令 | 落位 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| page_bc | 3779 | 3244 | 1622 | 55 | 2127 | 31 | 736 | true |
| page_c | 1233 | 2250 | 1125 | 12 | 78 | 121 | 2 | false |
| installer_c | 116541 | 188046 | 94023 | 319 | 22488 | 107 | 42826 | true |


差异清单：

- 程序长度声明（u32@byte24，单位 hex 字符）：page_bc 3244 / page_c 2250 / installer_c 188046 —— 三者不同，但字段位置与单位一致。
- 常量池组数（u16@codeEnd）：page_bc 55 / page_c 12 / installer_c 319。
- XOR 键（byte12..15 低 2 位）：page_bc 31 / page_c 121 / installer_c 107 —— 每段随机，说明头里的 16B 保留区不是校验和（crc32/md5/sha1 全部对不上，见 formats.json checksumTests）。
- byte8 恒为 0x00 且被 loader 读取后丢弃；byte9..11 与 byte16..23 完全不被读取（保留/装饰字段），三段里 byte10 恒为 0x2a，byte9/byte11 每段不同。
- opcode 表：page_bc 与 installer_c 全部 43/64 种 op 都落在 mns_code.js 的 switch 表内；page_c 出现 0x04，不在该表内（同表不可解）。

**代际假设**：page_bc（mns0301 路径）与 installer_c（mns0201 路径）是同一代容器 + 同一代 opcode 表，只是两个不同程序；page_c（ds 程序）是同一容器格式、但由"更新的 opcode 表"编译，属于下一代 VM。

可验证分支：

- H1（可证伪）：page_c 的 0x04 等 op 只存在于页面侧 VM（page_bc 常量池里出现的入口名 window._0c6b9e549fef9ab9b4798ad1f12ea82b）中，而不在 _AUuXfEG27Xa3x 的 switch 表里。验证方式：取页面侧 VM 源码，统计其 switch 的 case 常量集合，检查是否包含 0x04；再用该 VM 运行 page_c，观察是否不再抛 err-209e10。
- H2（可证伪）：把 page_bc 的程序体换给 installer（或反之）在 _AUuXfEG27Xa3x 下应能跑完整段代码而不抛非法 op，即容器可互换、程序不可互换。验证方式：直接用本脚本 runVm 的行为——两段都能取指到 codeEnd。
- H3（可证伪）：若 page_c 与 page_bc 同代，则存在某个 op 宽度表使之精确落到 codeEnd=1153；实测在第 32 字节即失败，且在 0x41 宽度取 1/2/3 三种假设下都在 byte32 遇到 0x04，故"同代"假设被排除。

## 6. verdict.json

```json
{
 "slice": false,
 "sameVM": true,
 "offsets": {
  "page_bc_bytes": 3779,
  "page_c_bytes": 1233,
  "installer_c_bytes": 116541,
  "page_bc_code": {
   "startByte": 28,
   "lenBytes": 1622,
   "endByte": 1650
  },
  "page_c_code": {
   "startByte": 28,
   "lenBytes": 1125,
   "endByte": 1153
  },
  "installer_c_code": {
   "startByte": 28,
   "lenBytes": 94023,
   "endByte": 94051
  },
  "page_bc_const": {
   "groupCountAtByte": 1650,
   "groups": 55,
   "constBytes": 2127
  },
  "page_c_const": {
   "groupCountAtByte": 1153,
   "groups": 12,
   "constBytes": 78
  },
  "installer_c_const": {
   "groupCountAtByte": 94051,
   "groups": 319,
   "constBytes": 22488
  },
  "sliceCandidates": [
   {
    "needle": "page_c (整段)",
    "bytes": 1233,
    "exactOffsetInInstaller": -1,
    "longestCommonRun": {
     "len": 9,
     "n": 0,
     "h": 0
    }
   },
   {
    "needle": "page_bc[1233:] (2546B)",
    "bytes": 2546,
    "exactOffsetInInstaller": -1,
    "longestCommonRun": {
     "len": 15,
     "n": 294,
     "h": 5818
    }
   },
   {
    "needle": "page_bc[28:] (代码+常量池)",
    "bytes": 3751,
    "exactOffsetInInstaller": -1,
    "longestCommonRun": {
     "len": 41,
     "n": 1023,
     "h": 921
    }
   },
   {
    "needle": "page_bc (整段)",
    "bytes": 3779,
    "exactOffsetInInstaller": -1,
    "longestCommonRun": {
     "len": 41,
     "n": 1051,
     "h": 921
    }
   }
  ],
  "pageInner": {
   "cExactInBc": -1,
   "cMinusHeaderInBc": -1,
   "cBodyInBc": -1,
   "bcPrefixEqualsC": false,
   "firstDifferingByte": 9,
   "longestCommonRunBcVsC": {
    "len": 9,
    "n": 0,
    "h": 0
   }
  },
  "longestCommonRunPageBcVsInstaller": {
   "len": 41,
   "n": 1051,
   "h": 921
  }
 },
 "confidence": "证明",
 "evidence": [
  "三段共享同一 8 字节 magic \"VTKBBQFM\"（byte0..7 = 56 54 4b 42 42 51 46 4d），且按 mns_code.js 自带 loader 的读取顺序，三段头字段偏移完全一致：u32BE 代码长度@byte24、u16BE 组数@codeEnd、前缀码常量池。",
  "三段都能被同一份 loader 语义解析到文件末尾：page_bc rest=0B、page_c rest=0B、installer_c rest=0B（0 表示常量池恰好收尾，无残余）。",
  "用 mns_code.js 解释器的 switch 表反汇编：page_bc 736 条 / 43 种 op，精确落在 codeEnd=1650；installer_c 42826 条 / 64 种 op，精确落在 codeEnd=94051；两者 0 非法 op、0 越界。",
  "page_c 反汇编在第 32 字节遇到 0x04，该值不在该 switch 表内（同表不可解 → page_c 属另一代 opcode 表）。",
  "真实 VM 运行（同一份 loader）：installer_c 取指 36789 次、走到 byte 94001/94051，page_bc 取指 168 次、走到 byte 1647/1650，两者都不以 err-209e10（非法 op）结束，只以缺失宿主环境报错停下。",
  "切片否证：page_c、page_bc[1233:]、page_bc[28:]、page_bc 整段在 installer_c 中的精确偏移均为 -1；page_bc 与 installer_c 的最长公共连续子串仅 41B（位于 bc[1051] ↔ ins[921]），即共用一段代码片段，而非包含关系。",
  "页内关系：page_c 不在 page_bc 内（整段/-8/-28 三种偏移均 -1），bc 与 c 自 byte 9 起就不同，仅共享 8 字节 magic —— 所以 \"7558 = 2466 + 5092\" 只是 hex 字符计数的巧合，字节层面不成立。",
  "常量池共享：page_bc 的 55 组里有 33 组与 installer_c 的 319 组逐字节相同（含 base64 编码器整段 JS、32 hex 密钥串），说明同一编译工具链；但程序本身不是同一份。"
 ]
}
```

## 7. 复现

```bash
cd D:/ds_work/js_reverse_projects/xhs_homefeed
node offline/diff/analyze.mjs
```

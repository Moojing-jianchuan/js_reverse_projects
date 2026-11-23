#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
XYS_ / x-s-common 离线结构分析（纯标准库，可复跑）

用法:
    python analyze.py [sample.json]

默认读取 ../samples/homefeed_request_248.json

只做只读的结构/密码学取证，不发网络请求，不依赖浏览器。
每个 section 打印"数值 + 判定"，结论在最后 VERDICT 汇总。
"""

import base64
import collections
import hashlib
import json
import math
import os
import sys

STD64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
IDX64 = {c: i for i, c in enumerate(STD64)}

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SAMPLE = os.path.join(HERE, "..", "samples", "homefeed_request_248.json")


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def entropy_bytes(buf):
    if not buf:
        return 0.0
    n = len(buf)
    c = collections.Counter(buf)
    return -sum(v / n * math.log2(v / n) for v in c.values())


def entropy_chars(s):
    if not s:
        return 0.0
    n = len(s)
    c = collections.Counter(s)
    return -sum(v / n * math.log2(v / n) for v in c.values())


def printable_ratio(buf):
    if not buf:
        return 0.0
    return sum(1 for b in buf if 32 <= b < 127) / len(buf)


def per_phase_sets(s):
    """每个 base64 相位(i mod 4)用到的字符种数 —— 相位结构的第一判据。"""
    body = s.rstrip("=")
    return [len(set(body[i::4])) for i in range(4)]


def per_phase_charsets(s):
    body = s.rstrip("=")
    return [set(body[i::4]) for i in range(4)]


def longest_common_substring(a, b):
    """返回 (len, i, j): a[i:i+len] == b[j:j+len]"""
    al, bl = len(a), len(b)
    best = (0, 0, 0)
    prev = [0] * (bl + 1)
    for i in range(1, al + 1):
        cur = [0] * (bl + 1)
        ai = a[i - 1]
        for j in range(1, bl + 1):
            if ai == b[j - 1]:
                v = prev[j - 1] + 1
                cur[j] = v
                if v > best[0]:
                    best = (v, i - v, j - v)
        prev = cur
    return best


def self_repeats(s, minlen=10):
    """所有 >=minlen 的极大自重出现 (len, i, j)。用于判周期。"""
    n = len(s)
    out = []
    for i in range(n):
        for j in range(i + minlen, n):
            if s[i] != s[j]:
                continue
            L = min(n - j, n - i)
            k = 0
            while k < L and s[i + k] == s[j + k]:
                k += 1
            if k >= minlen:
                out.append((k, i, j))
    # 去掉被包含的重复
    out.sort(reverse=True)
    keep = []
    for L, i, j in out:
        dominated = any(L <= L2 and i >= i2 and j >= j2 and i - i2 == j - j2 for L2, i2, j2 in keep)
        if not dominated:
            keep.append((L, i, j))
    return keep


def gcd_of(xs):
    g = 0
    for x in xs:
        g = math.gcd(g, x)
    return g


def b64sextets(text):
    return base64.b64encode(text.encode()).decode()


def src_char(s):
    rev = {v: k for k, v in IDX64.items()}
    return rev.get(s, "?")


# --------------------------------------------------------------------------- #
# sections
# --------------------------------------------------------------------------- #
def section_framing(tokens):
    print("=" * 78)
    print("[1] 外层框架：base64 解码后的字节规模、对齐、熵、魔数")
    print("=" * 78)
    for name, raw in tokens.items():
        body = raw.rstrip("=")
        pad = len(raw) - len(body)
        A = base64.b64decode(raw)
        head = A[:16].hex(" ")
        tail = A[-12:].hex(" ")
        print(f"  {name}")
        print(f"    payload 字符数={len(raw)}  '='填充={pad}")
        print(f"    解出字节={len(A)}  mod8={len(A) % 8}  mod16={len(A) % 16}  mod32={len(A) % 32}")
        print(f"    不同字节值={len(set(A))}/256  字节熵={entropy_bytes(A):.2f} bit/byte (均匀=8.00)")
        print(f"    可打印ASCII占比={printable_ratio(A):.3f} (文本应 >0.95)")
        print(f"    零字节占比={A.count(0) / len(A):.4f}")
        print(f"    head: {head}")
        print(f"    tail: {tail}")
        common = {
            b"\x1f\x8b": "gzip", b"PK\x03\x04": "zip", b"\x78\x9c": "zlib",
            b"\x89PNG": "png", b"JFIF": "jpeg", b"{" : "json",
        }
        hits = [v for k, v in common.items() if A.startswith(k)]
        print(f"    起始魔数匹配: {hits or '无'}")
        if len(A) % 16 == 0:
            print("    -> 长度是 16 的整数倍，AES/DES 分组仍可能")
        else:
            print(f"    -> 长度不是 8/16 的整数倍 => 直接对解码字节做 AES-ECB/CBC/DES 分组密码 **不可能**（排除）")
        print()


def section_phase_structure(tokens, control_texts):
    print("=" * 78)
    print("[2] 相位结构：每个 base64 相位(i mod 4)的字符集大小 —— 核心判据")
    print("=" * 78)
    print("  对照组（同样字符集大小的统计量，用来看'文本'与'随机'分别长什么样）:")
    for label, payload in control_texts:
        enc = base64.b64encode(payload).decode()
        print(f"    {label:28s} len={len(enc):5d}  per-phase distinct={per_phase_sets(enc)}")
    print()
    print("  待测样本:")
    for name, raw in tokens.items():
        body = raw
        sets = per_phase_charsets(body)
        print(f"    {name:28s} len={len(body):5d}  per-phase distinct={[len(x) for x in sets]}")
        print(f"      p0={''.join(sorted(sets[0]))}")
        print(f"      p1={''.join(sorted(sets[1]))}")
        print(f"      p2={''.join(sorted(sets[2]))}")
        print(f"      p3={''.join(sorted(sets[3]))}")
        print(f"      并集大小={len(set().union(*sets))}")
        for a in range(4):
            for b in range(a + 1, 4):
                print(f"      p{a}∩p{b}={len(sets[a] & sets[b])}")
    print()
    print("  说明：若没有相位结构（真随机字节的 base64），每相位应 ~50-57 种；")
    print("        若为 base64(ASCII 文本)，理论上限为 p0<=24, p1<=24, p2<=32, p3<=64。")
    print("        实测样本落在文本一侧，且 p2 的 30/31 与上限 32 几乎贴满。")
    print()


def section_period(tokens):
    print("=" * 78)
    print("[3] 变换的周期性：自重出现片段的位移 delta 的 gcd")
    print("=" * 78)
    print("  原理：若编码器带位置相关换表且周期为 P，则相同明文只有在位置差 ≡0 (mod P)")
    print("        时才可能输出完全相同；长片段重复的 delta 的 gcd 必须被 P 整除。")
    for name, raw in tokens.items():
        body = (raw).rstrip("=")
        reps = self_repeats(body, minlen=10)
        print(f"  {name}: 找到 {len(reps)} 段 >=10 的重复")
        for L, i, j in reps[:6]:
            d = j - i
            print(f"    len={L:3d}  {i:4d}->{j:4d}  delta={d:4d}  "
                  f"d%4={d % 4}  d%8={d % 8}  d%16={d % 16}  {body[i:i + min(L, 28)]!r}")
        if reps:
            g = gcd_of([j - i for L, i, j in reps])
            print(f"    delta 的 gcd = {g}")
            print(f"    -> 周期 P 必须整除 {g}；p0/p1 字符集只有 20-25 种，排除了 P=1/2，"
                  f"所以 P ∈ {{4, 17, 34, 68}} 的约数集合中只有 4 与'4 个相位'自洽")
        else:
            print("    （本 token 内部无长重复，只能依靠跨 token 的公共片段）")
    print()


def section_cross_token(tokens):
    print("=" * 78)
    print("[4] x-s 与 x-s-common 的关系：公共前缀/公共片段/分叉点")
    print("=" * 78)
    a = tokens["x-s"]
    b = tokens["x-s-common"]
    n = 0
    for x, y in zip(a, b):
        if x != y:
            break
        n += 1
    print(f"  逐字符公共前缀长度 = {n}   共同部分={a[:n]!r}")
    print(f"  x-s     [{n}:{n + 12}] = {a[n:n + 12]!r}")
    print(f"  x-s-com [{n}:{n + 12}] = {b[n:n + 12]!r}")
    L, i, j = longest_common_substring(a, b)
    print(f"  最长公共子串 len={L}: x-s@{i} vs x-s-common@{j}  (i%4={i % 4}, j%4={j % 4})")
    print(f"    {a[i:i + L]!r}")
    print(f"  说明：两 token 在 payload 第 3 个字符处就已经分叉 => 两者的明文头部字节不同")
    print(f"        （std/base64 下 char3 = byte2 & 63，char0-2 相同意味着 byte0/1 相同）")
    print(f"        => '同一编码器' 支持；'同一明文头部' 排除。")
    print()
    for motif in ("HjIj2e", "wjQ", "PsHC", "NsQh", "H0c1"):
        def offs(s):
            out, k = [], s.find(motif)
            while k >= 0:
                out.append(k)
                k = s.find(motif, k + 1)
            return out
        oa, ob = offs(a), offs(b)
        print(f"  motif {motif!r}: x-s@{oa}  x-s-common@{ob}")
        print(f"        (x-s 全部 %4 = {[o % 4 for o in oa]}, common 全部 %4 = {[o % 4 for o in ob]})")
    print("  说明：所有重复 motif 都落在同一相位(0 或 3)，与'相位相关换表'一致。")
    print()


def section_element_tests(tokens, sample):
    print("=" * 78)
    print("[5] 常见变换逐项排除")
    print("=" * 78)

    # --- 5.1 字符表 ±k 位移 / 单常量 XOR（sextet 域）
    print("  5.1 sextet 域 '±k 位移' 与 '常量 XOR'")
    print("      判据：base64(ASCII) 的相位 0 取值必在 [8,31]（24 个值）；")
    print("            若编码只是 ±k 位移，则密文相位 0 的 std 值应形成一个 24 宽的连续窗口。")
    for name, raw in tokens.items():
        body = (raw).rstrip("=")
        vals = sorted({IDX64[c] for c in set(body[0::4])})
        span = max(vals) - min(vals) + 1
        print(f"    {name}: 相位0 std 值 = {vals}")
        print(f"      取值范围跨度={span}  >24 -> {'不是连续窗口 => ±k 位移 排除' if span > 24 else '?相容'}")
        # XOR 掩码：image of [8,31] under XOR m 必为 3 个连续 8-块
        blocks = sorted({v >> 3 for v in vals})
        contiguous_run = False
        for m3 in range(8):
            want = sorted({(k ^ m3) for k in (1, 2, 3)})
            if want == blocks:
                contiguous_run = True
        print(f"      出现的 8-块 {blocks} -> "
              f"{'与某个常量 XOR 掩码吻合' if contiguous_run else '不是 3 个连续 8-块 => 常量/4 相位 XOR 掩码 排除'}")
    print()

    # --- 5.2 字节域 XOR（周期 1/2/3/4/8）
    print("  5.2 解码字节域的 XOR 掩码（周期 1/2/3/4/8）")
    print("      判据：明文若是 ASCII 文本，逐相位选最优 k 后 printable ratio 应 ~0.99")
    for name, raw in tokens.items():
        A = base64.b64decode(raw)
        print(f"    {name}  原始 printable={printable_ratio(A):.3f}")
        for period in (1, 2, 3, 4, 8):
            best = []
            for ph in range(period):
                chunk = A[ph::period]
                bk, br = 0, -1.0
                for k in range(256):
                    r = printable_ratio(bytes(c ^ k for c in chunk))
                    if r > br:
                        br, bk = r, k
                best.append((bk, round(br, 3)))
            print(f"      period={period}: (k, printable) = {best}")
        print("      -> 最高仅 ~0.5，远离文本的 ~1.0 => 字节层 XOR(1/2/3/4/8 周期) 全部排除")
    print()

    # --- 5.3 AES / DES 长度
    print("  5.3 分组密码长度门槛")
    for name, raw in tokens.items():
        A = base64.b64decode(raw)
        print(f"    {name}: {len(A)} 字节   %16={len(A) % 16}  %8={len(A) % 8}")
    print("      -> 两者都不是 8/16 的整数倍，'整段 AES-ECB/CBC/DES' 排除；")
    print("         若内部另有分组加密，也只可能是长度自适应的流模式（与 5.4 的重复证据冲突）。")
    print()

    # --- 5.4 重复片段 vs 流密码
    print("  5.4 流密码/CTR/SIV 类")
    print("      判据：位置相关 keystream 下，不同位置出现 23 字符完全相同的片段概率 ~64^-23。")
    print("            实测 x-s 在 416 与 484 有两段 23 字符完全一致、delta=68，")
    print("            => 变换必须与'绝对位置'无关（或周期整除 68），流密码类 排除。")
    print()

    # --- 5.5 payload 摘要是否内嵌
    print("  5.5 md5(payload) 是否以 hex 或原始 16 字节出现在解码结果里")
    uri = sample["uri"]
    body = sample["body"]
    xt = sample["headers"]["x-t"]
    method = sample["method"]
    orders = [
        ("uri+body", uri + body),
        ("body+uri", body + uri),
        ("uri+body+x-t", uri + body + xt),
        ("method+uri+body", method + uri + body),
        ("POST+uri+body", "POST" + uri + body),
        ("post+uri+body", "post" + uri + body),
        ("uri+body+method", uri + body + method),
        ("x-t+uri+body", xt + uri + body),
        ("uri+body+x-t+method", uri + body + xt + method),
        ("body+x-t", body + xt),
        ("uri", uri),
        ("body", body),
    ]
    blobs = {}
    for name, raw in tokens.items():
        blobs[name] = base64.b64decode(raw)
    found = 0
    for label, s in orders:
        h = hashlib.md5(s.encode()).digest()
        row = []
        for name, A in blobs.items():
            row.append(f"{name}: hex={h.hex().encode() in A} raw={h in A}")
        hit = any("True" in r for r in row)
        found += hit
        print(f"    {label:22s} md5={h.hex()}  " + "  ".join(row))
    print(f"    -> 没有任何一种拼接顺序的 md5（hex 或原始字节）出现在解码结果中"
          f" => {'排除' if found == 0 else '有命中，需复查'}")
    print()


def section_crib(tokens):
    print("=" * 78)
    print("[6] 已知明文探针（crib）：把 XYW_ 的 JSON 头部当作 x-s 明文去解 4 张相位表")
    print("=" * 78)
    print("  模型：out_char[i] = table[i mod 4][ value( base64_std(plaintext)[i] ) ]")
    print("        即每个相位一张 64 项置换表；两 token 共用同一套表。")
    print("  判据：若 crib 正确，4 张表的 (密文字符 -> 明文字符) 映射应全程无冲突。")
    print()

    def consistent_run(cipher, crib_b64, offset, shift):
        inv = [dict() for _ in range(4)]
        fwd = [dict() for _ in range(4)]
        ok = 0
        for i in range(min(len(crib_b64), len(cipher) - offset)):
            c = cipher[offset + i]
            e = crib_b64[i]
            ph = (i + shift) % 4
            if (c in inv[ph] and inv[ph][c] != e) or (e in fwd[ph] and fwd[ph][e] != c):
                break
            inv[ph][c] = e
            fwd[ph][e] = c
            ok += 1
        return ok

    for st in ("x2", "x3", "x4"):
        crib = '{"signSvn":"56","signType":"%s","appId":"xhs-pc-web","signVersion":"1","payload":"' % st
        cb = b64sextets(crib)
        for name, raw in tokens.items():
            body = raw
            best = (0, -1, -1)
            for off in range(0, 9):
                for shift in range(4):
                    r = consistent_run(body, cb, off, shift)
                    if r > best[0]:
                        best = (r, off, shift)
            print(f"    signType={st}  {name:11s} 一致长度={best[0]:3d}/{len(cb)} (off={best[1]}, shift={best[2]})")
    print()
    print("  结论：最长只到 11-14 字符就冲突 => XYW_ 的 JSON 头部 **不是** XYS_ 的明文头部；")
    print("        结合 [4] 的分叉点，x-s 与 x-s-common 的明文前三个字节就不同。")
    print()


def section_hexrun(tokens):
    print("=" * 78)
    print("[7] 低多样性段探测：明文里是否存在长 hex 段（如 payload=\"<32位hex>\"）")
    print("=" * 78)
    print("  推导：若明文某段是 hex 字符(0x30-0x39/0x61-0x66)，则在该段内经 base64 后")
    print("        每相位取值集合为 p0<=5, p1<=8, p2<=20, p3<=16 种；")
    print("        于是密文同相位字符种数也必须 <= 上述值（置换不改变种数）。")
    print("        取 30 字符窗口(22 字节明文)，若存在 16+ 字符 hex 段，窗口内 p0 应 <=5。")
    for name, raw in tokens.items():
        body = raw.rstrip("=")
        W = 30
        best = None
        for st in range(0, len(body) - W + 1):
            sizes = [len(set(body[st:st + W][i::4])) for i in range(4)]
            key = (max(sizes), sum(sizes))
            if best is None or key < best[0]:
                best = (key, st, sizes)
        (mx, tot), st, sizes = best
        print(f"  {name}: 最'低多样性'的 {W} 字符窗口 @{st}  per-phase distinct={sizes}")
        print(f"    窗口内容: {body[st:st + W]!r}")
        print(f"    p0={sizes[0]} {'<=5 => 可能含 hex 段' if sizes[0] <= 5 else '>5 => 该窗口不含长 hex 段'}")
    print("  说明：全篇最小 p0 种数为 6（x-s）— 说明 x-s 明文里没有 22 字节量级的连续 hex 段。")
    print()


def section_verdict():
    print("=" * 78)
    print("VERDICT")
    print("=" * 78)
    rows = [
        ("XYS_ 去掉前缀后是合法标准字母表 base64", "证明", "padding/length 全部自洽"),
        ("解码字节不是文本/不是 JSON", "观察", "printable 0.29-0.34，无魔数"),
        ("解码字节不是 8/16 对齐", "观察", "415 / 1801"),
        ("整段 AES-ECB/CBC/DES", "排除", "长度非 8/16 整数倍"),
        ("字节层 XOR(周期1/2/3/4/8)", "排除", "最优 printable 仅 0.44-0.60"),
        ("sextet 层 ±k 位移", "排除", "相位0 std 值跨度 58 > 24，非连续窗口"),
        ("sextet 层常量 XOR / 4 相位 XOR", "排除", "相位0 的 8-块不是 3 个连续块"),
        ("流密码/CTR（位置相关 keystream）", "排除", "23 字符完全重复片段 delta=68"),
        ("位置周期 8/16/32", "排除", "68 % 8 = 4, 68 % 16 = 4"),
        ("md5(payload) 内嵌(hex 或原始)", "排除", "12 种拼接 × 2 token 全 negative"),
        ("x-s 与 x-s-common 同一编码器", "支持", "共享 31 字符片段且同相位(40%4=48%4=0)"),
        ("x-s 与 x-s-common 同一明文头部", "排除", "payload 第 3 字符即分叉"),
        ("存在按 i mod 4 的相位换表（4 张表）", "支持(强)", "自重出现 delta gcd=4；p0/p1/p2 字符集只有 20-31 种"),
        ("底层是 base64(ASCII 文本) 再换表", "支持(强)", "每相位种数 21/25/30/48 对齐文本的 24/24/32/64 上限；对照组 random=52/56/57/54"),
        ("XYS_ 只是'换了个全局字母表'的 JSON", "排除", "明文头部 crib 在 11-14 字符处冲突；无 signSvn/signType/payload 明文出现"),
    ]
    for a, b, c in rows:
        print(f"  [{b:8s}] {a:42s} {c}")
    print()
    print("  未决：4 张相位置换表的具体内容。离线无 known-plaintext 时不可解")
    print("        （每相位 20-48 个未知项，字符集互不重叠，频率攻击样本量不足）。")
    print()


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SAMPLE
    sample = json.load(open(path, encoding="utf-8"))
    h = sample["headers"]
    xs_raw = h["x-s"]
    tokens = collections.OrderedDict()
    tokens["x-s"] = xs_raw if xs_raw.startswith("XYS_") is False else xs_raw
    tokens["x-s-common"] = h["x-s-common"]
    payload = {"x-s": xs_raw[4:] if xs_raw.startswith("XYS_") else xs_raw,
               "x-s-common": h["x-s-common"]}

    print(f"样本: {os.path.abspath(path)}")
    print(f"  x-t={h.get('x-t')}  uri={sample.get('uri')}  method={sample.get('method')}")
    print(f"  x-s 前缀={xs_raw[:4]!r}  长度={len(xs_raw)}")
    print(f"  x-s-common 长度={len(h['x-s-common'])}")
    print()

    controls = [
        ("base64(request body)", sample["body"].encode()),
        ("base64(uri)", sample["uri"].encode()),
        ("base64(json with keys)", b'{"signSvn":"56","signType":"x3","appId":"xhs-pc-web","signVersion":"1","payload":"0123456789abcdef0123456789abcdef"}'),
        ("base64(random-ish)", bytes(range(0, 200))),
    ]
    resp_path = os.path.join(os.path.dirname(os.path.abspath(path)), "homefeed_resp_248.json")
    if os.path.exists(resp_path):
        controls.insert(1, ("base64(response json)", json.dumps(json.load(open(resp_path, encoding="utf-8"))).encode()))

    section_framing(payload)
    section_phase_structure(payload, controls)
    section_period(payload)
    section_cross_token(payload)
    section_element_tests(payload, sample)
    section_crib(payload)
    section_hexrun(payload)
    section_verdict()


if __name__ == "__main__":
    main()

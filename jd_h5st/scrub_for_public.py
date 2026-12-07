"""把 jd_h5st 里的真实会话凭据替换成占位符，供公开仓库发布。

只改"值"，不删语境：读者仍能看到 token/指纹/h5st 的结构与段数，
但拿不到任何可用于复用会话的真实字符串。
"""
import io
import pathlib
import re

ROOT = pathlib.Path(r"D:\ds_work\js_reverse_projects\jd_h5st")

RULES = [
    # tk03… 是服务端算法块派生出的会话 token（长度 60+，含 _ 与 -）
    (re.compile(r"tk03[A-Za-z0-9_\-]{20,}"), "tk03<REDACTED_TOKEN>"),
    (re.compile(r"tk06[A-Za-z0-9_\-]{20,}"), "tk06<REDACTED_TOKEN>"),
    # 会话指纹（localStorage WQ_*_vk）：形态为 16 位小写字母数字。
    # 具体取值按"已知值"替换；这里的通用规则只在明显的 fingerprint 上下文里生效，
    # 避免把普通标识符也误伤。发布新快照前，把当期 fp 追加到下面这张表。
    (re.compile(r'("fp"\s*:\s*")([a-z0-9]{16})(")'), r"\1<REDACTED_FP>\3"),
    # x-api-eid-token / Cookie 值
    (re.compile(r"jdd03[A-Z0-9]{20,}"), "<REDACTED_EID>"),
    (re.compile(r"__jda=\d{6,}[\d.]*"), "__jda=<REDACTED_UID>"),
    (re.compile(r"__jdu=\d{10,}"), "__jdu=<REDACTED_UID>"),
    # eid 在 cookie jar 摘要里可能只出现值
    (re.compile(r"3AB9D23F7A4B3CSS=jdd03[A-Z0-9]+"), "3AB9D23F7A4B3CSS=<REDACTED_EID>"),
]

TARGET_SUFFIXES = {".md", ".mjs", ".js", ".py", ".json", ".jsonl", ".txt", ".ts"}

total = 0
touched = []
for path in sorted(ROOT.rglob("*")):
    if not path.is_file() or path.suffix.lower() not in TARGET_SUFFIXES:
        continue
    if any(part in {"node_modules", "captures", "artifacts", "out"} for part in path.parts):
        continue
    try:
        text = io.open(path, encoding="utf-8").read()
    except Exception:
        continue
    new, count = text, 0
    for pattern, repl in RULES:
        new, n = pattern.subn(repl, new)
        count += n
    if count:
        io.open(path, "w", encoding="utf-8", newline="").write(new)
        touched.append((path.relative_to(ROOT).as_posix(), count))
        total += count

print(f"共替换 {total} 处，涉及 {len(touched)} 个文件")
for name, count in touched:
    print(f"  {name}  x{count}")

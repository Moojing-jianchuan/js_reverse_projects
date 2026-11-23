import pathlib
needles = ["_0c6b9e549fef9ab9b4798ad1f12ea82b", "0c6b9e549fef9ab9b4798ad1f12ea82b"]
roots = ["samples", "signer", "offline"]
for root in roots:
    for p in pathlib.Path(root).rglob("*"):
        if not p.is_file() or p.stat().st_size > 8_000_000:
            continue
        if p.suffix.lower() not in (".js", ".json", ".txt", ".md", ".cjs", ".mjs", ".py"):
            continue
        try:
            t = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            continue
        for n in needles:
            if n in t:
                print("HIT", n[:12], "->", p, "count", t.count(n))
                break

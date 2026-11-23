import pathlib
magic_hex = "56544b424251464d"
magic_asc = "VTKBBQFM"
for p in sorted(pathlib.Path("samples/sdk").glob("*")):
    if not p.is_file() or p.suffix.lower() not in (".js", ".json"):
        continue
    try:
        t = p.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        continue
    a = t.count(magic_hex); b = t.count(magic_asc)
    if a or b:
        print(f"{p.name:34} hex={a:3d} ascii={b:3d} size={p.stat().st_size}")

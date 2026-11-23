import json
import re
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
sdk = root / "samples" / "sdk"


def data(name):
    return json.loads((sdk / name).read_text(encoding="utf-8"))["data"]["data"]


ds = data("sec_scripting_live.json")
mn = data("scripting_mnsv2.json")

print("ds len", len(ds), "| mnsv2 len", len(mn))
print("ds has fbejkbakrbadskfe:", "fbejkbakrbadskfe" in ds)
print("mnsv2 has fbejkbakrbadskfe:", "fbejkbakrbadskfe" in mn)

for name, src in (("ds", ds), ("mnsv2", mn)):
    selfs = sorted(set(re.findall(r"self\.([A-Za-z_$][\w$]*)", src)))
    glbs = sorted(set(re.findall(r"glb\['([^']+)'\]", src)))
    winrefs = sorted(set(re.findall(r"window\.([A-Za-z_$][\w$]*)", src)))
    print(f"\n[{name}] self.X ({len(selfs)}):", selfs[:15])
    print(f"[{name}] glb['..'] ({len(glbs)}):", glbs[:15])
    print(f"[{name}] window.X ({len(winrefs)}):", winrefs[:20])

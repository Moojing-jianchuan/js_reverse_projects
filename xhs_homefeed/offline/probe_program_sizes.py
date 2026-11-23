import json, base64, pathlib, re
sdk = pathlib.Path("samples/sdk")
st = json.loads(pathlib.Path("signer/page_state.json").read_text(encoding="utf-8"))
page_bc = bytes.fromhex(st["bc"]); page_c = bytes.fromhex(st["c"])
print("page __bc bytes", len(page_bc), "| page __$c bytes", len(page_c))
print("page __bc head", page_bc[:24].hex(), "| page __$c head", page_c[:24].hex())
print("page_bc[1233:1233+24]", page_bc[1233:1257].hex())
for f in sorted(sdk.glob("scripting_*.json")):
    try:
        d = json.loads(f.read_text(encoding="utf-8"))["data"]["data"]
    except Exception:
        continue
    i = d.rfind('{"b":')
    if i < 0: 
        print(f.name, "no const obj"); continue
    tail = d[i:d.rfind('})();')+1]
    try:
        obj = json.loads(tail)
    except Exception as e:
        print(f.name, "tail parse err"); continue
    b = base64.b64decode(obj["b"]) if isinstance(obj.get("b"), str) else b""
    print(f"{f.name:34} b_bytes={len(b):6d} d_items={len(obj.get('d',[])):4d} keys={list(obj.keys())}")

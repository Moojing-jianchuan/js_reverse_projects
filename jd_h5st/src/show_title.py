import json, sys
try: sys.stdout.reconfigure(encoding="utf-8")
except Exception: pass
n=0; has=0
for line in open("data/feed_title.jsonl", encoding="utf-8"):
    o = json.loads(line)
    for it in o["items"]:
        n+=1
        if it.get("title"): has+=1
print(f"商品 {n} 条，其中有标题 {has} 条\n")
for line in open("data/feed_title.jsonl", encoding="utf-8"):
    o = json.loads(line)
    for it in o["items"][:2]:
        print(f'  p{o["page"]}  sku={it["sku"]}  price={it["jdPrice"]}  title={it["title"][:56]}')

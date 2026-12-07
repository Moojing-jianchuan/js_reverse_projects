import json
tot=0; skus=set()
for f in ["data/feed_pure.jsonl","data/feed_pure2.jsonl"]:
    n=0
    for line in open(f,encoding="utf-8"):
        o=json.loads(line); n+=len(o["items"])
        for it in o["items"]: skus.add(str(it["sku"]))
    print(f, "商品数", n); tot+=n
print("合计", tot, " 去重SKU", len(skus))
first=json.loads(open("data/feed_pure.jsonl",encoding="utf-8").readline())["items"][0]
print("样例:", json.dumps(first, ensure_ascii=False))

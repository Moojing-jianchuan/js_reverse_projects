import sys, time, json, pathlib
sys.path.insert(0, ".")
import xhs_sign as S
from curl_cffi import requests
X3 = "mns02XX_<TOKEN>"
COOKIE = "abRequestId=<UUID>; ets=1795402194587; webBuild=7.0.0; xsecappid=xhs-pc-web; loadts=1795402194641; a1=<A1>; webId=<HEX32>; gid=<GID>; websectiga=<SECTIGA>; sec_poison_id=<SEC_POISON_ID>; web_session=<SESSION>"
path = "/api/sns/web/v1/system/config"
sig = S.sign(path, "", X3)
h = {"accept":"application/json, text/plain, */*","content-type":"application/json;charset=utf-8",
     "x-s":sig["x-s"],"x-t":str(int(time.time()*1000)),"xy-direction":"83",
     "origin":"https://www.xiaohongshu.com","referer":"https://www.xiaohongshu.com/","cookie":COOKIE}
r = requests.get("https://edith.xiaohongshu.com"+path, headers=h, impersonate="chrome124", timeout=20)
print(json.dumps({"status": r.status_code, "body": r.text[:220]}, ensure_ascii=False))

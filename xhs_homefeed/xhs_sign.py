"""Build x-s / x-t / x-s-common locally and call edith homefeed.

Signature (recovered from vendor-dynamic.js seccore_signv2):
    sign_string = path_with_query + json_body
    x5 = md5_hex(sign_string)
    x3 = mnsv2(sign_string, x5, md5_hex(path))      <- only SDK-provided piece
    S  = {"x0":"4.4.3","x1":"xhs-pc-web","x2":"Windows","x3":x3,"x4":"object","x5":x5}
    x-s = "XYS_" + custom_b64(utf8(JSON.stringify(S)))
"""
import base64
import hashlib
import json

ALPHABET = "ZmserbBoHQtNP+wOcza/LpngG8yJq42KWYj0DSfdikx3VT16IlUAFM97hECvuRX5"
STD = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"


def xE(byte_arr: bytes) -> str:
    """Base64 with the xhs substitution alphabet (xE in the bundle)."""
    std = base64.b64encode(byte_arr).decode("ascii")
    table = {s: c for s, c in zip(STD, ALPHABET)}
    return "".join(table.get(ch, ch) for ch in std)


def xD(text: str) -> bytes:
    inv = {c: s for s, c in zip(STD, ALPHABET)}
    return base64.b64decode("".join(inv.get(ch, ch) for ch in text))


def md5hex(s: str) -> str:
    return hashlib.md5(s.encode("utf-8")).hexdigest()


def sign(path: str, body: str, x3: str) -> dict:
    x5 = md5hex(path + body)
    s = {"x0": "4.4.3", "x1": "xhs-pc-web", "x2": "Windows", "x3": x3, "x4": "object", "x5": x5}
    return {"x-s": "XYS_" + xE(json.dumps(s, separators=(",", ":"), ensure_ascii=False).encode("utf-8")), "x5": x5}


def fake_mns(seed: bytes = None, char: str = None) -> str:
    if char:
        return "mns0301_" + char * 192
    raw = (seed or b"\x00") * 144
    return "mns0301_" + xE(raw)


if __name__ == "__main__":
    p = "/api/sns/web/v1/homefeed"
    body = json.dumps({"cursor_score": "", "num": 43, "refresh_type": 1, "note_index": 22,
                       "unread_begin_note_id": "", "unread_end_note_id": "", "unread_note_count": 0,
                       "category": "homefeed.fashion_v3", "search_key": "", "need_num": 18,
                       "image_formats": ["jpg", "webp", "avif"], "need_filter_image": False},
                      separators=(",", ":"))
    print(sign(p, body, fake_mns(char="A"))["x5"], len(sign(p, body, fake_mns(char="A"))["x-s"]))

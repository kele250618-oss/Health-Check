import json
import urllib.request
import urllib.error
import http.cookiejar

BASE = "http://127.0.0.1:18080/api/v1"
CSRF = "X-XSRF-TOKEN"

jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def call(method, path, body=None, csrf=None):
    data = None
    headers = {"Accept": "application/json"}
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if csrf:
        headers[CSRF] = csrf
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with opener.open(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def csrf():
    s, b = call("GET", "/auth/csrf")
    assert s == 200, (s, b)
    return b["token"]


users = [
    {"login": "gallery_general", "displayName": "截图-普通用户", "role": "GENERAL_USER",
     "email": "gallery.general@example.com", "phone": "", "sex": "", "grade": ""},
    {"login": "gallery_academic", "displayName": "截图-院系教务", "role": "ACADEMIC_AFFAIRS",
     "email": "gallery.academic@example.com", "phone": "", "sex": "", "grade": ""},
]
password = "Gallery@1234"
for u in users:
    token = csrf()
    payload = {"login": u["login"], "password": password, "confirmPassword": password,
               "displayName": u["displayName"], "role": u["role"], "email": u["email"],
               "phone": u["phone"], "sex": u["sex"], "grade": u["grade"]}
    s, b = call("POST", "/auth/register", payload, token)
    print(u["login"], "->", s, b)

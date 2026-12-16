#!/usr/bin/env python3
"""Storyteller Cloud: REFERENCE server (groundwork for a paid cloud version). NOT production-ready.

What it shows, using only the Python standard library:
  - accounts (scrypt password hashes) and bearer tokens
  - a zero-knowledge sync store: it holds the *encrypted* .stpocket bundles and cannot read them
  - plans with monthly quotas, per-token rate limits, and usage metering
  - /v1/generate with a pluggable model provider (a mock, and an UNTESTED OpenAI-compatible adapter)
  - a billing webhook with HMAC signature checking (processor-agnostic placeholder)
  - an adult-content age gate, export-my-data and delete-my-account (NDPR/GDPR style)
  - a CORS allow-list so only your Pocket site can call it

Before real use you need: HTTPS (put it behind a reverse proxy), a real database, email verification, password reset,
a real payment processor integration, abuse monitoring, backups, a privacy policy and terms (templates in ../docs), and a
security review. Run:  python3 cloud/server.py --port 8780 --data ./cloud_data
"""
import argparse
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PLANS = {"free": {"generations": 20, "storage_mb": 20, "rate_per_min": 10},
         "writer": {"generations": 600, "storage_mb": 500, "rate_per_min": 30},
         "pro": {"generations": 3000, "storage_mb": 2000, "rate_per_min": 60}}
MAX_BODY = 25_000_000
LOCK = threading.Lock()
CFG = {"data": "./cloud_data", "origins": [], "webhook_secret": "", "provider": "mock", "providers": [], "personal_token": "", "provider_url": "", "provider_key": "", "provider_model": ""}
RATE = {}


# ---------------------------------------------------------------- storage (one JSON file per account; swap for a database)
def _path(*a):
    return os.path.join(CFG["data"], *a)


def _load():
    p = _path("db.json")
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    return {"users": {}, "tokens": {}}


def _save(db):
    os.makedirs(CFG["data"], exist_ok=True)
    tmp = _path("db.json.tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(db, f)
    os.replace(tmp, _path("db.json"))


def _hash(pw, salt=None):
    salt = salt or secrets.token_bytes(16)
    return base64.b64encode(salt).decode() + "$" + base64.b64encode(hashlib.scrypt(pw.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)).decode()


def _check(pw, stored):
    salt = base64.b64decode(stored.split("$")[0])
    return hmac.compare_digest(_hash(pw, salt), stored)


def _month():
    return time.strftime("%Y-%m")


class Err(Exception):
    def __init__(self, code, msg):
        self.code, self.msg = code, msg


def _user(db, token):
    pt = CFG.get("personal_token") or ""
    if pt and token and hmac.compare_digest(token, pt):      # single-owner mode: survives a host restart that wipes the disk
        return db["users"].setdefault("personal", {"id": "personal", "email": "owner@personal", "pw": "", "plan": "pro", "adult": False, "created": time.time(), "usage": {"month": _month(), "generations": 0}, "terms_at": time.time()})
    uid = db["tokens"].get(hashlib.sha256((token or "").encode()).hexdigest())
    if not uid or uid not in db["users"]:
        raise Err(401, "Please sign in again.")
    return db["users"][uid]


def _rate(u):
    lim = PLANS[u["plan"]]["rate_per_min"]
    t = time.time()
    q = [x for x in RATE.get(u["id"], []) if t - x < 60]
    if len(q) >= lim:
        raise Err(429, "Slow down a little and try again in a minute.")
    q.append(t)
    RATE[u["id"]] = q


def _usage(u):
    if u["usage"].get("month") != _month():
        u["usage"] = {"month": _month(), "generations": 0}
    return u["usage"]


def _blob_dir(u):
    return _path("blobs", u["id"])


def _storage_bytes(u):
    d = _blob_dir(u)
    return sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d)) if os.path.isdir(d) else 0


# ---------------------------------------------------------------- model providers with automatic failover
# providers.json: [{"name":"A","url":"https://.../v1/chat/completions","key":"...","model":"...","max_chars":12000}, ...] in priority order.
# If the list is empty the mock provider answers (for testing). Keys stay on the server and are never sent to phones.
HEALTH = {}
REFUSAL = re.compile(r"^(i'm sorry|i am sorry|sorry, but|i can(?:no|')t (?:help|assist|continue|write)|i won't be able to)", re.I)


class ProviderFail(Exception):
    def __init__(self, msg, cool=60):
        super().__init__(msg)
        self.cool = cool


def build_messages(ctx, prompt, max_chars):
    """Package the story's saved state so any model can pick up where the last one stopped.
    When it is too long, trim the oldest recent text first, then the summary, then assets. The bible and style are kept last."""
    ctx = ctx if isinstance(ctx, dict) else {}
    part = {k: str(ctx.get(k) or "") for k in ("style", "bible", "summary", "assets", "recent")}
    room = max(2000, int(max_chars)) - len(prompt) - 600
    def total():
        return sum(len(v) for v in part.values())
    for key, keep_end in (("recent", True), ("summary", False), ("assets", False)):
        over = total() - room
        if over > 0 and part[key]:
            n = max(0, len(part[key]) - over)
            part[key] = (part[key][-n:] if keep_end else part[key][:n]) if n else ""
    over = total() - room
    if over > 0:
        part["bible"] = part["bible"][:max(0, len(part["bible"]) - over)]
    sysmsg = "You are a fiction co-writer continuing an existing story. Keep names, facts, tone and voice consistent with the notes below.\n"
    for label, k in (("STYLE GUIDE", "style"), ("STORY BIBLE", "bible"), ("STORY SO FAR (summary)", "summary"), ("CHARACTERS, PLACES AND THINGS", "assets")):
        if part[k].strip():
            sysmsg += f"\n## {label}\n{part[k].strip()}\n"
    user = (f"## LATEST TEXT\n{part['recent'].strip()}\n\n" if part["recent"].strip() else "") + "## REQUEST\n" + prompt
    return [{"role": "system", "content": sysmsg}, {"role": "user", "content": user}]


def _call(p, messages, max_tokens):
    import urllib.error
    import urllib.request
    body = json.dumps({"model": p.get("model", ""), p.get("token_param", "max_tokens"): max_tokens, "messages": messages}).encode()   # some newer OpenAI models want "max_completion_tokens"
    hd = {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "StorytellerCloud/1.4 (+personal use)"}   # some services refuse requests with no User-Agent
    if p.get("key"):
        hd["Authorization"] = "Bearer " + p["key"]
    try:
        with urllib.request.urlopen(urllib.request.Request(p["url"], data=body, headers=hd), timeout=int(p.get("timeout", 90))) as r:
            text = json.loads(r.read())["choices"][0]["message"]["content"]
    except urllib.error.HTTPError as e:
        try:
            detail = e.read(300).decode("utf-8", "replace").replace("\n", " ")
        except Exception:
            detail = ""
        raise ProviderFail(f"HTTP {e.code} {detail}".strip(), 300 if e.code == 429 else 60)
    except (OSError, ValueError, KeyError, IndexError, TypeError) as e:
        raise ProviderFail("no usable reply (" + type(e).__name__ + ": " + str(e)[:120] + ")", 60)
    if not str(text).strip():
        raise ProviderFail("empty reply", 60)
    return str(text)


def provider_generate(prompt, max_tokens, ctx=None):
    """Returns (text, info). Tries providers in order, skipping any in a cool-down, and falls through on failure or refusal."""
    chain = CFG.get("providers") or []
    if not chain:
        if CFG["provider"] == "mock" or not CFG.get("provider_url"):
            return "[mock] " + prompt[:80], {"provider": "mock", "switched": False, "tried": []}
        chain = [{"name": "default", "url": CFG["provider_url"], "key": CFG["provider_key"], "model": CFG["provider_model"]}]
    t = time.time()
    ready = [p for p in chain if HEALTH.get(p["name"], {}).get("until", 0) <= t]
    order = ready + sorted([p for p in chain if p not in ready], key=lambda p: HEALTH[p["name"]]["until"])[:1]   # all cooling: try the soonest
    tried = []
    for p in order:
        try:
            text = _call(p, build_messages(ctx, prompt, p.get("max_chars", 12000)), max_tokens)
            if len(text) < 220 and REFUSAL.match(text.strip()):
                raise ProviderFail("declined the request", 0)
            HEALTH.pop(p["name"], None)
            return text, {"provider": p["name"], "switched": p is not chain[0], "tried": tried}
        except ProviderFail as e:
            if e.cool:
                h = HEALTH.setdefault(p["name"], {"fails": 0})
                h["fails"] += 1
                h["until"] = time.time() + min(3600, e.cool * 2 ** (h["fails"] - 1))
            tried.append({"name": p["name"], "error": str(e)})
            print(f"[provider failed] {p['name']}: {e}", flush=True)       # shows in the host's logs; never includes story text or keys
    why = "; ".join(f"{t['name']}: {t['error'][:160]}" for t in tried)
    raise Err(503, "Every AI provider is busy or unavailable right now. Try again in a few minutes. Details: " + (why or "none were ready"))


def load_providers(path):
    """Reads providers.json. A key written as "env:NAME" is read from that environment variable, and {ENV_NAME} inside a url is
    replaced the same way. Providers whose key or url parts are missing are skipped, so you only need keys for the ones you want."""
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    out = []
    for p in raw if isinstance(raw, list) else []:
        if not isinstance(p, dict) or not p.get("name") or not p.get("url"):
            continue
        p = dict(p)
        k = str(p.get("key", ""))
        if k.startswith("env:"):
            k = os.environ.get(k[4:], "")
        if not k or k.startswith("PUT-"):
            continue
        p["key"] = k
        m = str(p.get("model", ""))
        if m.startswith("env:"):
            m = os.environ.get(m[4:], "")
            if not m:
                continue
            p["model"] = m
        missing = [m for m in re.findall(r"\{(\w+)\}", p["url"]) if not os.environ.get(m)]
        if missing:
            continue
        p["url"] = re.sub(r"\{(\w+)\}", lambda m: os.environ[m.group(1)], p["url"])
        out.append(p)
    return out


def provider_status():
    t = time.time()
    chain = CFG.get("providers") or [{"name": "mock"}]
    return [{"name": p["name"], "available": HEALTH.get(p["name"], {}).get("until", 0) <= t,
             "retry_in_s": max(0, int(HEALTH.get(p["name"], {}).get("until", 0) - t))} for p in chain]


# ---------------------------------------------------------------- API
def api(method, path, body, token, raw=b"", headers=None):
    with LOCK:
        db = _load()
        out = _route(db, method, path, body, token, raw, headers or {})
        _save(db)
        return out


def _route(db, method, path, body, token, raw, headers):
    if method == "POST" and path == "/v1/signup":
        email = str(body.get("email", "")).strip().lower()
        pw = str(body.get("password", ""))
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(pw) < 10:
            raise Err(400, "Use a real email and a password of at least 10 characters.")
        if not body.get("accept_terms"):
            raise Err(400, "Please accept the terms and privacy policy.")
        if any(u["email"] == email for u in db["users"].values()):
            raise Err(409, "That email already has an account.")
        uid = secrets.token_hex(5)
        db["users"][uid] = {"id": uid, "email": email, "pw": _hash(pw), "plan": "free", "adult": False, "created": time.time(), "usage": {"month": _month(), "generations": 0}, "terms_at": time.time()}
        return {"token": _issue(db, uid), "plan": "free"}
    if method == "POST" and path == "/v1/login":
        u = next((x for x in db["users"].values() if x["email"] == str(body.get("email", "")).strip().lower()), None)
        if not u or not _check(str(body.get("password", "")), u["pw"]):
            raise Err(401, "Wrong email or password.")
        return {"token": _issue(db, u["id"]), "plan": u["plan"]}
    if method == "POST" and path == "/v1/billing/webhook":     # signed by the payment processor, no user token
        sig = headers.get("x-signature", "")
        want = hmac.new(CFG["webhook_secret"].encode(), raw, hashlib.sha256).hexdigest()
        if not CFG["webhook_secret"] or not hmac.compare_digest(sig, want):
            raise Err(401, "Bad signature.")
        u = db["users"].get(str(body.get("user_id")))
        if not u or body.get("plan") not in PLANS:
            raise Err(400, "Unknown user or plan.")
        u["plan"] = body["plan"]
        return {"ok": True}
    u = _user(db, token)
    _rate(u)
    if method == "GET" and path == "/v1/me":
        use = _usage(u)
        pl = PLANS[u["plan"]]
        return {"email": u["email"], "plan": u["plan"], "adult": u["adult"], "generations_used": use["generations"], "generations_limit": pl["generations"],
                "storage_used_mb": round(_storage_bytes(u) / 2**20, 2), "storage_limit_mb": pl["storage_mb"]}
    if method == "POST" and path == "/v1/age":
        if body.get("confirm_18_plus") is True:
            u["adult"] = True
            return {"adult": True}
        raise Err(400, "Confirm that you are 18 or older to turn on adult content.")
    if method == "POST" and path == "/v1/generate":
        use = _usage(u)
        pl = PLANS[u["plan"]]
        if use["generations"] >= pl["generations"]:
            raise Err(402, "You've used this month's generations. Upgrade your plan to continue.")
        prompt = str(body.get("prompt", ""))[:20000]
        if not prompt.strip():
            raise Err(400, "Nothing to generate.")
        if body.get("adult") and not u["adult"]:
            raise Err(403, "Adult content needs the 18+ confirmation first.")
        text, info = provider_generate(prompt, min(int(body.get("max_tokens", 600) or 600), 2000), body.get("context"))
        use["generations"] += 1
        return {"text": text, "remaining": pl["generations"] - use["generations"], "provider": info["provider"], "switched": info["switched"], "tried": info["tried"]}
    if method == "GET" and path == "/v1/providers":
        return {"providers": provider_status()}
    if path.startswith("/v1/blob/"):
        name = path[len("/v1/blob/"):]
        if not re.fullmatch(r"[\w.\-]{1,80}", name):
            raise Err(400, "Bad name.")
        d, f = _blob_dir(u), os.path.join(_blob_dir(u), name)
        if method == "PUT":
            if _storage_bytes(u) + len(raw) > PLANS[u["plan"]]["storage_mb"] * 2**20:
                raise Err(413, "Storage is full for your plan.")
            os.makedirs(d, exist_ok=True)
            with open(f, "wb") as fh:
                fh.write(raw)
            return {"ok": True, "bytes": len(raw)}
        if method == "GET":
            if not os.path.exists(f):
                raise Err(404, "Not found.")
            return {"_raw": open(f, "rb").read()}
    if method == "GET" and path == "/v1/blobs":
        d = _blob_dir(u)
        return {"files": sorted(os.listdir(d)) if os.path.isdir(d) else []}
    if method == "GET" and path == "/v1/export":
        d = _blob_dir(u)
        blobs = {n: base64.b64encode(open(os.path.join(d, n), "rb").read()).decode() for n in (os.listdir(d) if os.path.isdir(d) else [])}
        return {"account": {k: u[k] for k in ("email", "plan", "adult", "created", "terms_at")}, "usage": u["usage"], "blobs": blobs}
    if method == "POST" and path == "/v1/delete-account":
        if body.get("confirm") != u["email"]:
            raise Err(400, "Type your email in 'confirm' to delete the account.")
        import shutil
        shutil.rmtree(_blob_dir(u), ignore_errors=True)
        db["tokens"] = {k: v for k, v in db["tokens"].items() if v != u["id"]}
        del db["users"][u["id"]]
        return {"deleted": True}
    raise Err(404, "No such endpoint.")


def _issue(db, uid):
    t = secrets.token_urlsafe(32)
    db["tokens"][hashlib.sha256(t.encode()).hexdigest()] = uid
    return t


class H(BaseHTTPRequestHandler):
    server_version = "StorytellerCloud"
    timeout = 60

    def log_message(self, *a):
        pass

    def _cors(self):
        o = self.headers.get("Origin", "")
        if o and o in CFG["origins"]:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")

    def _send(self, code, obj=None, raw=None):
        data = raw if raw is not None else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/octet-stream" if raw is not None else "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _do(self, method):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n < 0 or n > MAX_BODY:
                raise Err(413, "Too large.")
            raw = self.rfile.read(n) if n else b""
            body = {}
            if raw and "json" in (self.headers.get("Content-Type") or ""):
                try:
                    body = json.loads(raw)
                except ValueError:
                    raise Err(400, "Bad JSON.")
                if not isinstance(body, dict):
                    raise Err(400, "Bad JSON.")
            tok = (self.headers.get("Authorization") or "").removeprefix("Bearer ").strip()
            out = api(method, self.path.split("?")[0], body, tok, raw, {k.lower(): v for k, v in self.headers.items()})
            if "_raw" in out:
                return self._send(200, raw=out["_raw"])
            self._send(200, out)
        except Err as e:
            self._send(e.code, {"error": e.msg})
        except Exception:
            self._send(500, {"error": "Something went wrong on the server."})

    def do_GET(self):
        self._do("GET")

    def do_POST(self):
        self._do("POST")

    def do_PUT(self):
        self._do("PUT")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 on a hosting service")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8780)))
    ap.add_argument("--data", default="./cloud_data")
    ap.add_argument("--origin", action="append", default=[], help="allowed Pocket origin, e.g. https://you.github.io")
    ap.add_argument("--provider", default="mock", choices=["mock", "openai"])
    ap.add_argument("--providers", help="path to providers.json (ordered list; enables automatic failover)")
    a = ap.parse_args()
    CFG.update(data=a.data, origins=a.origin, provider=a.provider, webhook_secret=os.environ.get("ST_WEBHOOK_SECRET", ""),
               provider_url=os.environ.get("ST_PROVIDER_URL", ""), provider_key=os.environ.get("ST_PROVIDER_KEY", ""), provider_model=os.environ.get("ST_PROVIDER_MODEL", ""))
    pt = os.environ.get("ST_PERSONAL_TOKEN", "")
    if pt and len(pt) < 24:
        raise SystemExit("ST_PERSONAL_TOKEN must be at least 24 characters (use a long random string).")
    CFG["personal_token"] = pt
    if a.providers:
        CFG["providers"] = load_providers(a.providers)
        print("AI providers in order:", ", ".join(p["name"] for p in CFG["providers"]) or "none (add keys; using the mock)")
    print(f"Storyteller Cloud (reference) on http://{a.host}:{a.port}  (put HTTPS in front before real use)")
    ThreadingHTTPServer((a.host, a.port), H).serve_forever()


if __name__ == "__main__":
    main()

"""Serveur Maison : fichiers statiques et comptes persistants SQLite."""
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DB = Path(os.environ.get("MAISON_DB", str(ROOT / "maison.sqlite3")))
PUBLIC_ORIGIN = os.environ.get("MAISON_ORIGIN", "").rstrip("/")
SECURE = os.environ.get("MAISON_SECURE_COOKIE", "0") == "1"
FILES = {"index.html", "style.css", "app.js", "manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png", "config.js", "supabase-adapter.js"}
ATTEMPTS = {}

def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db

def init_db():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
          password BLOB NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id)
        );
        """)

def password_hash(password, salt):
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)

def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()

def validate_data(data):
    if not isinstance(data, dict):
        return False
    if not isinstance(data.get("name"), str) or len(data["name"]) > 35:
        return False
    if not isinstance(data.get("notes"), str) or len(data["notes"]) > 100000:
        return False
    city = data.get("city")
    if not isinstance(city, dict) or not isinstance(city.get("name"), str):
        return False
    if not isinstance(city.get("lat"), (float, int)) or not -90 <= city["lat"] <= 90:
        return False
    if not isinstance(city.get("lon"), (float, int)) or not -180 <= city["lon"] <= 180:
        return False
    events = data.get("events")
    if not isinstance(events, list) or len(events) > 5000:
        return False
    for event in events:
        if not isinstance(event, dict):
            return False
        if not all(isinstance(event.get(k), str) for k in ("id", "title", "date", "start", "end", "color")):
            return False
        if len(event["title"]) > 100 or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", event["date"]):
            return False
        if not all(re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", event[k]) for k in ("start", "end")):
            return False
        if event["end"] <= event["start"] or event["color"] not in ("violet", "blue", "green", "amber", "rose"):
            return False
        if not isinstance(event.get("done"), bool):
            return False
    return True

class Handler(BaseHTTPRequestHandler):
    server_version = "Maison"
    def log_message(self, fmt, *args):
        # Ne pas journaliser les identifiants ou les corps des requêtes.
        pass

    def send(self, code, body, content_type="application/json; charset=utf-8", cookie=None):
        raw = json.dumps(body, ensure_ascii=False).encode() if content_type.startswith("application/json") else body
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(raw)

    def cookie(self, token, age=315360000):
        return f"maison_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}" + ("; Secure" if SECURE else "")

    def current(self, db):
        try:
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
            token = cookies["maison_session"].value
        except (KeyError, ValueError):
            return None
        return db.execute("SELECT users.* FROM users JOIN sessions ON users.id=sessions.user_id WHERE sessions.token=?", (token_hash(token),)).fetchone()

    def session_result(self, row):
        return {"id": row["id"], "email": row["email"], "data": json.loads(row["data"]), "version": row["version"]}

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/session":
            with connect() as db:
                row = self.current(db)
                self.send(200, self.session_result(row) if row else {"authenticated": False})
            return
        name = "index.html" if path == "/" else path.lstrip("/")
        if name not in FILES:
            self.send(404, {"error": "Introuvable"}); return
        content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
        self.send(200, (ROOT / name).read_bytes(), content_type)

    def do_POST(self):
        path = urlsplit(self.path).path
        if not path.startswith("/api/"):
            self.send(404, {"error": "Introuvable"}); return
        origin = self.headers.get("Origin", "")
        expected = PUBLIC_ORIGIN or ("http://" + self.headers.get("Host", ""))
        if not origin or origin != expected:
            self.send(403, {"error": "Origine refusée"}); return
        if self.headers.get_content_type() != "application/json":
            self.send(415, {"error": "Format invalide"}); return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 2_000_000:
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError()
        except (ValueError, UnicodeError):
            self.send(400, {"error": "Requête invalide"}); return
        if path in ("/api/login", "/api/register"):
            ip = self.client_address[0]
            now = time.time()
            attempts = [t for t in ATTEMPTS.get(ip, []) if now-t < 300]
            if len(attempts) >= 20:
                self.send(429, {"error": "Trop de tentatives. Réessayez dans cinq minutes."}); return
            ATTEMPTS[ip] = attempts + [now]
            email = str(body.get("email", "")).strip().lower()
            password = body.get("password", "")
            if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254 or not isinstance(password, str) or not 8 <= len(password) <= 128:
                self.send(400, {"error": "Adresse invalide ou mot de passe de moins de 8 caractères."}); return
            with connect() as db:
                if path == "/api/register":
                    data = body.get("data")
                    if not validate_data(data):
                        self.send(400, {"error": "Données de profil invalides."}); return
                    salt, user_id = secrets.token_bytes(16), secrets.token_hex(16)
                    try:
                        db.execute("INSERT INTO users(id,email,salt,password,data) VALUES(?,?,?,?,?)",
                                   (user_id,email,salt,password_hash(password,salt),json.dumps(data)))
                    except sqlite3.IntegrityError:
                        self.send(409, {"error": "Ce compte existe déjà."}); return
                else:
                    row = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
                    if not row or not hmac.compare_digest(password_hash(password, row["salt"]), row["password"]):
                        self.send(401, {"error": "Identifiants incorrects."}); return
                    user_id = row["id"]
                token = secrets.token_urlsafe(32)
                db.execute("INSERT INTO sessions(token,user_id) VALUES(?,?)", (token_hash(token), user_id))
                row = db.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
                result = self.session_result(row)
            self.send(200, result, cookie=self.cookie(token)); return
        with connect() as db:
            row = self.current(db)
            if not row:
                self.send(401, {"error": "Connexion requise."}); return
            if path == "/api/logout":
                token = SimpleCookie(self.headers.get("Cookie", ""))["maison_session"].value
                db.execute("DELETE FROM sessions WHERE token=?", (token_hash(token),))
                self.send(200, {"ok": True}, cookie=self.cookie("", 0)); return
            if path == "/api/data":
                data, version = body.get("data"), body.get("version")
                if not validate_data(data) or type(version) is not int:
                    self.send(400, {"error": "Données invalides."}); return
                cursor = db.execute("UPDATE users SET data=?,version=version+1 WHERE id=? AND version=?",
                                    (json.dumps(data),row["id"],version))
                if cursor.rowcount != 1:
                    self.send(409, {"error": "Une version plus récente existe sur un autre appareil."}); return
                self.send(200, {"version": version+1}); return
        self.send(404, {"error": "Introuvable"})

if __name__ == "__main__":
    init_db()
    host = os.environ.get("MAISON_HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    print(f"Maison écoute sur http://{host}:{port}", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()

"""GridGuard Mesh architecture demo. All device and integration activity is simulated."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
DB_PATH = ROOT / "data" / "gridguard-demo.sqlite3"
DEMO_KEY = b"gridguard-local-demo-key-change-for-production"
LOCK = threading.RLock()

ASSET_SEED = [
    ("GG-EV-014", "EV charger", "OCPP", "Feeder North", 11.0, 0.0, 5.0, 0.0, 0.0),
    ("GG-EV-027", "EV charger", "OCPP", "Feeder North", 7.4, 0.0, 3.0, 2.1, 0.0),
    ("GG-EV-031", "EV charger", "OCPP", "Feeder West", 11.0, 0.0, 5.0, 4.2, 0.0),
    ("GG-HP-022", "heat pump", "Vendor API", "Feeder North", 6.0, 0.0, 2.0, 2.0, 0.0),
    ("GG-HP-039", "heat pump", "Vendor API", "Feeder East", 4.0, 0.0, 1.5, 1.0, 0.0),
    ("GG-PV-118", "rooftop PV", "SunSpec Modbus", "Feeder West", 10.0, 0.0, 3.0, 8.0, 0.0),
    ("GG-PV-126", "rooftop PV", "SunSpec Modbus", "Feeder East", 8.0, 0.0, 2.5, 5.5, 0.0),
    ("GG-BAT-044", "home battery", "Proprietary API", "Feeder West", 5.0, -5.0, 2.0, 1.0, 0.0),
    ("GG-HEMS-008", "HEMS", "Vendor API", "Feeder East", 12.0, 0.0, 4.0, 3.0, 0.0),
]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def connect() -> sqlite3.Connection:
    con = sqlite3.connect(DB_PATH, timeout=5)
    con.row_factory = sqlite3.Row
    return con


@contextmanager
def database():
    con = connect()
    try:
        with con:
            yield con
    finally:
        con.close()


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with database() as con:
        con.executescript("""
            CREATE TABLE IF NOT EXISTS assets (
                asset_id TEXT PRIMARY KEY, kind TEXT NOT NULL, protocol TEXT NOT NULL,
                feeder TEXT NOT NULL, rated_kw REAL NOT NULL, min_kw REAL NOT NULL,
                ramp_kw_min REAL NOT NULL, current_kw REAL NOT NULL, safe_kw REAL NOT NULL,
                online INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS control_audit (
                id TEXT PRIMARY KEY, asset_id TEXT NOT NULL, source TEXT NOT NULL,
                requested_kw REAL NOT NULL, accepted INTEGER NOT NULL, reason TEXT NOT NULL,
                safe_state INTEGER NOT NULL, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS anomaly_flags (
                id TEXT PRIMARY KEY, pseudonym TEXT NOT NULL, feeder TEXT NOT NULL,
                flag_type TEXT NOT NULL, severity TEXT NOT NULL, created_at TEXT NOT NULL,
                created_epoch REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS incidents (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, feeder TEXT NOT NULL,
                severity TEXT NOT NULL, device_count INTEGER NOT NULL, flag_count INTEGER NOT NULL,
                status TEXT NOT NULL, created_at TEXT NOT NULL, reviewed_at TEXT
            );
            CREATE TABLE IF NOT EXISTS registrations (
                id TEXT PRIMARY KEY, customer_alias TEXT NOT NULL, feeder TEXT NOT NULL,
                incentive_opt_in INTEGER NOT NULL, created_at TEXT NOT NULL
            );
        """)
        if con.execute("SELECT COUNT(*) FROM assets").fetchone()[0] == 0:
            con.executemany(
                "INSERT INTO assets(asset_id,kind,protocol,feeder,rated_kw,min_kw,ramp_kw_min,current_kw,safe_kw) VALUES(?,?,?,?,?,?,?,?,?)",
                ASSET_SEED,
            )


def pseudonym(asset_id: str) -> str:
    digest = hmac.new(DEMO_KEY, asset_id.encode(), hashlib.sha256).hexdigest()[:6].upper()
    return f"node-{digest}"


def signed_payload(payload: dict, key: bytes = DEMO_KEY) -> str:
    packed = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    return hmac.new(key, packed, hashlib.sha256).hexdigest()


def verify(payload: dict, signature: str) -> bool:
    return hmac.compare_digest(signed_payload(payload), signature)


def create_flag(con: sqlite3.Connection, asset, flag_type: str, severity: str = "high") -> None:
    ts = now_iso()
    con.execute(
        "INSERT INTO anomaly_flags VALUES(?,?,?,?,?,?,?)",
        (str(uuid.uuid4()), pseudonym(asset["asset_id"]), asset["feeder"], flag_type, severity, ts, time.time()),
    )


def correlate(con: sqlite3.Connection, feeder: str) -> dict | None:
    """Rule based regional correlation; emits incidents for 3+ distinct nodes in 120s."""
    cutoff = time.time() - 120
    flags = con.execute(
        "SELECT * FROM anomaly_flags WHERE feeder=? AND created_epoch>=? ORDER BY created_epoch DESC",
        (feeder, cutoff),
    ).fetchall()
    distinct = {row["pseudonym"] for row in flags}
    if len(distinct) < 3:
        return None
    existing = con.execute(
        "SELECT * FROM incidents WHERE feeder=? AND status='open' AND created_at >= ? ORDER BY created_at DESC LIMIT 1",
        (feeder, datetime.fromtimestamp(cutoff, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")),
    ).fetchone()
    if existing:
        con.execute("UPDATE incidents SET device_count=?,flag_count=? WHERE id=?", (len(distinct), len(flags), existing["id"]))
        return dict(con.execute("SELECT * FROM incidents WHERE id=?", (existing["id"],)).fetchone())
    incident = {
        "id": str(uuid.uuid4())[:8].upper(),
        "title": "Coordinated command anomalies detected",
        "feeder": feeder,
        "severity": "critical" if len(distinct) >= 5 else "high",
        "device_count": len(distinct),
        "flag_count": len(flags),
        "status": "open",
        "created_at": now_iso(),
        "reviewed_at": None,
    }
    con.execute("INSERT INTO incidents VALUES(?,?,?,?,?,?,?,?,?)", tuple(incident.values()))
    return incident


def public_asset(row: sqlite3.Row) -> dict:
    return {
        "id": pseudonym(row["asset_id"]), "kind": row["kind"], "protocol": row["protocol"],
        "feeder": row["feeder"],
        "online": bool(row["online"]), "pseudonym": pseudonym(row["asset_id"]),
    }


def rows_as_dicts(rows) -> list[dict]:
    return [dict(row) for row in rows]


def api_status() -> dict:
    with database() as con:
        assets = con.execute("SELECT COUNT(*) n, SUM(online) online FROM assets").fetchone()
        open_incidents = con.execute("SELECT COUNT(*) FROM incidents WHERE status='open'").fetchone()[0]
        flags = con.execute("SELECT COUNT(*) FROM anomaly_flags WHERE created_epoch>=?", (time.time() - 86400,)).fetchone()[0]
        reviewed = con.execute("SELECT COUNT(*) FROM incidents WHERE status!='open'").fetchone()[0]
    return {"assets": assets["n"], "online": assets["online"] or 0, "flags_24h": flags,
            "open_incidents": open_incidents, "reviewed_incidents": reviewed,
            "system": "operational", "environment": "simulation"}


def api_assets() -> list[dict]:
    with database() as con:
        return [public_asset(row) for row in con.execute("SELECT * FROM assets ORDER BY feeder,kind")]


def api_events(limit: int = 30) -> list[dict]:
    with database() as con:
        return rows_as_dicts(con.execute("SELECT id, pseudonym, feeder, flag_type, severity, created_at FROM anomaly_flags ORDER BY created_epoch DESC LIMIT ?", (limit,)))


def api_incidents() -> list[dict]:
    with database() as con:
        return rows_as_dicts(con.execute("SELECT * FROM incidents ORDER BY created_at DESC LIMIT 30"))


def api_audit() -> list[dict]:
    # Keep household identifiers and setpoints at the edge; the console receives decisions only.
    with database() as con:
        rows = con.execute("SELECT id,asset_id,accepted,reason,safe_state,created_at FROM control_audit ORDER BY created_at DESC LIMIT 20").fetchall()
    return [{"id": row["id"], "asset_id": pseudonym(row["asset_id"]), "accepted": bool(row["accepted"]),
             "reason": row["reason"], "safe_state": bool(row["safe_state"]), "created_at": row["created_at"]} for row in rows]


def simulate_command(body: dict) -> dict:
    scenario = body.get("scenario", "normal")
    with LOCK, database() as con:
        assets = con.execute("SELECT * FROM assets ORDER BY asset_id").fetchall()
        if scenario == "coordinated":
            results = []
            # Independent edge gateways reject the same signed-but-out-of-envelope action.
            feeder = sorted({asset["feeder"] for asset in assets})[0]
            attack_assets = [asset for asset in assets if asset["feeder"] == feeder]
            for asset in attack_assets:
                requested = round(asset["rated_kw"] + 3.0, 2)
                payload = {"asset": asset["asset_id"], "source": "aggregator-demo", "target_kw": requested}
                signature = signed_payload(payload)
                accepted, reason = verify(payload, signature) and asset["min_kw"] <= requested <= asset["rated_kw"], ""
                if not accepted:
                    reason = "Envelope limit exceeded"
                    create_flag(con, asset, "envelope_violation", "critical")
                    con.execute("UPDATE assets SET current_kw=safe_kw WHERE asset_id=?", (asset["asset_id"],))
                con.execute("INSERT INTO control_audit VALUES(?,?,?,?,?,?,?,?)", (str(uuid.uuid4()), asset["asset_id"], "aggregator-demo", requested, int(accepted), reason or "Within operating envelope", int(not accepted), now_iso()))
                results.append({"asset": pseudonym(asset["asset_id"]), "accepted": accepted, "reason": reason or "Within operating envelope"})
            incident = correlate(con, feeder)
            return {"scenario": scenario, "accepted": False, "safe_state": True, "reason": "Coordinated boundary violations were blocked locally.", "results": results, "incident": incident}

        requested_id = body.get("asset_id")
        asset = next((row for row in assets if pseudonym(row["asset_id"]) == requested_id), assets[0])
        if scenario == "unsafe":
            target = asset["rated_kw"] + 4.0
        elif scenario == "rapid-ramp":
            target = asset["current_kw"] + asset["ramp_kw_min"] + 0.5
        else:
            suggested = asset["current_kw"] + min(asset["ramp_kw_min"], 1.0)
            target = float(body.get("target_kw", min(asset["rated_kw"], suggested)))
        payload = {"asset": asset["asset_id"], "source": "aggregator-demo", "target_kw": round(target, 2)}
        signature = signed_payload(payload, b"untrusted-demo-key") if scenario == "spoofed" else signed_payload(payload)
        trusted_source = scenario != "spoofed"
        signature_ok = trusted_source and verify(payload, signature)
        connected = scenario != "disconnect" and bool(asset["online"])
        in_bounds = asset["min_kw"] <= target <= asset["rated_kw"]
        ramp_ok = abs(target - asset["current_kw"]) <= asset["ramp_kw_min"]
        if not connected:
            accepted, reason, flag = False, "Gateway offline — safe fallback applied", "connectivity_loss"
        elif not signature_ok:
            accepted, reason, flag = False, "Command signature or source check failed", "signature_rejected"
        elif not in_bounds:
            accepted, reason, flag = False, "Rated power envelope exceeded", "envelope_violation"
        elif not ramp_ok:
            accepted, reason, flag = False, "Maximum ramp-rate exceeded", "ramp_rate_violation"
        else:
            accepted, reason, flag = True, "Authorized command within envelope", None
        if not accepted and flag:
            create_flag(con, asset, flag, "critical" if flag == "envelope_violation" else "high")
        if accepted:
            con.execute("UPDATE assets SET current_kw=? WHERE asset_id=?", (target, asset["asset_id"]))
        else:
            con.execute("UPDATE assets SET current_kw=safe_kw WHERE asset_id=?", (asset["asset_id"],))
        con.execute("INSERT INTO control_audit VALUES(?,?,?,?,?,?,?,?)", (
            str(uuid.uuid4()), asset["asset_id"], "aggregator-demo", round(target, 2), int(accepted), reason, int(not accepted), now_iso()))
        incident = correlate(con, asset["feeder"])
        return {"scenario": scenario, "asset": pseudonym(asset["asset_id"]), "accepted": accepted,
                "safe_state": not accepted, "reason": reason, "incident": incident}


class Handler(BaseHTTPRequestHandler):
    server_version = "GridGuardDemo/0.1"

    def log_message(self, fmt, *args):
        # Keep the local prototype console quiet; errors are returned as JSON.
        return

    def send_json(self, payload, status=200):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        length = min(int(self.headers.get("Content-Length", "0")), 16384)
        return json.loads(self.rfile.read(length) or b"{}")

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/status": self.send_json(api_status())
        elif path == "/api/assets": self.send_json(api_assets())
        elif path == "/api/events": self.send_json(api_events())
        elif path == "/api/incidents": self.send_json(api_incidents())
        elif path == "/api/audit": self.send_json(api_audit())
        else:
            self.serve_static(path)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            body = self.read_json()
        except (ValueError, json.JSONDecodeError):
            self.send_json({"error": "Invalid JSON"}, 400); return
        if path == "/api/commands/simulate":
            self.send_json(simulate_command(body)); return
        if path == "/api/registration":
            alias = str(body.get("alias", "Customer"))[:48].strip() or "Customer"
            feeder = str(body.get("feeder", "Feeder North"))[:40]
            with database() as con:
                con.execute("INSERT INTO registrations VALUES(?,?,?,?,?)", (str(uuid.uuid4())[:8].upper(), alias, feeder, int(bool(body.get("incentive_opt_in"))), now_iso()))
                count = con.execute("SELECT COUNT(*) FROM registrations").fetchone()[0]
            self.send_json({"registered": True, "households": count, "message": "Demo registration saved."}, 201); return
        if path.startswith("/api/incidents/") and path.endswith("/review"):
            incident_id = unquote(path.split("/")[-2])
            decision = body.get("decision")
            if decision not in ("confirmed", "dismissed"):
                self.send_json({"error": "Decision must be confirmed or dismissed."}, 400); return
            with database() as con:
                cur = con.execute("UPDATE incidents SET status=?, reviewed_at=? WHERE id=? AND status='open'", (decision, now_iso(), incident_id))
                if cur.rowcount == 0:
                    self.send_json({"error": "Open incident not found."}, 404); return
            self.send_json({"reviewed": True, "status": decision}); return
        self.send_json({"error": "Not found"}, 404)

    def serve_static(self, path):
        if path in ("", "/"): path = "/index.html"
        candidate = (WEB / path.lstrip("/")).resolve()
        if WEB.resolve() not in candidate.parents and candidate != WEB.resolve():
            self.send_json({"error": "Not found"}, 404); return
        if not candidate.is_file():
            self.send_json({"error": "Not found"}, 404); return
        content_type = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}.get(candidate.suffix, "application/octet-stream")
        raw = candidate.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(raw)


if __name__ == "__main__":
    init_db()
    host = os.environ.get("GRIDGUARD_HOST", "127.0.0.1")
    port = int(os.environ.get("GRIDGUARD_PORT", "8000"))
    print(f"GridGuard Mesh demo running at http://{host}:{port} (simulation only)")
    ThreadingHTTPServer((host, port), Handler).serve_forever()


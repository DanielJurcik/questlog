"""End-to-end smoke test of the protocol the integration relies on, using only the standard library.

Runs against a live QuestLog server seeded with `npm run seed -w backend`:
    python3 home-assistant/tests/smoke_live.py http://127.0.0.1:8080
It creates an API token, opens the live stream, completes a task on behalf of Milo, and checks
that the gamification events arrive on the stream in the shape the integration expects.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import sys
import threading
import urllib.request

_spec = importlib.util.spec_from_file_location("questlog_logic", Path(__file__).parents[2] / "custom_components/questlog/logic.py")
logic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(logic)

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8080").rstrip("/")


def call(method: str, path: str, token: str | None = None, body: object = None):
    req = urllib.request.Request(f"{BASE}/api{path}", method=method)
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, data, timeout=10) as resp:
        raw = resp.read()
        return json.loads(raw) if raw else None


# Demo credentials come from backend/scripts/seed.ts (local development only).
session = call("POST", "/auth/login", body={"email": "dana@questlog.test", "password": "questlog-demo"})
token = call("POST", "/tokens", session["accessToken"], {"name": "smoke test"})["token"]
assert token.startswith("ql_"), token

me = call("GET", "/auth/me", token)
household = call("GET", "/gamification/household", token)
milo = logic.find_member(household["members"], "milo")
assert milo, "seeded member Milo not found"
print(f"token ok: household {me['activeHouseholdId'][:8]}…, members {[m['name'] for m in household['members']]}")

received: list[dict] = []
connected = threading.Event()
done = threading.Event()


def listen():
    req = urllib.request.Request(f"{BASE}/api/stream", headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        connected.set()
        parser = logic.SseParser()
        for raw in resp:
            event = parser.feed(raw.decode())
            if event:
                received.append(event)
                if event.get("type") == "xp_gained":
                    done.set()
                    return


threading.Thread(target=listen, daemon=True).start()
assert connected.wait(5), "stream did not connect"

task = call("POST", "/tasks", token, {"title": "Smoke test chore", "effort": "M", "tags": ["chores"]})
result = call("POST", f"/tasks/{task['id']}/complete", token, {"userId": milo["userId"]})
assert result["completedBy"] == milo["userId"], "completion not credited to Milo"
assert done.wait(5), f"no xp_gained on stream, got {[e.get('type') for e in received]}"

types = [e["type"] for e in received]
print("stream events:", types)
assert "tasks_changed" in types and "task_completed" in types
game = [e for e in received if e["type"] == "task_completed"][0]
data = logic.event_data(game, {m["userId"]: m for m in household["members"]}, me["activeHouseholdId"])
assert data["member"] == "Milo" and data["title"] == "Smoke test chore", data
print("bus event data:", {k: v for k, v in data.items() if k != "household_id"})

backfill = call("GET", f"/gamification/events?after={game['seq'] - 1}&limit=500", token)
assert backfill[0]["seq"] == game["seq"], "backfill cursor mismatch"

after = logic.find_member(call("GET", "/gamification/household", token)["members"], "milo")
print(f"Milo: {milo['xp']} → {after['xp']} XP, completed today {after['completedToday']}, level {after['level']}")
assert after["xp"] > milo["xp"]
print("OK")

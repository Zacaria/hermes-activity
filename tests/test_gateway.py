"""The menu against a real gateway serving two profiles that hold a chat with the same id."""

import json
import shutil
import sqlite3
import subprocess
from pathlib import Path

import pytest
from test_api import load

hermes = pytest.importorskip(
    "tests.gateway.test_multiplex_cold_profile_sidebar_mutation", reason="needs a Hermes checkout"
)


def node_has_websocket():
    """gateway_client.mjs uses the global WebSocket, which Node provides from version 22."""
    node = shutil.which("node")
    if not node:
        return False
    try:
        done = subprocess.run(
            [node, "-e", "process.exit(typeof WebSocket === 'function' ? 0 : 1)"],
            capture_output=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return done.returncode == 0


pytestmark = pytest.mark.skipif(not node_has_websocket(), reason="needs node 22 or later (global WebSocket)")


def test_actions_reach_the_owner_and_spare_its_namesake(tmp_path, monkeypatch):
    from types import SimpleNamespace

    from hermes_cli.gateway_client import _session_ticket

    with hermes.multiplex_daemon(tmp_path, ("beta",)) as (home, _, env):
        root = Path(hermes.__file__).resolve().parents[2]
        ends = {name: hermes.desktop_ensure(env, root, name) for name in ("default", "beta")}
        stores = {"default": home / "state.db", "beta": home / "profiles/beta/state.db"}

        def sql(profile, query, *args):
            with sqlite3.connect(stores[profile], timeout=10) as conn:
                return conn.execute(query, args).fetchall()

        for profile in stores:
            for ident in ("same", "gone"):
                sql(
                    profile,
                    "INSERT INTO sessions(id,source,title,started_at,last_activity_at,api_call_count) VALUES (?,'gui',?,strftime('%s','now'),strftime('%s','now'),1)",
                    ident,
                    ident,
                )
                sql(
                    profile,
                    "INSERT INTO messages(session_id,role,content,timestamp) VALUES (?,'user',?,strftime('%s','now'))",
                    ident,
                    f"Hello from {profile}",
                )
        api = load(monkeypatch, home)

        def run(*steps):
            rows = {(r["profile"], r["id"]): r for r in api.activity(all_profiles=True)["conversations"]}
            sockets = {
                n: {
                    "url": e["api_origin"].replace("http:", "ws:") + "/api/ws",
                    "ticket": _session_ticket(Path(e["profile_id"]), SimpleNamespace(**e), purpose="interactive"),
                }
                for n, e in ends.items()
            }
            script = Path(__file__).with_name("gateway_client.mjs")
            payload = {
                "profiles": sockets,
                "steps": [[helper, rows["beta", ident], *args] for helper, ident, *args in steps],
            }
            done = subprocess.run(
                ["node", script], input=json.dumps(payload), capture_output=True, text=True, timeout=120, check=False
            )
            assert done.returncode == 0, done.stderr[-2000:]
            return json.loads(done.stdout)

        def side(ident, **payload):
            return "change", ident, "sidebar", payload

        # One stale row for the whole series: every step after the first also proves the retry.
        *changes, exported, branched = run(
            side("same", title="Renamed"),
            side("same", pinned=True),
            side("same", unread=True),
            side("same", project_membership={"state": "detached"}),
            ("exportChat", "same"),
            ("branch", "same"),
        )
        assert changes == ["ok"] * 4
        assert [m["content"] for m in exported["messages"]] == ["Hello from beta"]
        assert branched[1]["profile"] == "beta" and sql("beta", "SELECT 1 FROM sessions WHERE id=?", branched[0])
        row = "SELECT title, pinned, last_read_at, project_id, COALESCE(archived,0) FROM sessions WHERE id=?"
        assert sql("beta", row, "same") == [("Renamed", 1, 0, "", 0)]
        assert run(side("same", archived=True, pinned=False), ("change", "gone", "delete", {})) == ["ok", "ok"]
        assert sql("beta", row, "same")[0][4] == 1 and not sql("beta", row, "gone")
        assert sql("default", row, "same") == [("same", 0, None, None, 0)]
        assert sql("default", row, "gone") == [("gone", 0, None, None, 0)]
        assert not sql("default", "SELECT 1 FROM sessions WHERE id=?", branched[0])

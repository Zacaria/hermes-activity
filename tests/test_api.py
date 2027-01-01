import importlib.util
import sqlite3
import sys
import time
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NOW = int(time.time())


def db(path, schema):
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.executescript(schema)
    return conn


SESSIONS = """CREATE TABLE sessions (id TEXT, source TEXT, model TEXT, parent_session_id TEXT, started_at REAL, ended_at REAL, title TEXT, input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER, api_call_count INTEGER, last_activity_at REAL, turn_started_at REAL, archived INTEGER, hidden INTEGER, cwd TEXT, project_id TEXT, pinned INTEGER NOT NULL DEFAULT 0, last_read_at REAL, runtime_revision INTEGER NOT NULL DEFAULT 7, runtime_generation INTEGER NOT NULL DEFAULT 2);
CREATE INDEX idx_sessions_effective_activity ON sessions(COALESCE(last_activity_at, started_at));
CREATE INDEX idx_sessions_parent ON sessions(parent_session_id);"""
BOARDS = """CREATE TABLE tasks (id TEXT, title TEXT, assignee TEXT, status TEXT, created_at REAL, started_at REAL, completed_at REAL, session_id TEXT, block_kind TEXT);
CREATE TABLE task_runs (id INTEGER, task_id TEXT, profile TEXT, status TEXT, last_heartbeat_at REAL, started_at REAL);
CREATE TABLE task_events (id INTEGER, task_id TEXT, kind TEXT, payload TEXT, created_at REAL);"""


def session(conn, ident, **kw):
    row = {
        "id": ident,
        "source": "cli",
        "model": "anthropic/claude-test",
        "parent_session_id": None,
        "started_at": NOW - 100,
        "ended_at": None,
        "title": ident,
        "input_tokens": 1,
        "output_tokens": 2,
        "cache_read_tokens": 3,
        "cache_write_tokens": 4,
        "api_call_count": 1,
        "last_activity_at": NOW - 100,
        "turn_started_at": None,
        "archived": 0,
        "hidden": 0,
        "cwd": None,
        "project_id": None,
    }
    row.update(kw)
    conn.execute(
        "INSERT INTO sessions(" + ",".join(row) + ") VALUES (" + ",".join("?" for _ in row) + ")", list(row.values())
    )


def load(monkeypatch, root):
    monkeypatch.setitem(
        sys.modules,
        "hermes_constants",
        types.SimpleNamespace(get_default_hermes_root=lambda **kwargs: root, get_hermes_home=lambda: root),
    )
    spec = importlib.util.spec_from_file_location("activity_api", ROOT / "dashboard/plugin_api.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_plugin_registration_entrypoint():
    sys.modules.setdefault("hermes_sdk", types.SimpleNamespace(Plugin=type("Plugin", (), {})))
    spec = importlib.util.spec_from_file_location("activity_plugin", ROOT / "__init__.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert isinstance(module.plugin, sys.modules["hermes_sdk"].Plugin)


def test_merged_conversations_delegations_and_errors(tmp_path, monkeypatch):
    a = db(tmp_path / "state.db", SESSIONS)
    session(a, "parent", turn_started_at=NOW - 150)
    session(a, "stale", turn_started_at=NOW - 1000, last_activity_at=NOW - 500)
    session(a, "sub", source="subagent", parent_session_id="parent", title="Subagent: recherche")
    for i, extra in enumerate(
        [
            {"source": "cron"},
            {"source": "oneshot"},
            {"source": "tool"},
            {"hidden": 1},
            {"archived": 1},
            {"api_call_count": 0},
        ]
    ):
        session(a, f"excluded{i}", **extra)
    a.commit()
    a.close()
    b = db(tmp_path / "profiles/builder/state.db", SESSIONS)
    session(b, "worker", source="kanban", last_activity_at=NOW - 10)
    b.commit()
    b.close()
    corrupt = tmp_path / "profiles/broken/state.db"
    corrupt.parent.mkdir(parents=True)
    corrupt.write_text("broken")
    board = db(tmp_path / "kanban.db", BOARDS)
    board.executemany(
        "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
        [
            ("card", "Carte", "builder", "running", NOW - 300, NOW - 200, None, "parent", None),
            ("wait", "Question", "builder", "blocked", NOW - 100, None, None, "parent", "needs_input"),
            ("old", "Vieille", "builder", "done", NOW - 100000, None, NOW - 90000, "parent", None),
        ],
    )
    board.execute("INSERT INTO task_runs VALUES (?,?,?,?,?,?)", (1, "card", "builder", "running", NOW - 20, NOW - 200))
    board.execute(
        "INSERT INTO task_events VALUES (?,?,?,?,?)",
        (1, "card", "owner_admitted", '{"session_id":"worker"}', NOW - 100),
    )
    board.commit()
    board.close()
    result = load(monkeypatch, tmp_path).activity(all_profiles=True)
    assert [r["id"] for r in result["conversations"]] == ["worker", "parent", "stale"]
    parent, stale = result["conversations"][1:]
    assert parent["running"] and parent["tokens"] == 10 and not stale["running"]
    assert result["errors"] == ["broken"]
    assert [d.get("card", d.get("id")) for d in parent["delegations"]] == ["wait", "card", "sub"]
    card = parent["delegations"][1]
    assert (card["id"], card["profile"], card["tokens"]) == ("worker", "builder", 10)
    assert parent["delegations"][2]["title"] == "recherche"


def test_running_message_times_and_cap(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        SESSIONS + "\nCREATE TABLE messages (session_id TEXT, timestamp REAL, role TEXT, content TEXT);",
    )
    session(conn, "parent", turn_started_at=NOW - 100, last_activity_at=NOW - 1)
    session(
        conn, "sub", source="subagent", parent_session_id="parent", turn_started_at=NOW - 100, last_activity_at=NOW - 1
    )
    session(conn, "worker", source="kanban", turn_started_at=NOW - 100, last_activity_at=NOW - 1)
    for i in range(102):
        session(conn, f"done{i:03}", last_activity_at=NOW - 1000 - i)
    conn.executemany(
        "INSERT INTO messages (session_id,timestamp) VALUES (?,?)",
        [
            ("parent", NOW - 200),
            ("parent", NOW - 150),
            ("sub", NOW - 160),
            ("worker", NOW - 170),
            ("done000", NOW - 9000),
        ],
    )
    conn.commit()
    conn.close()
    board = db(tmp_path / "kanban.db", BOARDS)
    board.execute(
        "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
        ("card", "Card", "default", "running", NOW - 300, NOW - 250, None, "parent", None),
    )
    board.execute("INSERT INTO task_runs VALUES (?,?,?,?,?,?)", (1, "card", "default", "running", NOW - 2, NOW - 250))
    board.execute(
        "INSERT INTO task_events VALUES (?,?,?,?,?)",
        (1, "card", "owner_admitted", '{"session_id":"worker"}', NOW - 100),
    )
    board.commit()
    board.close()
    result = load(monkeypatch, tmp_path).activity()
    rows = {r["id"]: r for r in result["conversations"]}
    assert result["truncated"] is True and len(rows) == 102
    assert rows["parent"]["updated_at"] == NOW - 150
    assert rows["worker"]["updated_at"] == NOW - 170
    assert rows["done000"]["updated_at"] == NOW - 1000
    assert "done100" not in rows and "done101" not in rows
    assert {d.get("card", d["id"]): d["updated_at"] for d in rows["parent"]["delegations"]} == {
        "sub": NOW - 160,
        "card": NOW - 170,
    }


def test_extra_board_failure_and_missing_worker(tmp_path, monkeypatch):
    conn = db(tmp_path / "state.db", SESSIONS)
    session(conn, "parent", api_call_count=0, turn_started_at=NOW - 30)
    conn.commit()
    conn.close()
    board = db(tmp_path / "kanban/boards/extra/kanban.db", BOARDS)
    board.execute(
        "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
        ("x", "Sans session", "builder", "ready", NOW, None, None, "parent", None),
    )
    board.execute(
        "INSERT INTO task_events VALUES (?,?,?,?,?)", (1, "x", "owner_admitted", '{"session_id":"missing"}', NOW)
    )
    board.commit()
    board.close()
    bad = tmp_path / "kanban/boards/bad/kanban.db"
    bad.parent.mkdir(parents=True)
    bad.write_text("broken")
    ignored = tmp_path / "kanban/boards/_hidden/kanban.db"
    ignored.parent.mkdir(parents=True)
    ignored.write_text("broken")
    result = load(monkeypatch, tmp_path).activity()
    assert result["errors"] == ["bad"]
    assert result["conversations"][0]["running"]
    card = result["conversations"][0]["delegations"][0]
    assert card["id"] is None and card["model"] is None and card["calls"] is None and card["tokens"] is None


def test_kanban_home_moves_boards_but_not_conversations_or_projects(tmp_path, monkeypatch):
    conn = db(tmp_path / "state.db", SESSIONS)
    session(conn, "parent", project_id="project")
    conn.commit()
    conn.close()
    projects = db(
        tmp_path / "projects.db",
        "CREATE TABLE projects(id TEXT,name TEXT,primary_path TEXT,archived INTEGER); CREATE TABLE project_folders(project_id TEXT,path TEXT);",
    )
    projects.execute("INSERT INTO projects VALUES ('project','Demo','/demo',0)")
    projects.commit()
    projects.close()
    shared = tmp_path / "shared"
    for home, card in [(tmp_path, "old"), (shared, "default"), (shared / "kanban/boards/extra", "extra")]:
        board = db(home / "kanban.db", BOARDS)
        board.execute(
            "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
            (card, card, "builder", "running", NOW, None, None, "parent", None),
        )
        board.commit()
        board.close()
    api = load(monkeypatch, tmp_path)
    monkeypatch.setenv("HERMES_KANBAN_HOME", f" {shared} ")
    result = api.activity()
    assert result["errors"] == []
    assert {d["card"] for d in result["conversations"][0]["delegations"]} == {"default", "extra"}
    assert result["projects"][0]["name"] == "Demo"

    monkeypatch.setenv("HERMES_KANBAN_HOME", "  ")
    assert [d["card"] for d in api.activity()["conversations"][0]["delegations"]] == ["old"]


def test_project_resolution_and_broken_database(tmp_path, monkeypatch):
    conn = db(tmp_path / "state.db", SESSIONS)
    session(conn, "explicit", cwd="/repo/sub", project_id="direct")
    session(conn, "workspace", cwd="/workspace/task")
    session(conn, "folder", cwd="/repo/sub/child")
    session(conn, "none", cwd="/repository")
    session(conn, "detached", cwd="/repo/sub", project_id="")
    conn.commit()
    conn.close()
    board = db(tmp_path / "kanban/boards/other/kanban.db", BOARDS)
    board.execute("ALTER TABLE tasks ADD COLUMN workspace_path TEXT")
    board.execute("ALTER TABLE tasks ADD COLUMN project_id TEXT")
    board.execute("INSERT INTO tasks (id,workspace_path,project_id) VALUES ('x','/workspace/task','task')")
    board.commit()
    board.close()
    projects = db(
        tmp_path / "projects.db",
        "CREATE TABLE projects(id TEXT,name TEXT,primary_path TEXT,archived INTEGER); CREATE TABLE project_folders(project_id TEXT,path TEXT);",
    )
    projects.executemany(
        "INSERT INTO projects VALUES (?,?,?,?)",
        [
            ("direct", "Direct", "/direct", 0),
            ("task", "Tâche", "/task", 0),
            ("broad", "Large", "/repo", 0),
            ("narrow", "Précis", "/other", 0),
            ("old", "Archivé", "/repo/sub/child", 1),
        ],
    )
    projects.execute("INSERT INTO project_folders VALUES ('narrow','/repo/sub')")
    projects.commit()
    projects.close()
    api = load(monkeypatch, tmp_path)
    result = api.activity()
    rows = {r["id"]: r for r in result["conversations"]}
    assert {k: r["project"] for k, r in rows.items()} == {
        "explicit": "direct",
        "workspace": "task",
        "folder": "narrow",
        "none": None,
        "detached": None,
    }
    assert rows["explicit"]["created_at"] == NOW - 100 and "cwd" not in rows["explicit"]
    assert {p["id"]: p["name"] for p in result["projects"]} == {"direct": "Direct", "task": "Tâche", "narrow": "Précis"}
    (tmp_path / "projects.db").write_text("broken")
    assert "projects" in api.activity()["errors"]


def test_active_profile_isolation_and_explicit_opt_in(tmp_path, monkeypatch):
    for path, ident in [
        (tmp_path / "state.db", "default-session"),
        (tmp_path / "profiles/builder/state.db", "builder-session"),
        (tmp_path / "profiles/other/state.db", "other-session"),
    ]:
        conn = db(path, SESSIONS)
        session(conn, ident)
        conn.commit()
        conn.close()
    api = load(monkeypatch, tmp_path)
    assert [r["id"] for r in api.activity()["conversations"]] == ["default-session"]
    monkeypatch.setattr(api, "get_hermes_home", lambda: tmp_path / "profiles/builder")
    assert [r["id"] for r in api.activity()["conversations"]] == ["builder-session"]
    assert {r["id"] for r in api.activity(all_profiles=True)["conversations"]} == {
        "default-session",
        "builder-session",
        "other-session",
    }
    assert [r["id"] for r in api.activity()["conversations"]] == ["builder-session"]


def test_rows_carry_what_the_thread_menu_needs(tmp_path, monkeypatch):
    conn = db(tmp_path / "state.db", SESSIONS)
    for ident, watermark in [("unread", 0), ("read", NOW), ("untracked", None)]:
        session(conn, ident, last_read_at=watermark, pinned=int(ident == "read"))
    conn.commit()
    conn.close()
    rows = {r["id"]: r for r in load(monkeypatch, tmp_path).activity()["conversations"]}
    assert {k: r["unread"] for k, r in rows.items()} == {"unread": 1, "read": 0, "untracked": 0}
    assert {k: r["pinned"] for k, r in rows.items()} == {"unread": 0, "read": 1, "untracked": 0}
    assert {(r["revision"], r["generation"]) for r in rows.values()} == {(7, 2)}


def test_last_paragraph_questions_exclude_code_and_urls(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        SESSIONS
        + "\nCREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, timestamp REAL);",
    )
    cases = {
        "signals": "Résumé.\n\nTu valides ? Je lance ensuite.",
        "earlier": "Pourquoi ?\n\nTerminé.",
        "url": "Voir https://example.com/?a=b",
        "inline": "Exemple `why?` fini.",
        "fenced": "Résumé\n\n```python\nwhy?\n```",
        "unclosed": "Résumé\n\n```python\nwhy?",
        "indented": "Résumé\n\n    why?",
        "unicode": "Prêt？ Merci.",
    }
    for ident, content in cases.items():
        session(conn, ident)
        conn.execute(
            "INSERT INTO messages(session_id,role,content,timestamp) VALUES (?, ?, ?, ?)",
            (ident, "assistant", content, NOW),
        )
    conn.commit()
    conn.close()
    rows = {r["id"]: r["question"] for r in load(monkeypatch, tmp_path).activity()["conversations"]}
    assert rows == {
        "signals": True,
        "earlier": False,
        "url": False,
        "inline": False,
        "fenced": False,
        "unclosed": False,
        "indented": False,
        "unicode": True,
    }


@pytest.mark.parametrize(
    ("content", "expected"),
    [
        ("1. Build done.\n\n    Should I deploy it now?", True),
        ("- Options:\n    - keep the old one?\n    - replace it?", True),
        ("```sh\nls\n````\n\nShould I deploy?", True),
        ("~~~sh\r\nls\r\n~~~~  \r\nReady？", True),
        ("````\n```\nwhy?\n````", False),
        ("~~~\n```\nwhy?\n~~~", False),
        ("~~~\n~~~ ~\nwhy?\n~~~", False),
        ("Ready?\n~~~\nls\n~~~\nAlready done.", False),
        ("-     why?", False),
        ("- Example:\n\n      why?", False),
        ("- Example:\n\n    ```sh\n    why?\n    ```", False),
        ("- Options:\n    - `why?` or https://example.org/?q=x", False),
        ("- Done.\n\nExample:\n\n    why?", False),
    ],
)
def test_question_in_markdown(tmp_path, monkeypatch, content, expected):
    conn = db(
        tmp_path / "state.db",
        SESSIONS + "CREATE TABLE messages (session_id TEXT, role TEXT, content TEXT, timestamp REAL);",
    )
    session(conn, "a")
    conn.execute("INSERT INTO messages VALUES (?,?,?,?)", ("a", "assistant", content, NOW))
    conn.commit()
    conn.close()
    assert load(monkeypatch, tmp_path).activity()["conversations"][0]["question"] is expected


def test_final_question_and_user_reply(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        SESSIONS
        + "\nCREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, timestamp REAL);",
    )
    for ident in ("question", "answered", "statement"):
        session(conn, ident)
    conn.executemany(
        "INSERT INTO messages (session_id,role,content,timestamp) VALUES (?,?,?,?)",
        [
            ("question", "assistant", "**Keep this?**  \n", NOW - 3),
            ("answered", "assistant", "Proceed?", NOW - 4),
            ("answered", "user", "Yes", NOW - 2),
            ("statement", "assistant", "Done.", NOW - 1),
        ],
    )
    conn.commit()
    conn.close()
    rows = {r["id"]: r for r in load(monkeypatch, tmp_path).activity()["conversations"]}
    assert {k: r["question"] for k, r in rows.items()} == {"question": True, "answered": False, "statement": False}


def test_final_question_ignores_undone_messages(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        SESSIONS
        + """
        CREATE TABLE messages(session_id TEXT, role TEXT, content TEXT, timestamp REAL, active INTEGER NOT NULL DEFAULT 1);""",
    )
    for ident in ("undone", "restored"):
        session(conn, ident)
    conn.executemany(
        "INSERT INTO messages VALUES (?,?,?,?,?)",
        [
            ("undone", "assistant", "Proceed?", NOW - 2, 0),
            ("restored", "assistant", "Ready?", NOW - 3, 1),
            ("restored", "user", "Yes", NOW - 1, 0),
        ],
    )
    conn.commit()
    conn.close()
    rows = load(monkeypatch, tmp_path).activity()["conversations"]
    assert {r["id"]: r["question"] for r in rows} == {"undone": False, "restored": True}


def test_question_latest_uses_index_and_surfaces_sql_errors(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        """CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, timestamp REAL NOT NULL);
        CREATE INDEX idx_messages_session ON messages(session_id, timestamp);""",
    )
    conn.executemany(
        "INSERT INTO messages(session_id,role,content,timestamp) VALUES (?,?,?,?)",
        [
            ("a", "assistant", "Old?", 10),
            ("a", "user", "yes", 10),
            ("a", "tool", "ignored", 11),
            ("b", "assistant", "Latest?", 20),
            ("b", "assistant", "Older.", 19),
        ],
    )
    conn.row_factory = sqlite3.Row
    api = load(monkeypatch, tmp_path)
    rows = [{"id": "a"}, {"id": "b"}]
    statements = []
    conn.set_trace_callback(statements.append)
    api.final_questions(conn, rows)
    assert [r["question"] for r in rows] == [False, True]
    queries = [s for s in statements if s.startswith("SELECT")]
    assert len(queries) == 2 and all("LIMIT 1" in s.upper() for s in queries)
    assert all(
        "idx_messages_session" in str([tuple(r) for r in conn.execute("EXPLAIN QUERY PLAN " + s)]) for s in queries
    )
    conn.execute("DROP TABLE messages")
    conn.execute("CREATE TABLE messages(session_id TEXT, timestamp REAL)")
    with pytest.raises(sqlite3.OperationalError, match="no such column"):
        api.final_questions(conn, rows)
    conn.close()


def test_linked_worker_question_and_missing_messages(tmp_path, monkeypatch):
    conn = db(
        tmp_path / "state.db",
        SESSIONS
        + """
        CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT, timestamp REAL);
        CREATE INDEX idx_messages_session ON messages(session_id, timestamp);""",
    )
    session(conn, "parent")
    session(conn, "worker", source="kanban")
    conn.execute(
        "INSERT INTO messages(session_id,role,content,timestamp) VALUES ('worker','assistant','Proceed?',?)", (NOW,)
    )
    conn.commit()
    conn.close()
    board = db(tmp_path / "kanban.db", BOARDS)
    board.execute(
        "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
        ("card", "Card", "default", "running", NOW, None, None, "parent", None),
    )
    board.execute(
        "INSERT INTO task_events VALUES (?,?,?,?,?)", (1, "card", "owner_admitted", '{"session_id":"worker"}', NOW)
    )
    board.commit()
    board.close()
    api = load(monkeypatch, tmp_path)
    parent = next(r for r in api.activity()["conversations"] if r["id"] == "parent")
    assert parent["delegations"][0]["question"] is True
    conn = sqlite3.connect(tmp_path / "state.db")
    conn.execute("DROP TABLE messages")
    conn.commit()
    conn.close()
    assert all(r["question"] is False for r in api.activity()["conversations"])


def test_waiting_conversation_survives_the_cap(tmp_path, monkeypatch):
    conn = db(tmp_path / "state.db", SESSIONS)
    for i in range(100):
        session(conn, f"n{i}", last_activity_at=NOW - 10 - i)
    session(conn, "ask", last_activity_at=NOW - 5000)
    conn.commit()
    conn.close()
    board = db(tmp_path / "kanban.db", BOARDS)
    board.execute(
        "INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?)",
        ("k", "K", "x", "blocked", NOW, None, None, "ask", "needs_input"),
    )
    board.commit()
    board.close()
    result = load(monkeypatch, tmp_path).activity()
    assert "ask" in [r["id"] for r in result["conversations"]]
    assert len(result["conversations"]) == 101
    assert result["truncated"] is False

    # Adding one more non-waiting conversation should trigger truncated=True while still keeping 'ask'.
    conn = sqlite3.connect(tmp_path / "state.db")
    session(conn, "extra", last_activity_at=NOW - 1)
    conn.commit()
    conn.close()
    result2 = load(monkeypatch, tmp_path).activity()
    assert "ask" in [r["id"] for r in result2["conversations"]]
    assert len(result2["conversations"]) == 101
    assert result2["truncated"] is True

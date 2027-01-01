"""Read recent activity across profiles and boards."""

import json
import os
import re
import sqlite3
import time
from contextlib import closing
from pathlib import Path

from fastapi import APIRouter
from hermes_constants import get_default_hermes_root, get_hermes_home

router = APIRouter()
FIELDS = """id, source, model, parent_session_id, title, api_call_count AS calls,
 COALESCE(input_tokens,0)+COALESCE(output_tokens,0)+COALESCE(cache_read_tokens,0)+COALESCE(cache_write_tokens,0) AS tokens,
 COALESCE(last_activity_at,started_at) AS updated_at, COALESCE(last_activity_at,started_at) AS activity_at, project_id, pinned, runtime_revision AS revision, runtime_generation AS generation,
 last_read_at IS NOT NULL AND COALESCE(last_activity_at,started_at)>last_read_at AS unread,
 (turn_started_at IS NOT NULL AND ended_at IS NULL AND last_activity_at > ?) AS running"""


def connect(path):
    conn = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=5)
    conn.row_factory = sqlite3.Row
    return conn


def chunks(values):
    values = list(values)
    for i in range(0, len(values), 500):
        yield values[i : i + 500]


def selected(conn, sql, values, prefix=()):
    result = []
    for part in chunks(values):
        result.extend(conn.execute(sql.format(",".join("?" for _ in part)), (*prefix, *part)).fetchall())
    return result


def message_times(conn, rows):
    running = {r["id"]: r for r in rows if r["running"]}
    try:
        messages = selected(
            conn,
            "SELECT session_id, MAX(timestamp) AS timestamp FROM messages WHERE session_id IN ({}) GROUP BY session_id",
            running,
        )
    except sqlite3.OperationalError as exc:
        if "no such table: messages" not in str(exc):
            raise
        return
    for message in messages:
        if message["timestamp"] is not None:
            running[message["session_id"]]["updated_at"] = message["timestamp"]


def has_final_question(content):
    """Look for a question in the last paragraph outside Markdown code and URLs."""
    lines = []
    list_indents = [0]
    fence = None
    for line in content.expandtabs(4).splitlines():
        text = line.lstrip(" ")
        indent = len(line) - len(text)
        if fence:
            closing = text.rstrip(" ")
            if indent <= list_indents[-1] + 3 and closing.startswith(fence) and not closing.strip(fence[0]):
                fence = None
            continue
        if not text:
            lines.append("")
            continue

        # Measure code indentation from the current list item's content column.
        while indent < list_indents[-1]:
            list_indents.pop()
        if indent >= list_indents[-1] + 4:
            lines.append("")
            continue
        marker = re.match(r"(?:[-+*]|[0-9]{1,9}[.)])( +)", text)
        if marker:
            if len(marker[1]) > 4:  # One separator space followed by indented code.
                list_indents.append(indent + marker.start(1) + 1)
                lines.append("")
                continue
            list_indents.append(indent + marker.end())
            text = text[marker.end() :]
        opening = re.match(r"`{3,}|~{3,}", text)
        if opening:
            fence = opening[0]
            lines.append("")
            continue
        lines.append(re.sub(r"`+[^`\n]*`+|https?://[^\s<>]+", "", text))

    paragraph = re.split(r"\n\s*\n", "\n".join(lines).strip())[-1]
    return bool(re.search(r"[?？]", paragraph))


def final_questions(conn, rows):
    for row in rows:
        row["question"] = False
    columns = {r["name"] for r in conn.execute("PRAGMA table_info(messages)")}
    if not columns:
        return
    active = " AND active=1" if "active" in columns else ""
    query = f"""SELECT role, content FROM messages
        WHERE session_id=? AND role IN ('user','assistant'){active}
        ORDER BY timestamp DESC, rowid DESC LIMIT 1"""
    for row in rows:
        message = conn.execute(query, (row["id"],)).fetchone()
        if message:
            row["question"] = message["role"] == "assistant" and has_final_question(message["content"] or "")


@router.get("/activity")
def activity(all_profiles: bool = False):
    now = time.time()
    home = Path(get_hermes_home())
    root = Path(get_default_hermes_root(home=home))
    profile = home.name if home.parent == root / "profiles" else "default"
    profiles = {profile: home / "state.db"}
    if all_profiles:
        profiles = {"default": root / "state.db"}
        profiles.update(
            {
                p.name: p / "state.db"
                for p in sorted((root / "profiles").glob("*"))
                if p.is_dir() and not p.name.startswith(".")
            }
        )
    conversations, errors, profile_rows = [], [], {}
    for profile, path in profiles.items():
        if not path.exists():
            continue
        try:
            with closing(connect(path)) as conn:
                rows = conn.execute(
                    f"""SELECT {FIELDS}, started_at AS created_at, cwd FROM sessions
                    WHERE COALESCE(last_activity_at,started_at) > ?
                    AND source NOT IN ('cron','subagent','oneshot','tool')
                    AND COALESCE(hidden,0)=0 AND COALESCE(archived,0)=0
                    AND (api_call_count>0 OR (turn_started_at IS NOT NULL AND ended_at IS NULL AND last_activity_at > ?))""",
                    (now - 300, now - 86400, now - 300),
                ).fetchall()
                rows = [dict(r, profile=profile, delegations=[]) for r in rows]
                by_id = {r["id"]: r for r in rows}
                subs = []
                for part in chunks(by_id):
                    subs.extend(
                        conn.execute(
                            f"""SELECT {FIELDS} FROM sessions WHERE parent_session_id IN ({",".join("?" for _ in part)})
                        AND source='subagent' AND (COALESCE(last_activity_at,started_at)>? OR (turn_started_at IS NOT NULL AND ended_at IS NULL AND last_activity_at>?))""",
                            (now - 300, *part, now - 86400, now - 300),
                        )
                    )
                subs = [dict(sub) for sub in subs]
                message_times(conn, rows + subs)
                final_questions(conn, rows + subs)
                for d in subs:
                    parent = d.pop("parent_session_id")
                    d.update(kind="subagent", profile=profile, state="running" if d.pop("running") else "done")
                    if d["title"] and d["title"].startswith("Subagent: "):
                        d["title"] = d["title"][10:]
                    d.pop("source")
                    by_id[parent]["delegations"].append(d)
                conversations.extend(rows)
                profile_rows[profile] = path
        except (sqlite3.Error, OSError):
            errors.append(profile)

    parents = {}
    for row in conversations:
        parents.setdefault(row["id"], []).append(row)
    # As in Hermes' kanban_home(), the override is shared across profiles.
    override = os.environ.get("HERMES_KANBAN_HOME", "").strip()
    kanban = Path(override).expanduser() if override else root
    boards = [("default", kanban / "kanban.db")]
    boards += [
        (p.name, p / "kanban.db")
        for p in sorted((kanban / "kanban/boards").glob("*"))
        if p.is_dir() and not p.name.startswith("_")
    ]
    cards = []
    workspace_projects = {}
    for name, path in boards:
        if not path.exists():
            continue
        try:
            with closing(connect(path)) as conn:
                columns = {r["name"] for r in conn.execute("PRAGMA table_info(tasks)")}
                if {"workspace_path", "project_id"} <= columns:
                    cwds = {r["cwd"] for r in conversations if r["cwd"] and r["project_id"] is None}
                    for task in selected(
                        conn,
                        "SELECT workspace_path, project_id FROM tasks WHERE workspace_path IN ({}) AND project_id IS NOT NULL",
                        cwds,
                    ):
                        workspace_projects.setdefault(task["workspace_path"], task["project_id"])
                tasks = selected(
                    conn, """SELECT * FROM tasks WHERE session_id IN ({}) AND status != 'archived' """, parents
                )
                tasks = [
                    dict(t)
                    for t in tasks
                    if t["status"] != "done" or t["completed_at"] is None or t["completed_at"] >= now - 86400
                ]
                ids = [t["id"] for t in tasks]
                runs = selected(conn, "SELECT * FROM task_runs WHERE task_id IN ({}) ORDER BY id DESC", ids)
                events = selected(
                    conn,
                    "SELECT * FROM task_events WHERE task_id IN ({}) AND kind='owner_admitted' ORDER BY id DESC",
                    ids,
                )
                latest_runs, latest_events = {}, {}
                for run in runs:
                    latest_runs.setdefault(run["task_id"], run)
                for event in events:
                    latest_events.setdefault(event["task_id"], event)
                board_cards = []
                for task in tasks:
                    run = latest_runs.get(task["id"])
                    event = latest_events.get(task["id"])
                    try:
                        worker = json.loads(event["payload"] or "{}").get("session_id") if event else None
                    except (ValueError, AttributeError, TypeError):
                        worker = None
                    profile = (run["profile"] if run else None) or task["assignee"]
                    base = max(
                        [v for v in (task["created_at"], task["started_at"], task["completed_at"]) if v is not None],
                        default=0,
                    )
                    d = {
                        "kind": "card",
                        "card": task["id"],
                        "title": task["title"],
                        "state": "waiting"
                        if task["status"] == "blocked" and task["block_kind"] == "needs_input"
                        else task["status"],
                        "profile": profile,
                        "id": None,
                        "model": None,
                        "calls": None,
                        "tokens": None,
                        "updated_at": max(base, (run["last_heartbeat_at"] or 0) if run else 0),
                        "_base": base,
                    }
                    board_cards.append((task["session_id"], worker, d))
                cards.extend(board_cards)
        except (sqlite3.Error, OSError, KeyError, IndexError):
            errors.append(name)

    for profile, path in profile_rows.items():
        ids = {worker for _, worker, d in cards if d["profile"] == profile and worker}
        try:
            with closing(connect(path)) as conn:
                workers = [
                    dict(r)
                    for r in selected(conn, f"SELECT {FIELDS} FROM sessions WHERE id IN ({{}})", ids, (now - 300,))
                ]
                message_times(conn, workers)
                final_questions(conn, workers)
                lookup = {r["id"]: r for r in workers}
                for _, worker, d in cards:
                    if d["profile"] == profile and worker in lookup:
                        r = lookup[worker]
                        d.update(
                            {
                                k: r[k]
                                for k in (
                                    "model",
                                    "calls",
                                    "tokens",
                                    "project_id",
                                    "pinned",
                                    "revision",
                                    "generation",
                                    "unread",
                                    "question",
                                    "activity_at",
                                )
                            },
                            id=worker,
                            updated_at=max(d["_base"], r["updated_at"] or 0),
                        )
        except (sqlite3.Error, OSError):
            if profile not in errors:
                errors.append(profile)
    for parent, _, card in cards:
        card.pop("_base")
        for row in parents[parent]:
            row["delegations"].append(card.copy())
    project_names, folders = {}, []
    projects_path = root / "projects.db"
    if projects_path.exists():
        try:
            with closing(connect(projects_path)) as conn:
                project_names = {r["id"]: r["name"] for r in conn.execute("SELECT id, name FROM projects")}
                folders = [
                    (r["project_id"], Path(r["path"]))
                    for r in conn.execute(
                        "SELECT id AS project_id, primary_path AS path FROM projects WHERE COALESCE(archived,0)=0 AND primary_path IS NOT NULL UNION ALL SELECT f.project_id, f.path FROM project_folders f JOIN projects p ON p.id=f.project_id WHERE COALESCE(p.archived,0)=0 AND f.path IS NOT NULL"
                    )
                ]
        except (sqlite3.Error, OSError):
            errors.append("projects")
            project_names, folders = {}, []
    for row in conversations:
        # '' is a chat the user took out of its project: its folder no longer decides.
        cwd, project = row.pop("cwd"), row["project_id"]
        if project is None and cwd:
            project = workspace_projects.get(cwd)
            if not project:
                path = Path(cwd)
                matches = [
                    (len(folder.parts), ident) for ident, folder in folders if path == folder or folder in path.parents
                ]
                project = max(matches, default=(0, None))[1]
        row["project"] = project or None
        row["running"] = bool(row["running"])
        row.pop("parent_session_id")
        row["delegations"].sort(
            key=lambda d: (0 if d["state"] == "waiting" else 1 if d["state"] == "running" else 2, -d["updated_at"])
        )
    conversations.sort(key=lambda r: r["updated_at"], reverse=True)
    others = 0
    kept = []
    for row in conversations:
        keep_always = bool(
            row["running"]
            or row.get("question")
            or any(d.get("state") == "waiting" or d.get("question") for d in row["delegations"])
        )
        if keep_always or others < 100:
            kept.append(row)
        if not keep_always:
            others += 1
    projects = [
        {"id": ident, "name": project_names.get(ident, ident)}
        for ident in sorted({r["project"] for r in kept if r["project"]})
    ]
    return {"now": now, "conversations": kept, "projects": projects, "errors": errors, "truncated": others > 100}

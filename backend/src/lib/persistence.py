"""Durable SQLite WAL persistence syncing Kosa DynamoDB tables across local restarts."""

from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

_PERSIST_LOCK = threading.Lock()
DEFAULT_SQLITE_PATH = Path(__file__).resolve().parents[2] / "data" / "kosa_state.sqlite"


def _ensure_sqlite_schema(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS ddb_items (
            table_name TEXT NOT NULL,
            item_key TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            PRIMARY KEY (table_name, item_key)
        )
        """
    )
    conn.commit()


def _extract_key(item: dict[str, Any], pk_field: str) -> str:
    return str(item.get(pk_field, ""))


def save_tables_to_sqlite(
    ddb_res,
    table_pks: dict[str, str],
    from_ddb_fn,
    db_path: Path | str = DEFAULT_SQLITE_PATH,
) -> None:
    """Persist full snapshots of all configured DynamoDB tables atomically to SQLite."""
    path = Path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with _PERSIST_LOCK:
        conn = sqlite3.connect(str(path), check_same_thread=False)
        try:
            _ensure_sqlite_schema(conn)
            cur = conn.cursor()
            cur.execute("BEGIN IMMEDIATE")
            cur.execute("DELETE FROM ddb_items")
            for table_name, pk_field in table_pks.items():
                items = [from_ddb_fn(i) for i in ddb_res.Table(table_name).scan().get("Items", [])]
                for item in items:
                    cur.execute(
                        "INSERT INTO ddb_items (table_name, item_key, payload_json) VALUES (?, ?, ?)",
                        (table_name, _extract_key(item, pk_field), json.dumps(item)),
                    )
            conn.commit()
        finally:
            conn.close()


def load_tables_from_sqlite(
    ddb_res,
    table_names: list[str],
    to_ddb_fn,
    db_path: Path | str = DEFAULT_SQLITE_PATH,
) -> dict[str, int]:
    """Restore persisted items from SQLite into DynamoDB tables; returns counts per table."""
    path = Path(db_path)
    if not path.exists():
        return {}
    loaded: dict[str, int] = {}
    with _PERSIST_LOCK:
        conn = sqlite3.connect(str(path), check_same_thread=False)
        try:
            _ensure_sqlite_schema(conn)
            cur = conn.cursor()
            for tname in table_names:
                rows = cur.execute(
                    "SELECT payload_json FROM ddb_items WHERE table_name = ?",
                    (tname,),
                ).fetchall()
                if not rows:
                    continue
                tbl = ddb_res.Table(tname)
                for (raw_json,) in rows:
                    tbl.put_item(Item=to_ddb_fn(json.loads(raw_json)))
                loaded[tname] = len(rows)
        finally:
            conn.close()
    return loaded

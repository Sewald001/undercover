"""The UnderCover database: SQLite, seeded from the business data in data/."""

import json
import os
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parent
DATA = BACKEND.parent / "data"

SCHEMA = """
DROP TABLE IF EXISTS steps;
DROP TABLE IF EXISTS claims;
DROP TABLE IF EXISTS records;
CREATE TABLE records (
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY (kind, id)
);
CREATE TABLE claims (
    claim_id TEXT PRIMARY KEY,
    position INTEGER NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL,
    decision TEXT,
    payout REAL,
    reason TEXT,
    policy_section TEXT,
    decided_at TEXT,
    paid_amount REAL,
    paid_at TEXT,
    signed_off_by TEXT,
    signed_off_at TEXT
);
CREATE TABLE steps (
    step_id INTEGER PRIMARY KEY AUTOINCREMENT,
    claim_id TEXT NOT NULL REFERENCES claims (claim_id),
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def db_path() -> Path:
    """Return the database's path: UNDERCOVER_DB, or backend/undercover.db."""
    return Path(os.getenv("UNDERCOVER_DB", str(BACKEND / "undercover.db")))


def read_json(name: str) -> Any:
    """Read one of the JSON files in data/."""
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def seed(path: Path) -> None:
    """Rebuild the database at path from data/, never from data/evals/."""
    plans = read_json("plans.json")
    wording = (DATA / "policy_wording.md").read_text(encoding="utf-8")
    records = [
        *(("policy", p["policy_id"], p) for p in read_json("policies.json")),
        *(("customer", c["customer_id"], c) for c in read_json("customers.json")),
        *(("handler", h["handler_id"], h) for h in read_json("handlers.json")),
        ("company", "company", read_json("company.json")),
        ("plans", "plans", plans),
        ("document", "policy_wording", wording),
    ]
    claims = [
        (
            claim["claim_id"],
            position,
            json.dumps({k: v for k, v in claim.items() if k != "status"}),
        )
        for position, claim in enumerate(read_json("claims.json"))
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    with conn:
        conn.executescript(SCHEMA)
        conn.executemany(
            "INSERT INTO records (kind, id, body) VALUES (?, ?, ?)",
            [(kind, key, json.dumps(body)) for kind, key, body in records],
        )
        conn.executemany(
            "INSERT INTO claims (claim_id, position, body, status)"
            " VALUES (?, ?, ?, 'waiting')",
            claims,
        )
    conn.close()


def connect() -> Iterator[sqlite3.Connection]:
    """Open a connection for one request, committing its changes at the end."""
    conn = sqlite3.connect(db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()

"""The UnderCover backend."""

import json
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException

from backend.db import connect, db_path, seed


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Create and seed the database on first start."""
    if not db_path().exists():
        seed(db_path())
    yield


app = FastAPI(title="UnderCover", lifespan=lifespan)
Db = Annotated[sqlite3.Connection, Depends(connect)]


def find_record(db: sqlite3.Connection, kind: str, key: str) -> Any:
    """Return one stored record, or raise 404."""
    row = db.execute(
        "SELECT body FROM records WHERE kind = ? AND id = ?", (kind, key)
    ).fetchone()
    if row is None:
        raise HTTPException(404, f"No {kind} {key}")
    return json.loads(row["body"])


def find_claim(db: sqlite3.Connection, claim_id: str) -> sqlite3.Row:
    """Return a claim's row, or raise 404."""
    row = db.execute("SELECT * FROM claims WHERE claim_id = ?", (claim_id,)).fetchone()
    if row is None:
        raise HTTPException(404, f"No claim {claim_id}")
    return row


def summarize(db: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    """Return a claim's line in the queue."""
    body = json.loads(row["body"])
    return {
        "claim_id": row["claim_id"],
        "customer_name": find_record(db, "customer", body["customer_id"])["name"],
        "claim_type": body["claim_type"],
        "summary": body["summary"],
        "amount_claimed": body["amount_claimed"],
        "submitted_on": body["submitted_on"],
        "status": row["status"],
        "decision": row["decision"],
        "payout": row["payout"],
    }


def describe(db: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    """Return a claim in full, with its decision, payment and sign-off."""
    decision = None
    if row["decision"] is not None:
        decision = {
            "decision": row["decision"],
            "payout": row["payout"],
            "reason": row["reason"],
            "policy_section": row["policy_section"],
            "decided_at": row["decided_at"],
        }
    payment = None
    if row["paid_at"] is not None:
        payment = {"amount": row["paid_amount"], "paid_at": row["paid_at"]}
    sign_off = None
    if row["signed_off_at"] is not None:
        handler = find_record(db, "handler", row["signed_off_by"])
        sign_off = {
            "handler_id": handler["handler_id"],
            "handler_name": handler["name"],
            "signed_off_at": row["signed_off_at"],
        }
    body = json.loads(row["body"])
    customer = find_record(db, "customer", body["customer_id"])
    return {
        **body,
        "customer_name": customer["name"],
        "status": row["status"],
        "decision": decision,
        "payment": payment,
        "sign_off": sign_off,
    }


@app.get("/api/health", operation_id="health")
def health() -> dict[str, str]:
    """Check that the backend is running."""
    return {"status": "ok"}


@app.get("/api/claims", operation_id="list_claims")
def list_claims(db: Db) -> list[dict[str, Any]]:
    """List the claims queue in order, with where each claim stands."""
    rows = db.execute("SELECT * FROM claims ORDER BY position").fetchall()
    return [summarize(db, row) for row in rows]


@app.get("/api/claims/{claim_id}", operation_id="get_claim")
def get_claim(claim_id: str, db: Db) -> dict[str, Any]:
    """Get a claim in full, with its decision, payment and sign-off."""
    return describe(db, find_claim(db, claim_id))


@app.get("/api/claims/{claim_id}/steps", operation_id="list_steps")
def list_steps(claim_id: str, db: Db) -> list[dict[str, Any]]:
    """List the agent's steps on a claim, oldest first."""
    find_claim(db, claim_id)
    rows = db.execute(
        "SELECT step_id, kind, text, created_at FROM steps"
        " WHERE claim_id = ? ORDER BY step_id",
        (claim_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/policies/{policy_id}", operation_id="get_policy")
def get_policy(policy_id: str, db: Db) -> dict[str, Any]:
    """Get a policy with its plan's limits and deductible and its add-ons."""
    policy = find_record(db, "policy", policy_id)
    plans = find_record(db, "plans", "plans")
    plan = next(p for p in plans["plans"] if p["plan"] == policy["plan"])
    return {
        **policy,
        "plan_details": {
            **plan,
            "deductible_applies_to": plans["deductible_applies_to"],
        },
        "add_on_details": [
            a for a in plans["add_ons"] if a["add_on"] in policy["add_ons"]
        ],
    }


@app.get("/api/customers/{customer_id}/claims", operation_id="get_claim_history")
def get_claim_history(customer_id: str, db: Db) -> dict[str, Any]:
    """Get a customer's previous claims, without their contact details."""
    customer = find_record(db, "customer", customer_id)
    return {
        "customer_id": customer_id,
        "customer_since": customer["customer_since"],
        "previous_claims": customer["previous_claims"],
    }


@app.get("/api/policy-wording", operation_id="get_policy_wording")
def get_policy_wording(db: Db) -> dict[str, str]:
    """Get the policy wording, the contract that decisions follow."""
    return {"text": find_record(db, "document", "policy_wording")}


@app.get("/api/handlers", operation_id="list_handlers")
def list_handlers(db: Db) -> list[dict[str, Any]]:
    """List the claims handlers who can sign off payouts."""
    rows = db.execute(
        "SELECT body FROM records WHERE kind = 'handler' ORDER BY id"
    ).fetchall()
    handlers = [json.loads(row["body"]) for row in rows]
    return [{key: h[key] for key in ("handler_id", "name", "role")} for h in handlers]

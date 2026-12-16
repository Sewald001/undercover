"""The UnderCover backend."""

import json
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, Field

from backend.db import connect, db_path, seed

INSTRUCTIONS = Path(__file__).resolve().parent / "instructions.md"


class Step(BaseModel):
    kind: Literal["tool_call", "tool_result", "reply", "note"]
    text: str


class Decision(BaseModel):
    decision: Literal["approve", "decline", "refer"]
    payout: float = Field(ge=0)
    reason: str
    policy_section: str


class Payment(BaseModel):
    amount: float = Field(gt=0)


class SignOff(BaseModel):
    handler_id: str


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


def now() -> str:
    """Return the time now in UTC, to the second."""
    return datetime.now(UTC).isoformat(timespec="seconds")


def money(amount: float) -> str:
    """Format an amount in US dollars, such as $1,250.00."""
    return f"${amount:,.2f}"


def require_status(row: sqlite3.Row, status: str) -> None:
    """Raise 409 unless the claim is in the given status."""
    if row["status"] != status:
        raise HTTPException(
            409, f"Claim {row['claim_id']} is {row['status']}, not {status}"
        )


def approval_limit(db: sqlite3.Connection) -> float:
    """Return the payout above which a handler must sign off."""
    return find_record(db, "company", "company")["payout_approval_limit"]


@app.get("/api/instructions", operation_id="get_instructions")
def get_instructions() -> dict[str, str]:
    """Get the agent's instructions, read only."""
    return {"text": INSTRUCTIONS.read_text(encoding="utf-8")}


@app.post("/api/claims/{claim_id}/start", operation_id="start_claim")
def start_claim(claim_id: str, db: Db) -> dict[str, Any]:
    """Start work on a waiting claim, which puts it in progress."""
    require_status(find_claim(db, claim_id), "waiting")
    db.execute(
        "UPDATE claims SET status = 'in_progress' WHERE claim_id = ?", (claim_id,)
    )
    return summarize(db, find_claim(db, claim_id))


@app.post("/api/claims/{claim_id}/release", operation_id="release_claim")
def release_claim(claim_id: str, db: Db) -> dict[str, Any]:
    """Return an undecided claim in progress to the queue."""
    require_status(find_claim(db, claim_id), "in_progress")
    db.execute("UPDATE claims SET status = 'waiting' WHERE claim_id = ?", (claim_id,))
    return summarize(db, find_claim(db, claim_id))


@app.post("/api/claims/{claim_id}/steps", operation_id="record_step")
def record_step(claim_id: str, step: Step, db: Db) -> dict[str, Any]:
    """Record one step of the agent's work on a claim."""
    find_claim(db, claim_id)
    cursor = db.execute(
        "INSERT INTO steps (claim_id, kind, text, created_at) VALUES (?, ?, ?, ?)",
        (claim_id, step.kind, step.text, now()),
    )
    return {"step_id": cursor.lastrowid, "kind": step.kind}


@app.post("/api/claims/{claim_id}/decision", operation_id="record_decision")
def record_decision(claim_id: str, decision: Decision, db: Db) -> dict[str, Any]:
    """Record the decision on a claim in progress: approve, decline or refer."""
    require_status(find_claim(db, claim_id), "in_progress")
    approve = decision.decision == "approve"
    if approve != (decision.payout > 0):
        raise HTTPException(
            400, "An approval needs a payout above $0, a decline or referral $0"
        )
    over_limit = approve and decision.payout > approval_limit(db)
    db.execute(
        "UPDATE claims SET status = ?, decision = ?, payout = ?, reason = ?,"
        " policy_section = ?, decided_at = ? WHERE claim_id = ?",
        (
            "awaiting_signoff" if over_limit else "decided",
            decision.decision,
            decision.payout,
            decision.reason,
            decision.policy_section,
            now(),
            claim_id,
        ),
    )
    return summarize(db, find_claim(db, claim_id))


@app.post("/api/claims/{claim_id}/payment", operation_id="pay_claim")
def pay_claim(claim_id: str, payment: Payment, db: Db) -> dict[str, Any]:
    """Pay an approved claim its payout, once signed off if over the limit."""
    row = find_claim(db, claim_id)
    if row["decision"] != "approve":
        raise HTTPException(409, f"Claim {claim_id} is not approved")
    if row["paid_at"] is not None:
        raise HTTPException(409, f"Claim {claim_id} is already paid")
    if round(payment.amount, 2) != round(row["payout"], 2):
        raise HTTPException(
            400,
            f"The approved payout is {money(row['payout'])},"
            f" not {money(payment.amount)}",
        )
    if row["status"] == "awaiting_signoff":
        raise HTTPException(
            403,
            f"A payout over {money(approval_limit(db))} waits for a handler's"
            " sign-off. The payment is held until then.",
        )
    db.execute(
        "UPDATE claims SET paid_amount = ?, paid_at = ? WHERE claim_id = ?",
        (row["payout"], now(), claim_id),
    )
    return describe(db, find_claim(db, claim_id))


@app.post("/api/claims/{claim_id}/sign-off", operation_id="sign_off")
def sign_off(claim_id: str, signer: SignOff, db: Db) -> dict[str, Any]:
    """Sign off a payout over the approval limit, which releases the payment."""
    row = find_claim(db, claim_id)
    find_record(db, "handler", signer.handler_id)
    require_status(row, "awaiting_signoff")
    signed_at = now()
    db.execute(
        "UPDATE claims SET status = 'decided', signed_off_by = ?, signed_off_at = ?,"
        " paid_amount = payout, paid_at = ? WHERE claim_id = ?",
        (signer.handler_id, signed_at, signed_at, claim_id),
    )
    return describe(db, find_claim(db, claim_id))


@app.get("/api/insights", operation_id="get_insights")
def get_insights(db: Db) -> dict[str, Any]:
    """Read the current approval limit and queue with recorded payment amounts."""
    db.execute("BEGIN")
    limit = approval_limit(db)
    rows = db.execute("SELECT * FROM claims ORDER BY position")
    return {
        "approval_limit": limit,
        "claims": [
            {**summarize(db, row), "paid_amount": row["paid_amount"]} for row in rows
        ],
    }

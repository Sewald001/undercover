import runpy
import sqlite3

from fastapi.testclient import TestClient

from backend.db import read_json
from backend.main import app


def test_seed_queues_every_claim_as_waiting(client):
    claims = client.get("/api/claims").json()
    assert len(claims) == 25
    assert {claim["status"] for claim in claims} == {"waiting"}


def test_queue_holds_exactly_the_claims_in_claims_json(client):
    queue = [claim["claim_id"] for claim in client.get("/api/claims").json()]
    assert queue == [claim["claim_id"] for claim in read_json("claims.json")]
    assert "CLM-1901" not in queue


def test_queue_lines(client):
    first = client.get("/api/claims").json()[0]
    assert first == {
        "claim_id": "CLM-1001",
        "customer_name": "Maya Patel",
        "claim_type": "trip_delay",
        "summary": "Flight home canceled by the airline, rebooked the next morning",
        "amount_claimed": 420.0,
        "submitted_on": "2026-06-24",
        "status": "waiting",
        "decision": None,
        "payout": None,
    }


def test_get_claim(client):
    claim = client.get("/api/claims/CLM-1001").json()
    assert claim["policy_id"] == "POL-2001"
    assert claim["customer_id"] == "CUS-3001"
    assert claim["story"].startswith("My flight home from Rome")
    assert len(claim["items"]) == 3
    assert len(claim["documents"]) == 4
    assert claim["status"] == "waiting"
    assert claim["decision"] is None
    assert claim["payment"] is None
    assert claim["sign_off"] is None


def test_no_steps_yet(client):
    assert client.get("/api/claims/CLM-1001/steps").json() == []


def test_get_policy_with_plan(client):
    policy = client.get("/api/policies/POL-2001").json()
    assert policy["plan"] == "premium"
    assert policy["plan_details"]["deductible"] == 50.0
    assert policy["plan_details"]["per_item_limit"] == 300.0
    assert policy["plan_details"]["deductible_applies_to"] == [
        "baggage",
        "emergency_medical",
    ]
    assert policy["add_on_details"] == []


def test_policy_add_ons():
    policies = read_json("policies.json")
    with_add_on = next(p for p in policies if "electronics_plus" in p["add_ons"])
    policy = TestClient(app).get(f"/api/policies/{with_add_on['policy_id']}").json()
    assert policy["add_on_details"][0]["electronics_per_item_limit"] == 1200.0


def test_claim_history_leaves_out_contact_details(client):
    history = client.get("/api/customers/CUS-3001/claims").json()
    assert [claim["claim_id"] for claim in history["previous_claims"]] == ["CLM-0412"]
    for field in ("address", "phone", "email", "date_of_birth"):
        assert field not in history


def test_policy_wording(client):
    text = client.get("/api/policy-wording").json()["text"]
    assert text.startswith("# UnderCover Travel Insurance: Policy Wording")


def test_handlers(client):
    handlers = client.get("/api/handlers").json()
    assert [h["handler_id"] for h in handlers] == ["HND-01", "HND-02", "HND-03"]
    assert handlers[0] == {
        "handler_id": "HND-01",
        "name": "Dana Whitfield",
        "role": "Senior Claims Handler",
    }


def test_unknown_ids_are_404(client):
    assert client.get("/api/claims/CLM-0000").status_code == 404
    assert client.get("/api/claims/CLM-0000/steps").status_code == 404
    assert client.get("/api/policies/POL-0000").status_code == 404
    assert client.get("/api/customers/CUS-0000/claims").status_code == 404


def test_first_start_creates_the_database(tmp_path, monkeypatch):
    path = tmp_path / "fresh" / "undercover.db"
    monkeypatch.setenv("UNDERCOVER_DB", str(path))
    with TestClient(app) as client:
        assert len(client.get("/api/claims").json()) == 25
    assert path.exists()


def test_seed_command_resets_the_database(database, client):
    conn = sqlite3.connect(database)
    with conn:
        conn.execute("UPDATE claims SET status = 'decided'")
    conn.close()
    runpy.run_module("backend.seed", run_name="__main__")
    assert {claim["status"] for claim in client.get("/api/claims").json()} == {
        "waiting"
    }


def test_every_operation_is_well_formed():
    schema = app.openapi()
    for operations in schema["paths"].values():
        for operation in operations.values():
            assert operation["operationId"]
            assert operation["description"]
            assert "\n" not in operation["description"]
            for parameter in operation.get("parameters", []):
                assert parameter["required"]
            if "requestBody" in operation:
                assert operation["requestBody"]["required"]
                ref = operation["requestBody"]["content"]["application/json"]["schema"][
                    "$ref"
                ]
                model = schema["components"]["schemas"][ref.rsplit("/", 1)[-1]]
                assert set(model["required"]) == set(model["properties"])

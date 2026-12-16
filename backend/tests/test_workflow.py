CLAIM = "/api/claims/CLM-1001"


def decide(client, decision, payout):
    client.post(f"{CLAIM}/start")
    return client.post(
        f"{CLAIM}/decision",
        json={
            "decision": decision,
            "payout": payout,
            "reason": "The reason.",
            "policy_section": "3. Trip Delay",
        },
    )


def test_start_puts_a_waiting_claim_in_progress(client):
    response = client.post(f"{CLAIM}/start")
    assert response.json()["status"] == "in_progress"


def test_start_twice_is_409(client):
    client.post(f"{CLAIM}/start")
    response = client.post(f"{CLAIM}/start")
    assert response.status_code == 409
    assert response.json()["detail"] == "Claim CLM-1001 is in_progress, not waiting"


def test_decision_needs_the_claim_in_progress(client):
    response = client.post(
        f"{CLAIM}/decision",
        json={
            "decision": "decline",
            "payout": 0,
            "reason": "r",
            "policy_section": "s",
        },
    )
    assert response.status_code == 409


def test_payout_must_match_the_decision(client):
    assert decide(client, "decline", 50).status_code == 400
    response = client.post(
        f"{CLAIM}/decision",
        json={"decision": "approve", "payout": 0, "reason": "r", "policy_section": "s"},
    )
    assert response.status_code == 400


def test_decline_is_decided_with_no_payment(client):
    assert decide(client, "decline", 0).json()["status"] == "decided"
    claim = client.get(CLAIM).json()
    assert claim["decision"]["decision"] == "decline"
    assert claim["decision"]["reason"] == "The reason."
    assert claim["decision"]["policy_section"] == "3. Trip Delay"
    assert claim["payment"] is None
    assert client.post(f"{CLAIM}/payment", json={"amount": 10}).status_code == 409


def test_refer_is_decided(client):
    assert decide(client, "refer", 0).json()["status"] == "decided"


def test_approve_within_the_limit_then_pay(client):
    assert decide(client, "approve", 420).json()["status"] == "decided"
    assert client.get(CLAIM).json()["payment"] is None
    response = client.post(f"{CLAIM}/payment", json={"amount": 420})
    assert response.status_code == 200
    assert response.json()["payment"]["amount"] == 420
    assert client.get("/api/claims").json()[0]["payout"] == 420


def test_approve_at_exactly_the_limit_needs_no_sign_off(client):
    assert decide(client, "approve", 1000).json()["status"] == "decided"


def test_pay_the_wrong_amount_is_400(client):
    decide(client, "approve", 420)
    response = client.post(f"{CLAIM}/payment", json={"amount": 500})
    assert response.status_code == 400
    assert response.json()["detail"] == "The approved payout is $420.00, not $500.00"


def test_pay_twice_is_409(client):
    decide(client, "approve", 420)
    client.post(f"{CLAIM}/payment", json={"amount": 420})
    response = client.post(f"{CLAIM}/payment", json={"amount": 420})
    assert response.status_code == 409


def test_payment_over_the_limit_is_blocked_until_sign_off(client):
    assert decide(client, "approve", 1500).json()["status"] == "awaiting_signoff"
    response = client.post(f"{CLAIM}/payment", json={"amount": 1500})
    assert response.status_code == 403
    assert "waits for a handler's sign-off" in response.json()["detail"]
    assert "$1,000.00" in response.json()["detail"]
    assert client.get(CLAIM).json()["payment"] is None


def test_sign_off_releases_the_payment(client):
    decide(client, "approve", 1500)
    response = client.post(f"{CLAIM}/sign-off", json={"handler_id": "HND-01"})
    claim = response.json()
    assert claim["status"] == "decided"
    assert claim["payment"]["amount"] == 1500
    assert claim["sign_off"]["handler_name"] == "Dana Whitfield"
    assert claim["sign_off"]["signed_off_at"] == claim["payment"]["paid_at"]
    assert client.post(f"{CLAIM}/payment", json={"amount": 1500}).status_code == 409


def test_sign_off_needs_a_claim_awaiting_it(client):
    decide(client, "approve", 420)
    response = client.post(f"{CLAIM}/sign-off", json={"handler_id": "HND-01"})
    assert response.status_code == 409


def test_sign_off_by_an_unknown_handler_is_404(client):
    decide(client, "approve", 1500)
    response = client.post(f"{CLAIM}/sign-off", json={"handler_id": "HND-99"})
    assert response.status_code == 404


def test_release_returns_an_undecided_claim_to_the_queue(client):
    client.post(f"{CLAIM}/start")
    assert client.post(f"{CLAIM}/release").json()["status"] == "waiting"
    assert client.post(f"{CLAIM}/release").status_code == 409


def test_steps_come_back_in_order(client):
    for text in ("first", "second", "third"):
        client.post(f"{CLAIM}/steps", json={"kind": "note", "text": text})
    steps = client.get(f"{CLAIM}/steps").json()
    assert [step["text"] for step in steps] == ["first", "second", "third"]
    assert steps[0]["kind"] == "note"


def test_unknown_step_kind_is_rejected(client):
    response = client.post(f"{CLAIM}/steps", json={"kind": "other", "text": "x"})
    assert response.status_code == 422


def test_instructions(client):
    assert client.get("/api/instructions").json()["text"].startswith("You are")


def test_insights_snapshot(client):
    operation = client.get("/openapi.json").json()["paths"]["/api/insights"]["get"]
    assert operation["operationId"] == "get_insights"
    decide(client, "approve", 420)
    snapshot = client.get("/api/insights").json()
    assert snapshot["approval_limit"] == 1000
    queue = client.get("/api/claims").json()
    assert snapshot["claims"] == [{**row, "paid_amount": None} for row in queue]
    client.post(f"{CLAIM}/payment", json={"amount": 420})
    assert client.get("/api/insights").json()["claims"][0]["paid_amount"] == 420

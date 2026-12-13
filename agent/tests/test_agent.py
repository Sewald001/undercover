import pytest
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage

from agent import main
from agent.__main__ import main as cli

READ_EVERYTHING = [
    {"name": "get_claim", "args": {"claim_id": "CLM-1001"}, "id": "1"},
    {"name": "get_policy", "args": {"policy_id": "POL-2001"}, "id": "2"},
    {"name": "get_claim_history", "args": {"customer_id": "CUS-3001"}, "id": "3"},
    {"name": "get_policy_wording", "args": {}, "id": "4"},
]


class StubModel(GenericFakeChatModel):
    """A chat model that gives scripted replies in place of a real model."""

    def bind_tools(self, tools, **kwargs):
        return self


class FailingModel(StubModel):
    """A chat model whose call fails, as a rate-limited model would."""

    def _generate(self, *args, **kwargs):
        raise RuntimeError("rate limited")


def decide(decision, payout):
    return {
        "name": "record_decision",
        "args": {
            "claim_id": "CLM-1001",
            "decision": decision,
            "payout": payout,
            "reason": "The delay is covered.",
            "policy_section": "3. Trip Delay",
        },
        "id": "5",
    }


def pay(amount):
    return {
        "name": "pay_claim",
        "args": {"claim_id": "CLM-1001", "amount": amount},
        "id": "6",
    }


def stub(*replies):
    return StubModel(messages=iter(replies))


def test_approve_and_pay(client):
    llm = stub(
        AIMessage(content="", tool_calls=READ_EVERYTHING),
        AIMessage(content="", tool_calls=[decide("approve", 420)]),
        AIMessage(content="", tool_calls=[pay(420)]),
        AIMessage(content="Approved $420.00 under section 3."),
    )
    assert main.run("CLM-1001", "thread-1", llm) == "Approved $420.00 under section 3."
    claim = client.get("/api/claims/CLM-1001").json()
    assert claim["status"] == "decided"
    assert claim["decision"]["decision"] == "approve"
    assert claim["payment"]["amount"] == 420
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert [step["kind"] for step in steps] == [
        *["tool_call"] * 4,
        *["tool_result"] * 4,
        "tool_call",
        "tool_result",
        "tool_call",
        "tool_result",
        "reply",
    ]
    assert steps[0]["text"] == 'get_claim({"claim_id": "CLM-1001"})'
    results = {step["text"].split(":")[0] for step in steps[4:8]}
    assert results == {
        "get_claim",
        "get_policy",
        "get_claim_history",
        "get_policy_wording",
    }
    assert steps[-1]["text"] == "Approved $420.00 under section 3."


def test_payment_over_the_limit_waits_for_sign_off(client):
    llm = stub(
        AIMessage(content="", tool_calls=[decide("approve", 1500)]),
        AIMessage(content="", tool_calls=[pay(1500)]),
        AIMessage(content="Approved $1,500.00, waiting for sign-off."),
    )
    main.run("CLM-1001", "thread-1", llm)
    claim = client.get("/api/claims/CLM-1001").json()
    assert claim["status"] == "awaiting_signoff"
    assert claim["payment"] is None
    refusal = client.get("/api/claims/CLM-1001/steps").json()[3]
    assert refusal["kind"] == "tool_result"
    assert refusal["text"].startswith("pay_claim: Refused (403)")
    assert "waits for a handler's sign-off" in refusal["text"]


def test_a_run_without_a_decision_returns_the_claim_to_the_queue(client):
    main.run("CLM-1001", "thread-1", stub(AIMessage(content="I am not sure.")))
    assert client.get("/api/claims/CLM-1001").json()["status"] == "waiting"
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert [step["kind"] for step in steps] == ["reply", "note"]
    assert steps[-1]["text"] == main.NO_DECISION


def test_a_failed_model_call_returns_the_claim_to_the_queue(client):
    with pytest.raises(RuntimeError, match="rate limited"):
        main.run("CLM-1001", "thread-1", FailingModel(messages=iter([])))
    assert client.get("/api/claims/CLM-1001").json()["status"] == "waiting"
    steps = client.get("/api/claims/CLM-1001/steps").json()
    assert [step["text"] for step in steps] == [main.NO_DECISION]


def test_a_claim_that_is_not_waiting_is_not_started(client):
    client.post("/api/claims/CLM-1001/start")
    with pytest.raises(RuntimeError, match="is in_progress, not waiting"):
        main.run("CLM-1001", "thread-1", stub())


def test_outcome(client):
    assert main.outcome("CLM-1001") == "CLM-1001: no decision, back in the queue"
    main.run(
        "CLM-1001",
        "t",
        stub(
            AIMessage(content="", tool_calls=[decide("approve", 1500)]),
            AIMessage(content="Approved, waiting for sign-off."),
        ),
    )
    assert main.outcome("CLM-1001") == "CLM-1001: approve $1,500.00, awaiting signoff"


def test_cli_works_the_waiting_claims_in_queue_order(client, monkeypatch, capsys):
    client.post("/api/claims/CLM-1002/start")
    worked = []
    monkeypatch.setattr(
        "agent.__main__.run", lambda claim_id, thread_id: worked.append(claim_id)
    )
    cli([])
    assert worked[:3] == ["CLM-1001", "CLM-1003", "CLM-1004"]
    assert len(worked) == 24
    assert "CLM-1001: no decision, back in the queue" in capsys.readouterr().out


def test_cli_works_one_claim(monkeypatch):
    worked = []
    monkeypatch.setattr(
        "agent.__main__.run", lambda claim_id, thread_id: worked.append(claim_id)
    )
    cli(["CLM-1003"])
    assert worked == ["CLM-1003"]


def test_model_name(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("MODEL_NAME", raising=False)
    assert main.model().model_name == "openai/gpt-6-luna"
    monkeypatch.setenv("MODEL_NAME", "openrouter/free")
    assert main.model().model_name == "openrouter/free"

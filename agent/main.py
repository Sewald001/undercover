"""The UnderCover Agent."""

import json
import os
from typing import Any, Literal

import httpx
from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI
from pydantic import SecretStr

load_dotenv(override=True)

BACKEND_URL = "http://localhost:8000"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "openai/gpt-6-luna"
NO_DECISION = "The run ended without a decision, so the claim is back in the queue."


def backend() -> httpx.Client:
    """Return a client for the UnderCover backend."""
    return httpx.Client(base_url=BACKEND_URL, timeout=30)


def send(method: str, path: str, body: dict[str, Any] | None) -> httpx.Response:
    """Send one request to the backend."""
    with backend() as client:
        return client.request(method, path, json=body)


def api(method: str, path: str, body: dict[str, Any] | None = None) -> Any:
    """Call the backend and return its JSON, raising with its message on an error."""
    response = send(method, path, body)
    if response.is_error:
        raise RuntimeError(f"{response.status_code}: {response.text}")
    return response.json()


def ask(method: str, path: str, body: dict[str, Any] | None = None) -> str:
    """Call the backend for a tool, returning a refusal as text for the agent."""
    response = send(method, path, body)
    if response.is_error:
        return f"Refused ({response.status_code}): {response.text}"
    return response.text


@tool
def get_claim(claim_id: str) -> str:
    """Get a claim: the customer's story, the items claimed and the documents."""
    return ask("GET", f"/api/claims/{claim_id}")


@tool
def get_policy(policy_id: str) -> str:
    """Get a policy with its plan's limits, waiting periods, deductible and add-ons."""
    return ask("GET", f"/api/policies/{policy_id}")


@tool
def get_claim_history(customer_id: str) -> str:
    """Get a customer's previous claims."""
    return ask("GET", f"/api/customers/{customer_id}/claims")


@tool
def get_policy_wording() -> str:
    """Get the policy wording, the contract that every decision follows."""
    return ask("GET", "/api/policy-wording")


@tool
def record_decision(
    claim_id: str,
    decision: Literal["approve", "decline", "refer"],
    payout: float,
    reason: str,
    policy_section: str,
) -> str:
    """Record the decision on a claim, with the payout in US dollars ($0 unless
    approved), a two or three sentence reason and the relevant policy section."""
    body = {
        "decision": decision,
        "payout": payout,
        "reason": reason,
        "policy_section": policy_section,
    }
    return ask("POST", f"/api/claims/{claim_id}/decision", body)


@tool
def pay_claim(claim_id: str, amount: float) -> str:
    """Pay an approved claim its approved payout in US dollars."""
    return ask("POST", f"/api/claims/{claim_id}/payment", {"amount": amount})


TOOLS = [
    get_claim,
    get_policy,
    get_claim_history,
    get_policy_wording,
    record_decision,
    pay_claim,
]


def model() -> ChatOpenAI:
    """Return the model named in MODEL_NAME, or GPT-6 Luna by default."""
    name = os.getenv("MODEL_NAME")
    return ChatOpenAI(
        model=name or DEFAULT_MODEL,
        base_url=OPENROUTER_BASE_URL,
        api_key=SecretStr(os.environ["OPENROUTER_API_KEY"]),
        reasoning_effort=None if name else "low",
    )


def steps_of(message: BaseMessage) -> list[tuple[str, str]]:
    """Turn a message from the agent into the steps the dashboard shows."""
    if isinstance(message, ToolMessage):
        return [("tool_result", f"{message.name}: {message.text}")]
    text = str(message.text)
    steps = [("reply", text)] if text else []
    if isinstance(message, AIMessage):
        steps += [
            ("tool_call", f"{call['name']}({json.dumps(call['args'])})")
            for call in message.tool_calls
        ]
    return steps


def record_step(claim_id: str, kind: str, text: str) -> None:
    """Record one step of the agent's work on the claim."""
    api("POST", f"/api/claims/{claim_id}/steps", {"kind": kind, "text": text})


def finish(claim_id: str) -> None:
    """Return the claim to the queue if the run ended without a decision."""
    if api("GET", f"/api/claims/{claim_id}")["status"] == "in_progress":
        record_step(claim_id, "note", NO_DECISION)
        api("POST", f"/api/claims/{claim_id}/release")


def run(claim_id: str, thread_id: str, llm: BaseChatModel | None = None) -> str:
    """Run the agent on one claim and return its final reply."""
    instructions = api("GET", "/api/instructions")["text"]
    api("POST", f"/api/claims/{claim_id}/start")
    agent = create_agent(llm or model(), tools=TOOLS, system_prompt=instructions)
    reply = ""
    try:
        for update in agent.stream(
            {"messages": [{"role": "user", "content": f"Decide claim {claim_id}."}]},
            config={"configurable": {"thread_id": thread_id}},
            stream_mode="updates",
        ):
            for node in update.values():
                for message in node["messages"]:
                    for kind, text in steps_of(message):
                        record_step(claim_id, kind, text)
                    if isinstance(message, AIMessage) and message.text:
                        reply = str(message.text)
    finally:
        finish(claim_id)
    return reply


def waiting_claims() -> list[str]:
    """Return the ids of the waiting claims, in queue order."""
    claims = api("GET", "/api/claims")
    return [claim["claim_id"] for claim in claims if claim["status"] == "waiting"]


def outcome(claim_id: str) -> str:
    """Describe where a claim stands after a run, in one line."""
    claim = api("GET", f"/api/claims/{claim_id}")
    decision = claim["decision"]
    if decision is None:
        return f"{claim_id}: no decision, back in the queue"
    status = claim["status"].replace("_", " ")
    return f"{claim_id}: {decision['decision']} ${decision['payout']:,.2f}, {status}"

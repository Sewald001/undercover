# Status

The claims pilot, built in phases from `docs/PLAN.md`.

## Built

- **Phase 1, data and read-only API:** a SQLite database seeded from `data/` (never `data/evals/`), and operations that read the queue, a claim, its steps, a policy with its plan, a customer's claim history, the policy wording and the handlers.
- **Phase 2, workflow and the payment rule:** operations to start a claim, record the agent's steps, record a decision, pay, sign off and release a claim. Claims move from waiting to in progress, then to decided, or to awaiting sign-off when an approved payout is over the $1,000 limit in `data/company.json`. The backend refuses to pay such a claim until a handler signs off, and signing off releases the payment.
- **Phase 3, the UnderCover Agent:** a LangChain agent on OpenRouter whose tools call the API: it reads the claim, policy, claim history and policy wording, records a decision with a reason and a policy section, and pays. Its instructions are in `backend/instructions.md`, served by the API. Each tool call, result and reply is recorded as a step. A refusal from the backend comes back to the agent as a message, and a run that ends without a decision returns the claim to the queue. First full run: 15 approved, 6 declined, 3 referred, 3 awaiting sign-off, in 2.5 minutes.
- **Phase 4, the dashboard's queue and instructions:** the queue with a count for each status, refreshed every three seconds, and the agent's instructions, read only, in the brand from `docs/BRAND.md` in light and dark mode.
- **Phase 5, the claim page:** each claim in full (story, items, documents, policy and claim history), the agent's decision with its reason and policy section, the payment's state, and the agent's steps, refreshed every two seconds while it works. A claim waiting for sign-off offers a handler picker and a sign-off button that releases the payment.

## Commands

- `npm run dev`: start the backend (port 8000) and the dashboard (localhost:5173). The backend creates and seeds `backend/undercover.db` on first start.
- `uv run -m agent`: work every waiting claim in queue order. Needs the backend running.
- `uv run -m agent CLM-1001`: work one claim. Uses `openai/gpt-6-luna` at low effort, or the model in `MODEL_NAME`, such as `openrouter/free`.
- `uv run -m backend.seed`: rebuild the database from `data/`, which clears every decision.
- `npm run check`: every check.

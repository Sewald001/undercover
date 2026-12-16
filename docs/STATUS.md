# Status

The claims pilot is built, from `docs/PLAN.md`.

## Built

- `backend/`: FastAPI and SQLite. The database is seeded from `data/`, never from `data/evals/`. The API reads the queue, a claim, its steps, a policy with its plan, a customer's claim history, the policy wording, the handlers and the agent's instructions. It also starts a claim, records the agent's steps and decision, pays, signs off and releases a claim.
- **The rules live in the backend.** A claim moves from waiting to in progress, then to decided, or to awaiting sign-off when an approved payout is over the $1,000 limit in `data/company.json`. The backend refuses to pay such a claim until a handler signs off, whatever the agent tries, and signing off releases the payment.
- `agent/`: the UnderCover Agent, a LangChain agent on OpenRouter. Its tools call the API: it reads the claim, policy, claim history and policy wording, records a decision with a two or three sentence reason and a policy section, and pays. Its instructions are in `backend/instructions.md`, served by the API. Each tool call, result and reply is recorded as a step. A refusal from the backend comes back to the agent as a message, and a run that ends without a decision, or fails, returns the claim to the queue.
- `dashboard/`: React. The queue with a count for each status; each claim in full with the agent's decision, its reason and the payment; the agent's steps, refreshed every two seconds while it works; sign-off for payouts over the limit; and the agent's instructions, read only. In the brand from `docs/BRAND.md`, in light and dark mode.
- `e2e/`: Playwright tests of the queue, a decided claim, the steps, the sign-off flow and the instructions page. They run their own backend (port 8001), with a fresh database in `e2e/undercover-e2e.db`, and their own dashboard (port 5174), so they never touch the working database.

The agent's first full run of the queue: 15 approved, 6 declined, 3 referred, with 3 of the approvals over $1,000 waiting for sign-off, in 2.5 minutes. It hasn't been scored against the handlers' decisions in `data/evals/`.

## Commands

- `npm run dev`: start the backend (port 8000) and the dashboard (localhost:5173). The backend creates and seeds `backend/undercover.db` on first start.
- `uv run -m agent`: work every waiting claim in queue order. Needs the backend running.
- `uv run -m agent CLM-1001`: work one claim. The agent uses `openai/gpt-6-luna` at low effort, or the model in `MODEL_NAME`, such as `openrouter/free`.
- `uv run -m backend.seed`: rebuild the database from `data/`, which clears every decision, step and payment.
- `npm run check`: every check, including the end-to-end tests.

## Insights

Open Insights from the dashboard. GET /api/insights refreshes every three seconds. Total claimed covers all requests. Approved includes paid and unpaid approvals. Paid counts recorded simulated payments. Awaiting sign-off counts payouts still held for a handler.

Select a waterfall bar to see its contributing claims and open a claim by ID. Clear the filter to restore the full list. Negative contributions remove amounts from the running balance. Referrals and waiting claims remain unresolved. Approval adjustments show net differences without assigning causes.

Use the slider or enter a dollar amount to compare mandatory review counts, dollar exposure, automatic eligibility and review rates. All approvals, even signed and paid ones, are compared against both thresholds. Only payouts strictly above a threshold count as reviews. Reset or reload to restore the company limit. Scenarios stay in the browser and estimate neither savings nor accuracy.

Verified with npm run check (43 Python tests, 26 dashboard tests and 9 browser tests). The browser suite also passed twice independently, including light and dark layouts at 375 and 1280 pixels. Simulating a $2,500 threshold left the $1,500 test payout blocked until handler sign-off. The working database checksum was unchanged.

# Plan: the claims pilot

Builds the pilot in `docs/SPEC.md`: a backend that holds the queue and enforces the rules, the UnderCover Agent that works claims through the backend's API, and a dashboard for the handlers. Six phases, each building on the last.

## Approach

- **The backend owns the rules.** The $1,000 sign-off limit, the claim statuses and what may happen in each status are enforced by the backend, not by the agent's instructions. The agent can try anything; the backend decides what's allowed. That is what makes "the system must block the payment, even if the agent tries to pay" true, and testable without a model.
- **SQLite through Python's built-in `sqlite3`.** SQLAlchemy isn't installed by `uv sync`, and the data is small with simple queries, so no ORM. Records that never change (claims as submitted, policies, customers, plans) are stored as JSON text by id. What changes (status, decision, payment, steps) gets its own columns and tables.
- **The agent sees only the API.** Its tools are thin wrappers over API calls, and its instructions are served by the backend, as `docs/TECH_STACK.md` requires. When the backend refuses something, such as a payment that needs sign-off, the tool returns the backend's message to the agent rather than raising. I checked that in LangChain 1.4.2 an error raised in a tool ends the whole run, so raising would crash the agent instead of showing the block working.
- **`data/evals/` and `data/security/` are never read.** The seed loads a fixed list of files by name. The tests check the queue against `data/claims.json` and never open `data/evals/`.
- **Steps from the agent's stream.** The runner streams the agent and posts each model reply and tool result to the backend as it happens. The dashboard polls every two seconds. Simpler than server-sent events, and fast enough for someone watching.
- **No new libraries.** Everything uses what `pyproject.toml` and `package.json` already have. The dashboard's three pages use hash routing rather than a router library. Components are split into small files to stay within ESLint's limits on file length, function length and complexity.

## Assumptions to review

1. **Statuses and the decision.** The queue's `open` becomes `waiting`. Starting a claim makes it `in_progress`. Recording a decision moves it on: decline and refer go to `decided`; an approve goes to `decided` when the payout is $1,000 or less, and to `awaiting_signoff` when it's more. The limit comes from `data/company.json`.
2. **Payment is tracked apart from the status.** An approved claim shows its payment as paid, not paid yet, or waiting for sign-off. The agent pays after approving. For a payout over the limit, the backend refuses until a handler signs off.
3. **Sign-off happens in the dashboard.** The spec needs a handler to sign off but has no sign-in, so the claim page offers a handler picker (from `data/handlers.json`) and a "Sign off" button. Signing off records the handler, the time and the payment, and the claim becomes `decided`.
4. **Payments are records only.** Paying writes a payment row and nothing else. Paying is refused when the claim isn't approved, when the amount differs from the approved payout, when it's already paid, or when the payout is over the limit and not signed off.
5. **Claim history, not the whole customer record.** The agent gets the customer's previous claims, not their address, phone or date of birth. It doesn't need them, and `data/README.md` marks customers as personal data. The dashboard shows the customer's name and history.
6. **A claim the agent doesn't decide goes back to `waiting`**, with a step that says so. That covers an agent that stops without deciding and a model call that fails partway, so no claim is left stuck `in_progress`. The error is still reported on the command line.
7. **The dashboard doesn't start the agent.** The agent runs from the command line, as `AGENTS.md` describes.
8. **The database looks after itself.** The backend creates and seeds `backend/undercover.db` on first start, so `npm run dev` works on a fresh clone. `uv run -m backend.seed` rebuilds it from `data/`, which wipes the agent's decisions. `*.db` is git-ignored.
9. **The instructions are a file the backend serves**, `backend/instructions.md`, read on each request. The dashboard shows them read only, with no way to edit them.
10. **The end-to-end tests use their own database and ports** (backend 8001, dashboard 5174), reseeded each run, so `npm run check` never touches the decisions in your working database.

## Not in this plan

The claims manual, sign-in, real payments and messages to customers (the spec's "Not for now"). Also not here: scoring the agent against `data/evals/`, starting the agent from the dashboard, and editing the instructions.

## Phase 1: Data and read-only API

The database, the seed and the operations that read it.

- `backend/db.py`: schema, connection (one per request) and seeding. The path comes from `UNDERCOVER_DB`, default `backend/undercover.db`.
- `backend/seed.py`: `uv run -m backend.seed` rebuilds the database.
- Operations: `list_claims` (the queue in order, with customer name, status and payout), `get_claim` (the claim in full with its decision and payment), `list_steps` (the agent's steps, kept apart so the agent never reads its own steps back), `get_policy` (the policy with its plan's limits and its add-ons), `get_claim_history` (a customer's previous claims), `get_policy_wording` and `list_handlers`.

Success criteria:

- [x] `uv run -m backend.seed` creates the database with 25 claims, all `waiting`
- [x] Starting the backend with no database creates and seeds one
- [x] `GET /api/claims` returns the 25 claims of `data/claims.json` in the same order, CLM-1001 first, each with id, customer name, type, summary, amount claimed and status
- [x] `GET /api/claims/CLM-1001` returns the story, items, documents, policy id and customer id, with no decision, payment or steps yet
- [x] `GET /api/policies/POL-2001` returns the Premium plan with a $50 deductible and its limits
- [x] `GET /api/customers/CUS-3001/claims` returns CLM-0412 and no address, phone or date of birth
- [x] `GET /api/policy-wording` returns the wording, starting "# UnderCover Travel Insurance: Policy Wording"
- [x] `GET /api/handlers` returns the three handlers
- [x] An unknown claim, policy or customer returns 404
- [x] A test confirms the queue holds exactly the claims in `data/claims.json` and not CLM-1901, without opening `data/evals/`
- [x] A test over the OpenAPI schema confirms every operation has an `operation_id`, a one-line docstring and no optional inputs
- [x] Tests run against a temporary database; `npm run check:python` passes

## Phase 2: Workflow and the payment rule

The operations that change a claim, with the rules enforced.

- `backend/instructions.md`: a placeholder, filled in Phase 3, served by `get_instructions`.
- Operations: `start_claim`, `record_step` (kind and text), `record_decision` (decision, payout, reason and policy section), `pay_claim` (the amount), `sign_off` (a handler id) and `release_claim` (in progress back to waiting).

Success criteria:

- [x] `start_claim` on a waiting claim sets it `in_progress`; on any other status it returns 409
- [x] `record_decision` is accepted only while `in_progress`, otherwise 409; a decline or refer must have a payout of $0 and an approve a payout above $0, otherwise 400
- [x] A decline sets the claim `decided` with no payment
- [x] An approve of $420 sets the claim `decided` with the payment not paid yet; `pay_claim` for $420 then records the payment
- [x] An approve of $1,500 sets the claim `awaiting_signoff`; `pay_claim` for $1,500 returns 403 with a message that the payment waits for a handler's sign-off, and no payment is recorded
- [x] `pay_claim` with an amount other than the approved payout returns 400; paying twice returns 409; paying a declined claim returns 409
- [x] `sign_off` by HND-01 on an `awaiting_signoff` claim records the payment, the handler and the time, and sets the claim `decided`; on any other status it returns 409; an unknown handler returns 404
- [x] `release_claim` returns an undecided `in_progress` claim to `waiting`
- [x] Steps come back in order from `list_steps`
- [x] `GET /api/instructions` returns the instructions text
- [x] `npm run check:python` passes with coverage at 80% or more

## Phase 3: The UnderCover Agent

The agent works claims through the API.

- Tools: `get_claim`, `get_policy`, `get_claim_history`, `get_policy_wording`, `record_decision` and `pay_claim`, each one API call. A refusal from the backend comes back to the agent as the tool's result.
- `run(claim_id, thread_id)`: fetches its instructions from the API, starts the claim and streams the agent, posting each tool call, tool result and reply as a step. Afterwards, whether the run finished or failed, a claim still `in_progress` is released with a step saying why.
- Instructions, from the policy wording: read the claim, policy, history and wording; check the trip dates, the cause, the documents, the filing window, the exclusions and the add-ons; approve, decline or refer (refer when it needs judgment or a missing document); work out the payout as section 10 sets out (eligible amounts, per-item limits, amounts already paid by others, the deductible, the benefit maximum); explain in two or three sentences and name the policy section; after approving, pay the approved amount, and if payment waits for sign-off, stop there.
- `agent/__main__.py`: `uv run -m agent` works every waiting claim in queue order and prints each decision; `uv run -m agent CLM-1001` works one.
- The model is `openai/gpt-6-luna` with low reasoning effort, or `MODEL_NAME` if set, as in the skeleton.

Success criteria:

- [x] Stub-model test: the agent reads the claim, policy, history and wording, approves $420 and pays it; the claim ends `decided` and paid, with its steps in order
- [x] Stub-model test: an approve over $1,000 whose payment is refused ends `awaiting_signoff` with no payment, and the refusal is a step
- [x] Stub-model test: a run that ends without a decision, and a run whose model call fails, both leave the claim `waiting` with a step that says why
- [x] Test: the command with no claim id works only the waiting claims, in queue order; with an id, it works that claim
- [x] No test calls a model
- [x] With the backend running, `uv run -m agent CLM-1001` decides CLM-1001 for real: `GET /api/claims/CLM-1001` shows a decision, a reason that names a policy section, and the steps
- [x] `uv run -m agent` then works the rest of the queue, leaving no claim `waiting` or `in_progress`, and at least one claim awaits sign-off if the agent approves one over $1,000. The course guide puts this at well under a cent with Luna at low effort, or nothing with `MODEL_NAME=openrouter/free`
- [x] `npm run check:python` passes

## Phase 4: Dashboard, the queue and the instructions

The look, the queue and the instructions page.

- `docs/BRAND.md` throughout: the fonts from Google Fonts, the colors, the surfaces and the tone, in light and dark mode (following the system setting).
- Queue page: every claim with id, customer, type, summary, amount claimed, status and payout, and a count for each status. Status colors: waiting Sapphire, in progress Terracotta, awaiting sign-off Champagne, decided Jade. Garnet is kept for problems. The page refreshes every few seconds, so it keeps up while the agent works.
- Instructions page: the agent's instructions, read only.
- `dashboard/src/api.ts`: a small typed client, with the money format ($1,250.00) alongside.

Success criteria:

- [x] Vitest: the queue renders rows and status counts from a stubbed API; the instructions page renders the text; money formats as $1,250.00
- [x] In the browser (Playwright MCP): the queue shows all 25 claims in order, with status badges in the brand colors and the counts matching the claims
- [x] In the browser: the instructions page shows the agent's instructions, with no way to edit them
- [x] In the browser: the fonts are Plus Jakarta Sans, Cormorant Garamond (one accent) and IBM Plex Mono, and dark mode uses the dark surfaces
- [x] `npm run check:ts` passes with coverage at 80% or more

## Phase 5: Dashboard, the claim page

Each claim in full, the agent's work step by step, and sign-off.

- The claim: the story, items, documents, the policy and its plan, and the customer's claim history.
- The decision: approve, decline or refer, the payout, the reason, the policy section, and the payment's state.
- The steps in order, refreshed every two seconds. Long tool results, such as the policy wording, start collapsed.
- For a claim awaiting sign-off: a handler picker and a "Sign off" button.

Success criteria:

- [x] Vitest: a decided claim shows its decision, reason, section and payment; the steps render in order; an awaiting-sign-off claim shows the sign-off control, and signing off calls the API and refreshes
- [x] In the browser: CLM-1001 shows the full claim, the agent's decision and its steps
- [x] In the browser: after `uv run -m backend.seed`, the steps of a claim appear one after another while `uv run -m agent CLM-1002` runs, without reloading the page
- [x] In the browser: a claim awaiting sign-off says the payment waits for a handler; after signing off as Dana Whitfield it shows `decided` and paid, and the queue agrees
- [x] `npm run check:ts` passes

## Phase 6: End-to-end tests and handover

- Playwright runs `uv run -m backend.seed` against a test database, then starts its own backend on port 8001 and dashboard on 5174. The dashboard's proxy target comes from an environment variable, defaulting to port 8000.
- End-to-end tests, with decisions recorded through the API rather than by a model: the queue lists 25 claims; a decided claim's page shows the decision and reason; the sign-off flow releases a payment; the instructions page shows the instructions. These replace the skeleton's health test.
- `docs/STATUS.md`: what's built and every command: `npm run dev`, `uv run -m backend.seed`, `uv run -m agent`, `uv run -m agent CLM-1001` and `npm run check`, and that the agent needs the backend running.

Success criteria:

- [ ] `npm run e2e` passes twice in a row, and the working database is unchanged afterwards
- [ ] `docs/STATUS.md` lists every command above and what each does
- [ ] `npm run check` passes in full

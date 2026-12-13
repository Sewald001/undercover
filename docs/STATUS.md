# Status

The claims pilot, built in phases from `docs/PLAN.md`.

## Built

- **Phase 1, data and read-only API:** a SQLite database seeded from `data/` (never `data/evals/`), and operations that read the queue, a claim, its steps, a policy with its plan, a customer's claim history, the policy wording and the handlers.
- `dashboard/`: still the skeleton page that shows whether the backend is up.
- `agent/`: still the skeleton agent.

## Commands

- `npm run dev`: start the backend (port 8000) and the dashboard (localhost:5173). The backend creates and seeds `backend/undercover.db` on first start.
- `uv run -m backend.seed`: rebuild the database from `data/`, which clears every decision.
- `npm run check`: every check.

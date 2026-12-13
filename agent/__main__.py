"""Work the claims queue: uv run -m agent, or uv run -m agent CLM-1001 for one claim."""

import sys

from agent.main import outcome, run, waiting_claims


def main(claim_ids: list[str]) -> None:
    """Work the given claims, or every waiting claim in queue order."""
    for claim_id in claim_ids or waiting_claims():
        print(f"{claim_id}: working", flush=True)
        run(claim_id, claim_id)
        print(outcome(claim_id), flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])

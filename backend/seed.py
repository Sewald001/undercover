"""Rebuild the database from data/: uv run -m backend.seed."""

from backend.db import db_path, seed

if __name__ == "__main__":
    seed(db_path())
    print(f"Seeded {db_path()} from data/")

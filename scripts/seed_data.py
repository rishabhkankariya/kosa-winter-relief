"""Seed realistic Indian winter shelters (with Mappls eLocs) & bundles into DynamoDB."""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from src.lib.db import ensure_tables, get_clients, seed_sample_data  # noqa: E402

if __name__ == "__main__":
    res, cli = get_clients()
    ensure_tables(cli)
    seed_sample_data(res)
    print("Seeded Kosa DynamoDB tables successfully.")

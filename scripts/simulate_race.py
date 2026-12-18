"""Parallel concurrency verification script against the authenticated Kosa API."""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor
import httpx

API_URL = os.getenv("KOSA_API_URL", "http://127.0.0.1:8000")


def get_volunteer_token() -> str:
    resp = httpx.post(
        f"{API_URL}/auth/login",
        json={
            "email": os.getenv("KOSA_VOL_EMAIL", "rohan@kosa.in"),
            "password": os.getenv("KOSA_VOL_PASS", "KosaVol#2026"),
        },
        timeout=10.0,
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def claim_as(args: tuple[int, str]):
    idx, token = args
    resp = httpx.post(
        f"{API_URL}/bundles/bd-blankets-gate4/claim",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "volunteer_name": f"Volunteer-{idx}",
            "qty": 25,
            "target_shelter_id": "sh-mori-gate",
        },
        timeout=10.0,
    )
    return idx, resp.status_code, resp.json()


if __name__ == "__main__":
    tok = get_volunteer_token()
    with ThreadPoolExecutor(max_workers=6) as pool:
        for idx, code, body in pool.map(claim_as, [(i, tok) for i in range(1, 7)]):
            print(f"Volunteer {idx}: HTTP {code} -> {body}")

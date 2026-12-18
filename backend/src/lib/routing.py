"""Real road-network turn-by-turn routing via OpenStreetMap OSRM (no API key needed)."""

from __future__ import annotations

import os
import time
from typing import Any
import httpx

from .geo import haversine_km

_ROUTE_CACHE: dict[tuple[float, float, float, float], tuple[float, dict[str, Any]]] = {}
_TTL_SEC = 600.0


def fetch_osrm_route(
    origin_lat: float, origin_lng: float, dest_lat: float, dest_lng: float
) -> dict[str, Any]:
    """Return real street polyline coordinates ([lat, lng]), distance_km, duration_min, and road summary."""
    fallback_dist = haversine_km(origin_lat, origin_lng, dest_lat, dest_lng)
    fallback = {
        "coordinates": [[origin_lat, origin_lng], [dest_lat, dest_lng]],
        "distance_km": round(fallback_dist, 2),
        "duration_min": max(2, round(fallback_dist * 3.0)),
        "road_summary": "Direct Relief Corridor",
        "is_live": False,
    }

    if os.getenv("KOSA_DISABLE_ROUTING", "0") == "1":
        return fallback

    key = (
        round(origin_lat, 4),
        round(origin_lng, 4),
        round(dest_lat, 4),
        round(dest_lng, 4),
    )
    now = time.time()
    if key in _ROUTE_CACHE and (now - _ROUTE_CACHE[key][0]) < _TTL_SEC:
        return _ROUTE_CACHE[key][1]

    try:
        url = (
            f"https://router.project-osrm.org/route/v1/driving/"
            f"{origin_lng},{origin_lat};{dest_lng},{dest_lat}"
        )
        resp = httpx.get(
            url,
            params={"overview": "full", "geometries": "geojson", "steps": "true"},
            headers={"User-Agent": "KosaWinterRelief/1.0"},
            timeout=5.0,
        )
        resp.raise_for_status()
        routes = resp.json().get("routes", [])
        if not routes:
            return fallback

        rt = routes[0]
        raw_coords = rt.get("geometry", {}).get("coordinates", [])
        coords = [[float(c[1]), float(c[0])] for c in raw_coords if len(c) >= 2]
        if len(coords) < 2:
            return fallback

        roads: list[str] = []
        for leg in rt.get("legs", []):
            for step in leg.get("steps", []):
                nm = str(step.get("name", "")).strip()
                if nm and (not roads or roads[-1] != nm):
                    roads.append(nm)
                if len(roads) >= 4:
                    break

        data = {
            "coordinates": coords,
            "distance_km": round(float(rt.get("distance", fallback_dist * 1000)) / 1000.0, 2),
            "duration_min": max(1, round(float(rt.get("duration", 120)) / 60.0)),
            "road_summary": " → ".join(roads) if roads else "City Road Network",
            "is_live": True,
        }
        _ROUTE_CACHE[key] = (now, data)
        return data
    except Exception:
        return fallback

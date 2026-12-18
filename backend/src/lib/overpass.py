"""Live real-world Indian shelter, Gurudwara & community hub lookup via OpenStreetMap Overpass."""

from __future__ import annotations

import time
from typing import Any
import httpx

from .geo import haversine_km

_CACHE: dict[tuple[float, float], tuple[float, list[dict[str, Any]]]] = {}
_TTL_SEC = 600.0


_EXCLUDE_WORDS = (
    "wedding",
    "marriage",
    "banquet",
    "party",
    "palace",
    "mall",
    "hotel",
    "resort",
    "club",
    "cinema",
)


def _is_excluded_name(name: str) -> bool:
    low = name.lower()
    return any(w in low for w in _EXCLUDE_WORDS)


def fetch_live_osm_shelters(lat: float, lng: float, radius_m: int = 8000) -> list[dict[str, Any]]:
    """Query Overpass API for real nearby shelters, social facilities, Gurudwaras & community centers."""
    key = (round(lat, 2), round(lng, 2))
    now = time.time()
    if key in _CACHE and (now - _CACHE[key][0]) < _TTL_SEC:
        return _CACHE[key][1]

    query = f"""
    [out:json][timeout:4];
    (
      nwr["amenity"~"^(social_facility|shelter|community_centre)$"](around:{radius_m},{lat},{lng});
      nwr["amenity"="place_of_worship"]["religion"="sikh"](around:{radius_m},{lat},{lng});
    );
    out center 15;
    """
    elements: list[dict[str, Any]] = []
    headers = {"User-Agent": "KosaWinterRelief/1.0"}
    try:
        resp = httpx.post(
            "https://overpass-api.de/api/interpreter",
            data={"data": query},
            headers=headers,
            timeout=4.0,
        )
        resp.raise_for_status()
        elements = resp.json().get("elements", [])
    except Exception:
        elements = []

    results: list[dict[str, Any]] = []
    seen_names: set[str] = set()
    for el in elements:
        tags = el.get("tags", {})
        name = tags.get("name") or tags.get("name:en")
        if not name or name in seen_names or _is_excluded_name(name):
            continue
        center = el.get("center") or {}
        raw_lat = el.get("lat") if el.get("lat") is not None else center.get("lat")
        raw_lon = el.get("lon") if el.get("lon") is not None else center.get("lon")
        if raw_lat is None or raw_lon is None:
            continue
        seen_names.add(name)
        elat = float(raw_lat)
        elng = float(raw_lon)
        addr_parts = [
            tags.get("addr:street"),
            tags.get("addr:suburb"),
            tags.get("addr:city"),
        ]
        landmark = ", ".join(p for p in addr_parts if p) or "OpenStreetMap Location"
        is_gurudwara = tags.get("religion") == "sikh"
        results.append(
            {
                "shelter_id": f"osm-{el['id']}",
                "name": name,
                "eloc": "",
                "lat": elat,
                "lng": elng,
                "landmark": landmark,
                "beds_open": None,
                "blankets_needed": None,
                "meals_needed": None,
                "capacity_verified": False,
                "data_source": "OpenStreetMap Directory",
                "tags": ["men", "women", "food"] if is_gurudwara else ["men", "family"],
                "shelter_type": "Gurudwara Langar & Hall" if is_gurudwara else "Community Hub",
                "helpline": tags.get("phone") or "112",
                "facilities": (
                    ["Langar / Community Kitchen", "Drinking Water", "Restrooms"]
                    if is_gurudwara
                    else ["Public Community Hub", "Emergency Dial 112"]
                ),
                "last_served_at": None,
                "hindi_summary": f"{name} aapke paas sthit hai. Kripya uplabdhata ke liye sthaniya madad ya 112 par sampark karein.",
                "distance_km": haversine_km(lat, lng, elat, elng),
                "is_live": True,
            }
        )
        if len(results) >= 6:
            break

    # Fast Nominatim bounded fallback when Overpass is slow or unavailable
    if not results:
        delta = max(0.08, radius_m / 111000.0)
        viewbox = f"{lng - delta},{lat + delta},{lng + delta},{lat - delta}"
        for term, is_food_hub in (
            ("Night Shelter", False),
            ("Rain Basera", False),
            ("Gurudwara", True),
            ("Dharamshala", False),
        ):
            if len(results) >= 6:
                break
            try:
                nresp = httpx.get(
                    "https://nominatim.openstreetmap.org/search",
                    params={
                        "format": "json",
                        "q": term,
                        "viewbox": viewbox,
                        "bounded": 1,
                        "countrycodes": "in",
                        "limit": 4,
                    },
                    headers=headers,
                    timeout=5.0,
                )
                nresp.raise_for_status()
                for item in nresp.json():
                    parts = [p.strip() for p in str(item.get("display_name", "")).split(",") if p.strip()]
                    if not parts:
                        continue
                    title = parts[0]
                    if _is_excluded_name(title):
                        continue
                    if len(parts) > 1 and title.lower() in {"gurudwara", "community centre", "shelter", "night shelter", "dharamshala"}:
                        title = f"{parts[0]} · {parts[1]}"
                    if title in seen_names:
                        continue
                    seen_names.add(title)
                    elat = float(item["lat"])
                    elng = float(item["lon"])
                    landmark = ", ".join(parts[1:4]) or "OpenStreetMap Location"
                    results.append(
                        {
                            "shelter_id": f"osm-{item.get('place_id', len(results))}",
                            "name": title,
                            "eloc": "",
                            "lat": elat,
                            "lng": elng,
                            "landmark": landmark,
                            "beds_open": None,
                            "blankets_needed": None,
                            "meals_needed": None,
                            "capacity_verified": False,
                            "data_source": "OpenStreetMap Directory",
                            "tags": ["men", "women", "food"] if is_food_hub else ["men", "family"],
                            "shelter_type": "Gurudwara Langar & Hall" if is_food_hub else "Community Shelter / Hub",
                            "helpline": "112",
                            "facilities": (
                                ["Community Kitchen / Langar", "Drinking Water", "Restrooms"]
                                if is_food_hub
                                else ["Public Relief Location", "Emergency Dial 112"]
                            ),
                            "last_served_at": None,
                            "hindi_summary": f"{title} aapke paas sthit hai. Kripya sthan par jaakar ya 112 par sampark karke uplabdhata dekhein.",
                            "distance_km": haversine_km(lat, lng, elat, elng),
                            "is_live": True,
                        }
                    )
                    if len(results) >= 6:
                        break
            except Exception:
                continue

    results.sort(key=lambda x: x["distance_km"])
    if results:
        _CACHE[key] = (now, results)
    return results

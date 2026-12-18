"""Live winter weather & cold-wave alert lookup via Open-Meteo (no API key required)."""

from __future__ import annotations

import os
import time
from typing import Any
import httpx

_CACHE: dict[tuple[float, float], tuple[float, dict[str, Any]]] = {}
_TTL_SEC = 600.0


def fetch_live_weather(lat: float, lng: float) -> dict[str, Any]:
    """Fetch current temperature, feels-like temp, wind speed & cold-wave alert level."""
    if os.getenv("KOSA_DISABLE_WEATHER", "0") == "1":
        return {
            "temp_c": 8.4,
            "feels_like_c": 6.2,
            "wind_kmh": 11.0,
            "alert_level": "COLD_WAVE",
            "is_live": False,
        }

    key = (round(lat, 2), round(lng, 2))
    now = time.time()
    if key in _CACHE and (now - _CACHE[key][0]) < _TTL_SEC:
        return _CACHE[key][1]

    try:
        resp = httpx.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lng,
                "current": "temperature_2m,apparent_temperature,wind_speed_10m",
                "timezone": "Asia/Kolkata",
            },
            timeout=5.0,
        )
        resp.raise_for_status()
        cur = resp.json().get("current", {})
        temp_c = float(cur.get("temperature_2m", 10.0))
        feels_like_c = float(cur.get("apparent_temperature", temp_c))
        wind_kmh = float(cur.get("wind_speed_10m", 8.0))
        alert_level = (
            "CRITICAL" if feels_like_c <= 7.0 else "COLD_WAVE" if feels_like_c <= 13.0 else "MILD"
        )
        data = {
            "temp_c": round(temp_c, 1),
            "feels_like_c": round(feels_like_c, 1),
            "wind_kmh": round(wind_kmh, 1),
            "alert_level": alert_level,
            "is_live": True,
        }
        _CACHE[key] = (now, data)
        return data
    except Exception:
        return {
            "temp_c": 9.0,
            "feels_like_c": 7.5,
            "wind_kmh": 10.0,
            "alert_level": "COLD_WAVE",
            "is_live": False,
        }

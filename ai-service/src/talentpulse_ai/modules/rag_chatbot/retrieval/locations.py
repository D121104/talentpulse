from __future__ import annotations

import re
import unicodedata

# Explicit aliases only: never match a city name inside a street or business name.
_CITY_ALIASES = {
    "ha noi": "ha noi",
    "hanoi": "ha noi",
    "ho chi minh": "ho chi minh",
    "hcm": "ho chi minh",
    "hcmc": "ho chi minh",
    "sai gon": "ho chi minh",
    "saigon": "ho chi minh",
    "da nang": "da nang",
    "danang": "da nang",
    "hai phong": "hai phong",
    "haiphong": "hai phong",
    "can tho": "can tho",
    "cantho": "can tho",
    "hue": "hue",
}
LOCATION_KEYS_FIELD = "location_keys_v1"


def location_key(value: str) -> str:
    folded = unicodedata.normalize("NFKD", value.casefold().replace("đ", "d"))
    folded = "".join(char for char in folded if not unicodedata.combining(char))
    folded = re.sub(r"\s*([,:])\s*", r"\1", folded)
    folded = " ".join(folded.split()).strip()
    city = re.sub(r"^(?:thanh pho|tp\.?|city of)\s+", "", folded)
    return _CITY_ALIASES.get(city, folded)


def location_keys(value: str | None) -> list[str]:
    """Index exact addresses plus recognized city components, not arbitrary tokens."""
    if not value or not value.strip():
        return []
    keys = [location_key(value)]
    if ":" in value:
        # City-prefixed canonical format: later street components are not cities.
        component = value.split(":", 1)[0]
    else:
        components = value.split(",")
        if location_key(components[-1]) in {"viet nam", "vietnam", "vn"}:
            components = components[:-1]
        component = components[-1] if components else ""
    city = location_key(component)
    if city in _CITY_ALIASES.values() and city not in keys:
        keys.append(city)
    return keys

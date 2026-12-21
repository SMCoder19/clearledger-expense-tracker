"""Exchange rates: live Frankfurter (ECB) data, cached in Postgres, with offline fallback."""

from __future__ import annotations

import json
import os
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Optional

from .constants import FALLBACK_USD_RATES

CACHE_TTL = timedelta(hours=6)


def _rebase(usd_rates: dict[str, float], base: str) -> dict[str, float]:
    base_in_usd = usd_rates.get(base, 1.0)
    out = {code: rate / base_in_usd for code, rate in usd_rates.items()}
    out[base] = 1.0
    return out


def _bundle(usd_rates: dict[str, float], base: str, rate_date: str, source: str, provider: str, fetched_at) -> dict:
    return {"base_currency": base, "rates": _rebase(usd_rates, base), "rate_date": rate_date,
            "source": source, "provider": provider, "fetched_at": str(fetched_at)}


def fetch_live_usd_rates(api_url: Optional[str] = None, timeout: float = 5.0) -> Optional[tuple[dict, str]]:
    api_url = api_url or os.environ.get("EXCHANGE_RATE_API_URL", "https://api.frankfurter.app")
    if api_url == "disabled":
        return None
    try:
        req = urllib.request.Request(f"{api_url.rstrip('/')}/latest?from=USD",
                                     headers={"User-Agent": "clearledger-streamlit"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (fixed https URL)
            data = json.loads(resp.read().decode("utf-8"))
        rates = {k.upper(): float(v) for k, v in data.get("rates", {}).items()
                 if isinstance(v, (int, float)) and v > 0}
        if not rates:
            return None
        rates["USD"] = 1.0
        return rates, data.get("date") or datetime.now(timezone.utc).date().isoformat()
    except Exception:
        return None


def get_rates(store, base: str = "USD", force_refresh: bool = False) -> dict:
    base = (base or "USD").upper()
    cached = store.cached_usd_rates()
    fetched_at = max((r["fetched_at"] for r in cached), default=None)
    rate_date = cached[0]["rate_date"] if cached else None
    fresh = fetched_at is not None and datetime.now(timezone.utc) - fetched_at < CACHE_TTL

    def from_cache() -> dict:
        usd = dict(FALLBACK_USD_RATES)
        usd.update({r["quote_currency"]: float(r["rate"]) for r in cached})
        return _bundle(usd, base, rate_date, "cached", cached[0]["provider"] or "frankfurter", fetched_at)

    if not force_refresh and fresh and len(cached) >= 10:
        return from_cache()

    live = fetch_live_usd_rates()
    if live:
        rates, live_date = live
        try:
            store.save_usd_rates(rates, live_date)
        except Exception:
            pass
        usd = dict(FALLBACK_USD_RATES)
        usd.update(rates)
        return _bundle(usd, base, live_date, "live", "frankfurter (ECB)", datetime.now(timezone.utc).isoformat())

    if cached and rate_date:
        return from_cache()
    return _bundle(dict(FALLBACK_USD_RATES), base, "reference", "fallback", "built-in reference table",
                   datetime.now(timezone.utc).isoformat())

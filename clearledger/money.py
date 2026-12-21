"""Decimal-safe money helpers working in integer minor units (port of src/lib/money.ts)."""

from __future__ import annotations

import math
import re
import sys
from typing import Iterable, Optional

from .constants import CURRENCIES

_EPS = sys.float_info.epsilon
MAX_AMOUNT = 999_999_999_999


def minor_units(code: str) -> int:
    return CURRENCIES.get((code or "USD").upper(), ("", "", 2))[2]


def to_minor(amount: float, code: str) -> int:
    # Matches JS Math.round((amount + EPSILON) * factor): rounds half towards +infinity.
    return math.floor((amount + _EPS) * 10 ** minor_units(code) + 0.5)


def from_minor(minor: int, code: str) -> float:
    return minor / 10 ** minor_units(code)


def round_money(amount: float, code: str) -> float:
    return from_minor(to_minor(amount, code), code)


def sum_money(amounts: Iterable[float], code: str) -> float:
    return from_minor(sum(to_minor(a, code) for a in amounts if math.isfinite(a)), code)


def sub_money(a: float, b: float, code: str) -> float:
    return from_minor(to_minor(a, code) - to_minor(b, code), code)


def add_money(a: float, b: float, code: str) -> float:
    return from_minor(to_minor(a, code) + to_minor(b, code), code)


def _decimal_error(code: str) -> str:
    mu = minor_units(code)
    return f"{code} does not allow decimal places." if mu == 0 else f"Use at most {mu} decimal places for {code}."


def parse_positive_amount(raw: str, code: str) -> tuple[Optional[float], Optional[str]]:
    """Return (value, error). Rejects zero, negatives, junk and excess precision."""
    cleaned = (raw or "").strip().replace(",", "")
    if not cleaned:
        return None, "Amount is required."
    if cleaned.startswith("-"):
        return None, "Amount must be greater than zero."
    if not re.fullmatch(r"\d+(\.\d+)?", cleaned):
        return None, "Enter a valid positive number."
    if "." in cleaned and len(cleaned.split(".")[1]) > minor_units(code):
        return None, _decimal_error(code)
    num = float(cleaned)
    if num <= 0:
        return None, "Amount must be greater than zero."
    if num > MAX_AMOUNT:
        return None, "Amount exceeds the maximum supported limit."
    return round_money(num, code), None


def parse_signed_amount(raw: str, code: str) -> tuple[float, Optional[str]]:
    """Optional signed amount (e.g. opening balance). Empty means 0."""
    cleaned = (raw or "").strip().replace(",", "")
    if not cleaned:
        return 0.0, None
    if not re.fullmatch(r"-?\d+(\.\d+)?", cleaned):
        return 0.0, "Enter a valid number."
    if "." in cleaned and len(cleaned.split(".")[1]) > minor_units(code):
        return 0.0, _decimal_error(code)
    num = float(cleaned)
    if abs(num) > MAX_AMOUNT:
        return 0.0, "Amount exceeds the maximum supported limit."
    return round_money(num, code), None


def conversion_rate(src: str, dst: str, bundle: Optional[dict]) -> Optional[float]:
    """bundle['rates'][code] = units of code per 1 bundle['base_currency']."""
    src, dst = src.upper(), dst.upper()
    if src == dst:
        return 1.0
    if not bundle or not bundle.get("rates"):
        return None
    base = bundle["base_currency"].upper()
    r_from = 1.0 if src == base else bundle["rates"].get(src)
    r_to = 1.0 if dst == base else bundle["rates"].get(dst)
    if not r_from or not r_to or r_from <= 0 or r_to <= 0:
        return None
    return r_to / r_from


def convert(amount: float, src: str, dst: str, bundle: Optional[dict]) -> float:
    rate = conversion_rate(src, dst, bundle)
    if rate is None:
        return round_money(amount, src)
    return round_money(amount * rate, dst)


def display_amount(tx: dict, target: str, bundle: Optional[dict]) -> tuple[float, str, float, str]:
    """Convert a stored transaction into the display currency without altering originals.

    Returns (amount, currency, rate, source).
    """
    target = target.upper()
    orig = tx["currency_original"].upper()
    base = tx["base_currency"].upper()
    if target == orig:
        return round_money(tx["amount_original"], target), target, 1.0, "original"
    if target == base:
        return round_money(tx["amount_base"], target), target, tx["exchange_rate"], tx["exchange_rate_source"]
    src_label = (bundle or {}).get("source", "cached")
    r = conversion_rate(orig, target, bundle)
    if r is not None:
        return round_money(tx["amount_original"] * r, target), target, r, src_label
    r = conversion_rate(base, target, bundle)
    if r is not None:
        return round_money(tx["amount_base"] * r, target), target, r, src_label
    return round_money(tx["amount_original"], orig), orig, 1.0, "unconverted"


def fmt(amount: float, code: str, signed: bool = False, compact: bool = False) -> str:
    code = (code or "USD").upper()
    symbol = CURRENCIES.get(code, ("", code + " ", 2))[1]
    mu = minor_units(code)
    neg = amount < 0 and to_minor(amount, code) != 0
    a = abs(amount)
    if compact and a >= 1000:
        for div, suffix in ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")):
            if a >= div:
                body = f"{a / div:.1f}".rstrip("0").rstrip(".") + suffix
                break
    elif code == "INR":
        body = _indian_grouping(a, mu)
    else:
        body = f"{a:,.{mu}f}"
    out = f"{symbol}{body}"
    if neg:
        return "-" + out
    if signed and amount > 0:
        return "+" + out
    return out


def _indian_grouping(a: float, mu: int) -> str:
    whole, _, frac = f"{a:.{mu}f}".partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups + [tail])
    return whole + ("." + frac if frac else "")

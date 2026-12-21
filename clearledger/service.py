"""Business rules shared by the views: transaction building, CSV export."""

from __future__ import annotations

import csv
import io
import re
from datetime import date
from typing import Optional

from .constants import CADENCES, PAYMENT_METHODS, TX_TYPES
from .money import display_amount, parse_positive_amount, round_money
from .rates import get_rates


def build_transaction(store, profile: dict, form: dict) -> tuple[Optional[dict], Optional[str]]:
    """Validate form input and snapshot the exchange rate into the user's base currency.

    form keys: title, transaction_type, category_id, amount (str), currency, transaction_date (date),
               payment_method, notes, manual_rate (str, optional)
    """
    title = (form.get("title") or "").strip()[:120]
    if not title:
        return None, "Title is required."
    ttype = form.get("transaction_type")
    if ttype not in TX_TYPES:
        return None, "Choose expense or income."
    if not form.get("category_id"):
        return None, "Choose a category."
    cur = (form.get("currency") or "").upper()
    amount, err = parse_positive_amount(str(form.get("amount") or ""), cur)
    if err:
        return None, err
    tx_date = form.get("transaction_date")
    if not isinstance(tx_date, date):
        return None, "Enter a valid transaction date."
    method = form.get("payment_method") or ""
    if method not in PAYMENT_METHODS:
        return None, "Invalid payment method."

    base = profile["preferred_currency"]
    rate, rate_date, source = 1.0, None, "identity"
    if cur != base:
        manual = (form.get("manual_rate") or "").strip()
        if manual:
            try:
                rate = float(manual)
            except ValueError:
                return None, "Exchange rate must be a positive number."
            if not (0 < rate <= 1_000_000):
                return None, "Exchange rate must be a positive number."
            source, rate_date = "manual", tx_date.isoformat()
        else:
            bundle = get_rates(store, cur)
            fetched = bundle["rates"].get(base)
            if not fetched or fetched <= 0:
                return None, f"Exchange rate unavailable for {cur} to {base}."
            rate = fetched
            source = "live" if bundle["source"] == "live" else "cached"
            rate_date = tx_date.isoformat() if bundle["rate_date"] == "reference" else bundle["rate_date"]

    return {
        "title": title,
        "transaction_type": ttype,
        "category_id": form["category_id"],
        "amount_original": amount,
        "currency_original": cur,
        "amount_base": round_money(amount * rate, base),
        "base_currency": base,
        "exchange_rate": rate,
        "exchange_rate_date": rate_date,
        "exchange_rate_source": source,
        "payment_method": method,
        "transaction_date": tx_date.isoformat(),
        "notes": (form.get("notes") or "").strip()[:500],
    }, None


def valid_cadence(c: Optional[str]) -> Optional[str]:
    return c if c in CADENCES else None


def _csv_cell(value) -> str:
    if value is None:
        return ""
    s = str(value)
    # Neutralise spreadsheet formula injection.
    if re.match(r"^[=+\-@\t\r]", s):
        s = "'" + s
    return s


def transactions_csv(txs: list[dict], cats: dict[str, dict], cur: str, bundle: Optional[dict]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(["Date", "Title", "Type", "Category", "Payment Method", "Original Amount", "Original Currency",
                f"Display Amount ({cur})", "Display Currency", "Exchange Rate", "Rate Source", "Notes"])
    for t in txs:
        amt, dcur, rate, src = display_amount(t, cur, bundle)
        w.writerow([_csv_cell(v) for v in (
            t["transaction_date"], t["title"], t["transaction_type"],
            cats.get(t["category_id"], {}).get("name", "Uncategorized"), t["payment_method"],
            t["amount_original"], t["currency_original"], amt, dcur, rate, src, t["notes"])])
    return buf.getvalue()

from datetime import date, datetime, timezone

from clearledger import calc
from clearledger import dates as D
from clearledger.auth import hash_password, verify_password
from clearledger.money import (convert, display_amount, fmt, parse_positive_amount, parse_signed_amount,
                               round_money, sum_money)
from clearledger.service import _csv_cell, transactions_csv


def tx(d, amount, ttype="expense", cat="c1", cur="USD", base="USD", base_amt=None, rate=1.0):
    return {"id": f"{d}-{amount}", "transaction_date": d, "transaction_type": ttype, "category_id": cat,
            "amount_original": amount, "currency_original": cur, "amount_base": base_amt or amount,
            "base_currency": base, "exchange_rate": rate, "exchange_rate_source": "identity",
            "title": "t", "payment_method": "", "notes": ""}


def test_money_rounding_and_sums():
    assert sum_money([0.1, 0.2], "USD") == 0.3
    assert round_money(1.005, "USD") == 1.01
    assert round_money(10.5, "JPY") == 11
    assert fmt(1234567.5, "INR") == "₹12,34,567.50"
    assert fmt(-5, "USD") == "-$5.00"
    assert fmt(5, "USD", signed=True) == "+$5.00"


def test_amount_parsing():
    assert parse_positive_amount("1,250.50", "USD") == (1250.5, None)
    assert parse_positive_amount("0", "USD")[1]
    assert parse_positive_amount("-3", "USD")[1]
    assert parse_positive_amount("1.5", "JPY")[1] == "JPY does not allow decimal places."
    assert parse_positive_amount("1.234", "USD")[1] == "Use at most 2 decimal places for USD."
    assert parse_signed_amount("", "USD") == (0.0, None)
    assert parse_signed_amount("-20.5", "USD") == (-20.5, None)


def test_conversion():
    bundle = {"base_currency": "USD", "rates": {"USD": 1, "INR": 80, "EUR": 0.5}, "source": "live"}
    assert convert(10, "USD", "INR", bundle) == 800
    assert convert(10, "EUR", "INR", bundle) == 1600
    t = tx("2026-12-01", 100, cur="EUR", base="INR", base_amt=9000, rate=90)
    assert display_amount(t, "EUR", bundle)[0] == 100      # original wins
    assert display_amount(t, "INR", bundle)[0] == 9000     # stored base snapshot wins
    assert display_amount(t, "USD", bundle)[0] == 200      # live rate from original
    assert display_amount(t, "GBP", None)[3] == "unconverted"


def test_dates():
    assert D.shift_month("2026-01", -1) == "2025-12"
    assert D.days_in_month("2028-02") == 29
    assert D.next_due(date(2026, 1, 31), "monthly") == date(2026, 2, 28)
    assert D.next_due(date(2028, 2, 29), "yearly") == date(2029, 2, 28)
    assert D.recent_months("2026-02", 3) == ["2025-12", "2026-01", "2026-02"]


def test_summary_budget_and_insights():
    txs = [tx("2026-12-02", 50), tx("2026-12-03", 30, cat="c2"), tx("2026-12-01", 500, "income", "i1"),
           tx("2026-11-02", 40), tx("2026-11-20", 999)]
    cats = {"c1": {"name": "Food"}, "c2": {"name": "Travel"}, "i1": {"name": "Salary"}}
    s = calc.monthly_summary(txs, "2026-12", "USD", None)
    assert (s["income"], s["expenses"], s["net"]) == (500, 80, 420)
    profile = {"default_monthly_budget": 100, "default_monthly_budget_currency": "USD", "timezone": "UTC"}
    b = calc.budget_summary([], "2026-12", 80, profile, "USD", None)
    assert b["status"] == "near_limit" and b["remaining"] == 20 and b["source"] == "default"
    b2 = calc.budget_summary([{"month_key": "2026-12", "amount": 60, "currency_code": "USD"}], "2026-12", 80,
                             profile, "USD", None)
    assert b2["status"] == "over_budget"
    assert calc.triggered_thresholds(80, [100, 75, 90]) == [75]

    now = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)
    r = calc.insights_report(txs, cats, [], "2026-12", profile, "USD", None, now=now)
    assert r["partial"] and r["elapsed"] == 10
    assert r["prev_comparable"] == 40           # Nov 20 excluded: only days 1-10 compared
    assert r["change_pct"] == 100.0
    assert r["highest"]["name"] == "Food"
    texts = " ".join(o["text"] for o in r["observations"])
    assert "Food is your largest expense category" in texts
    assert "Travel spending started from zero" in texts


def test_password_hash_roundtrip():
    h = hash_password("correct horse")
    assert verify_password("correct horse", h)
    assert not verify_password("wrong", h)
    assert not verify_password("x", "garbage")


def test_csv_injection_guard():
    assert _csv_cell("=SUM(A1)") == "'=SUM(A1)"
    out = transactions_csv([tx("2026-12-02", 5)], {"c1": {"name": "Food"}}, "USD", None)
    assert out.splitlines()[1].startswith("2026-12-02,t,expense,Food")

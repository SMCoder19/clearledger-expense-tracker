"""Integration tests against a real Postgres.

Uses DATABASE_URL if set (point it at a throwaway database), otherwise starts a
temporary local server with the `pgserver` package. Skipped when neither is available.
"""

import os
import tempfile
from datetime import date

import pytest

os.environ.setdefault("EXCHANGE_RATE_API_URL", "disabled")  # keep tests offline


@pytest.fixture(scope="module")
def db_url():
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        yield url
        return
    pgserver = pytest.importorskip("pgserver")
    tmp = tempfile.mkdtemp(prefix="clearledger-pg-")
    srv = pgserver.get_server(tmp, cleanup_mode="stop")
    yield srv.get_uri()
    srv.cleanup()


@pytest.fixture(scope="module")
def store(db_url):
    from clearledger.db import Store
    s = Store(db_url)
    with s.tx() as c:
        c.execute("truncate clearledger.users, clearledger.exchange_rates cascade")
    return s


def test_store_flow(store):
    from clearledger import auth
    from clearledger.service import build_transaction

    user, err = auth.sign_up(store, "Me@Example.com", "password123", "Me")
    assert err is None and user["email"] == "me@example.com"
    assert auth.sign_up(store, "me@example.com", "password123", "Me")[1]
    assert auth.sign_in(store, "ME@example.com", "password123")[0]["id"] == user["id"]
    for _ in range(5):
        auth.sign_in(store, "me@example.com", "nope")
    assert "Too many failed attempts" in auth.sign_in(store, "me@example.com", "password123")[1]
    store.update_user(user["id"], locked_until=None)

    cats = store.categories(user["id"])
    assert len(cats) == 15
    food = next(c for c in cats if c["name"] == "Food & Dining")
    salary = next(c for c in cats if c["name"] == "Salary / Allowance")

    store.update_user(user["id"], preferred_currency="INR", onboarding_completed=True)
    profile = store.user_by_id(user["id"])
    assert profile["preferred_currency"] == "INR"

    data, err = build_transaction(store, profile, {
        "title": "Lunch", "transaction_type": "expense", "category_id": food["id"], "amount": "12.50",
        "currency": "USD", "transaction_date": date(2026, 12, 5), "payment_method": "Card", "notes": "=cmd"})
    assert err is None and data["exchange_rate_source"] == "cached" and data["amount_base"] == 1056.25
    store.add_transaction(user["id"], data, "monthly", "2027-01-05")

    data2, err = build_transaction(store, profile, {
        "title": "Pay", "transaction_type": "income", "category_id": salary["id"], "amount": "5000",
        "currency": "INR", "transaction_date": date(2026, 12, 1), "payment_method": "", "notes": "",
        "manual_rate": ""})
    store.add_transaction(user["id"], data2)

    # category/type mismatch is rejected
    bad = dict(data2, category_id=food["id"])
    with pytest.raises(ValueError):
        store.add_transaction(user["id"], bad)

    txs = store.transactions(user["id"])
    assert [t["title"] for t in txs] == ["Lunch", "Pay"]
    assert txs[0]["amount_original"] == 12.5 and txs[0]["transaction_date"] == "2026-12-05"
    assert len(store.recurring_rules(user["id"])) == 1

    store.set_month_budget(user["id"], "2026-12", 10000, "INR")
    store.set_month_budget(user["id"], "2026-12", 12000, "INR")  # upsert
    assert [b["amount"] for b in store.budgets(user["id"])] == [12000]

    assert store.category_usage(user["id"], food["id"]) == 1
    edit = dict(data, title="Dinner")
    store.update_transaction(user["id"], txs[0]["id"], edit)
    assert store.transactions(user["id"])[0]["title"] == "Dinner"

    assert '"password_hash"' not in store.export_all(user["id"])
    assert auth.change_password(store, user["id"], "password123", "newpassword1") is None
    assert auth.sign_in(store, "me@example.com", "newpassword1")[0]

    store.delete_user(user["id"])
    assert store.user_by_id(user["id"]) is None


def test_streamlit_app_click_through(db_url, store, monkeypatch):
    from streamlit.testing.v1 import AppTest

    monkeypatch.setenv("DATABASE_URL", db_url)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    monkeypatch.chdir(root)
    at = AppTest.from_file("streamlit_app.py", default_timeout=60)
    at.run()
    assert not at.exception, at.exception
    assert at.title[0].value == "💸 ClearLedger"

    # Sign up
    next(t for t in at.text_input if t.label == "Display name").input("Tester")
    next(t for t in at.text_input if t.key == "su_email").input("tester@example.com")
    next(t for t in at.text_input if t.key == "su_pw").input("password123")
    next(t for t in at.text_input if t.label == "Confirm password").input("password123")
    next(b for b in at.button if b.label == "Create account").click()
    at.run()
    assert not at.exception, at.exception
    assert "Welcome" in at.title[0].value

    # Onboarding
    next(t for t in at.text_input if t.label.startswith("4.")).input("2000")
    next(b for b in at.button if b.label == "Start tracking").click()
    at.run()
    assert not at.exception, at.exception
    assert at.title[0].value == "Dashboard"

    uid = at.session_state["user_id"]
    user = store.user_by_id(uid)
    assert user["onboarding_completed"] and user["default_monthly_budget"] == 2000


PAGE_SCRIPT = """
import os, streamlit as st
from clearledger.db import Store
from clearledger.views.common import load_ctx
from clearledger.views import dashboard, daily_log, transactions, budget, insights, settings
store = Store(os.environ["DATABASE_URL"])
ctx = load_ctx(store, os.environ["TEST_USER_ID"])
{"dashboard": dashboard, "log": daily_log, "transactions": transactions, "budget": budget,
 "insights": insights, "settings": settings}[os.environ["TEST_PAGE"]].render(ctx)
"""


@pytest.mark.parametrize("page", ["dashboard", "log", "transactions", "budget", "insights", "settings"])
def test_every_page_renders_with_data(db_url, store, monkeypatch, tmp_path, page):
    from streamlit.testing.v1 import AppTest
    from clearledger import auth
    from clearledger.service import build_transaction

    user = store.user_by_email("pages@example.com") or auth.sign_up(store, "pages@example.com", "password123", "P")[0]
    if not store.transactions(user["id"]):
        store.update_user(user["id"], onboarding_completed=True, default_monthly_budget=300,
                          budget_alerts_enabled=True)
        prof = store.user_by_id(user["id"])
        cats = {c["name"]: c["id"] for c in store.categories(user["id"])}
        today = date.today()
        prev = (today.replace(day=1) - __import__("datetime").timedelta(days=1)).replace(day=min(today.day, 28))
        for title, cat, ttype, amt, cur, d in [
            ("Groceries", "Food & Dining", "expense", "120", "USD", today),
            ("Taxi", "Transport", "expense", "45.5", "EUR", today),
            ("Salary", "Salary / Allowance", "income", "3000", "USD", today.replace(day=1)),
            ("Old food", "Food & Dining", "expense", "80", "USD", prev),
        ]:
            data, err = build_transaction(store, prof, {"title": title, "transaction_type": ttype,
                "category_id": cats[cat], "amount": amt, "currency": cur, "transaction_date": d,
                "payment_method": "Card", "notes": ""})
            assert err is None, err
            store.add_transaction(user["id"], data, "monthly" if title == "Salary" else None,
                                  "2099-01-01" if title == "Salary" else None)

    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("TEST_USER_ID", user["id"])
    monkeypatch.setenv("TEST_PAGE", page)
    script = tmp_path / "page.py"
    script.write_text(PAGE_SCRIPT)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    monkeypatch.syspath_prepend(root)
    at = AppTest.from_file(str(script), default_timeout=60)
    at.run()
    assert not at.exception, [e.value for e in at.exception]
    assert not at.error, [e.value for e in at.error]


def test_add_entry_through_daily_log_form(db_url, store, monkeypatch, tmp_path):
    from streamlit.testing.v1 import AppTest
    from clearledger import auth

    user = auth.sign_up(store, "form@example.com", "password123", "F")[0]
    store.update_user(user["id"], onboarding_completed=True)
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("TEST_USER_ID", user["id"])
    monkeypatch.setenv("TEST_PAGE", "log")
    script = tmp_path / "page.py"
    script.write_text(PAGE_SCRIPT)
    monkeypatch.syspath_prepend(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    at = AppTest.from_file(str(script), default_timeout=60)
    at.run()

    # Invalid amount keeps the typed title and shows an error
    next(t for t in at.text_input if t.label == "Title").input("Coffee")
    next(t for t in at.text_input if t.label == "Amount").input("1.234")
    next(b for b in at.button if b.label == "Add entry").click()
    at.run()
    assert [e.value for e in at.error] == ["Use at most 2 decimal places for USD."]
    assert next(t for t in at.text_input if t.label == "Title").value == "Coffee"
    assert store.transactions(user["id"]) == []

    next(t for t in at.text_input if t.label == "Amount").input("4.50")
    next(b for b in at.button if b.label == "Add entry").click()
    at.run()
    assert not at.exception and not at.error
    txs = store.transactions(user["id"])
    assert len(txs) == 1 and txs[0]["title"] == "Coffee" and txs[0]["amount_original"] == 4.5
    assert next(t for t in at.text_input if t.label == "Title").value == ""  # form reset after save

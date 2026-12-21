"""Shared state and widgets for the Streamlit views."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Optional

import pandas as pd
import streamlit as st

from .. import dates as D
from ..constants import CADENCES, CURRENCIES, CURRENCY_CODES, ICON_EMOJI, PAYMENT_METHODS
from ..money import display_amount, fmt
from ..rates import get_rates
from ..service import build_transaction, valid_cadence


@dataclass
class Ctx:
    store: object
    user: dict
    categories: list[dict]
    transactions: list[dict]
    budgets: list[dict]
    rules: list[dict]
    bundle: dict
    cur: str
    today: date
    cats: dict[str, dict] = field(default_factory=dict)

    @property
    def uid(self) -> str:
        return self.user["id"]

    def cats_for(self, ttype: str, include_archived: bool = False, keep: Optional[str] = None) -> list[dict]:
        return [c for c in self.categories if c["transaction_type"] == ttype
                and (include_archived or not c["is_archived"] or c["id"] == keep)]


def load_ctx(store, user_id: str) -> Optional[Ctx]:
    user = store.user_by_id(user_id)
    if not user:
        return None
    cur = st.session_state.get("display_currency") or user["preferred_currency"]
    if cur not in CURRENCIES:
        cur = user["preferred_currency"]
    refresh = st.session_state.pop("refresh_rates", False)
    try:
        bundle = get_rates(store, cur, force_refresh=refresh)
    except Exception:
        bundle = {"base_currency": cur, "rates": {cur: 1.0}, "source": "unavailable", "rate_date": "-", "provider": "-"}
    categories = store.categories(user_id)
    ctx = Ctx(store=store, user=user, categories=categories, transactions=store.transactions(user_id),
              budgets=store.budgets(user_id), rules=store.recurring_rules(user_id), bundle=bundle, cur=cur,
              today=D.tz_today(user["timezone"]))
    ctx.cats = {c["id"]: c for c in categories}
    return ctx


def flash(msg: str, kind: str = "success") -> None:
    st.session_state.setdefault("_flash", []).append((kind, msg))


def show_flash() -> None:
    for kind, msg in st.session_state.pop("_flash", []):
        icon = {"success": "✅", "info": "ℹ️", "warning": "⚠️", "error": "❌"}.get(kind, "ℹ️")
        st.toast(msg, icon=icon)


def cat_label(c: dict) -> str:
    return f"{ICON_EMOJI.get(c['icon_key'], '🏷️')} {c['name']}" + (" (archived)" if c["is_archived"] else "")


def currency_label(code: str) -> str:
    return f"{code} · {CURRENCIES[code][0]}"


def month_picker(ctx: Ctx, key: str = "month") -> str:
    """Shared month selector; value kept in session_state['month'] across pages."""
    current = D.month_key(ctx.today)
    mk = st.session_state.get("month", current)
    options = sorted({D.shift_month(current, d) for d in range(-35, 13)} | {mk}, reverse=True)
    choice = st.selectbox("Month", options, index=options.index(mk), format_func=D.month_label, key=f"{key}_sel")
    st.session_state["month"] = choice
    return choice


def money_metric(col, label: str, amount: float, cur: str, help: Optional[str] = None, signed: bool = False) -> None:
    col.metric(label, fmt(amount, cur, signed=signed), help=help)


def tx_frame(ctx: Ctx, txs: list[dict]) -> pd.DataFrame:
    rows = []
    for t in txs:
        amt, dcur, _, src = display_amount(t, ctx.cur, ctx.bundle)
        sign = 1 if t["transaction_type"] == "income" else -1
        cat = ctx.cats.get(t["category_id"])
        rows.append({
            "id": t["id"],
            "Date": t["transaction_date"],
            "Title": t["title"],
            "Category": cat_label(cat) if cat else "Uncategorized",
            "Type": t["transaction_type"].title(),
            "Amount": fmt(sign * amt, dcur, signed=True),
            "Original": fmt(t["amount_original"], t["currency_original"]) if t["currency_original"] != dcur else "",
            "Method": t["payment_method"] or "—",
            "Notes": t["notes"],
        })
    return pd.DataFrame(rows, columns=["id", "Date", "Title", "Category", "Type", "Amount", "Original", "Method", "Notes"])


def tx_table(ctx: Ctx, txs: list[dict], key: str, height: Optional[int] = None) -> Optional[dict]:
    """Show transactions; return the selected transaction (single-row selection) if any."""
    df = tx_frame(ctx, txs)
    kwargs = {"height": height} if height else {}
    event = st.dataframe(
        df.drop(columns=["id"]), hide_index=True, width="stretch", on_select="rerun",
        selection_mode="single-row", key=key, **kwargs,
        column_config={"Notes": st.column_config.TextColumn(width="medium")},
    )
    rows = event.selection.rows if event and hasattr(event, "selection") else []
    if rows:
        tid = df.iloc[rows[0]]["id"]
        return next((t for t in txs if t["id"] == tid), None)
    return None


def transaction_form(ctx: Ctx, key: str, existing: Optional[dict] = None) -> None:
    """Create (existing=None) or edit a transaction."""
    editing = existing is not None
    ttype = st.radio("Type", ["expense", "income"], horizontal=True, format_func=str.title, key=f"{key}_type",
                     index=0 if not editing or existing["transaction_type"] == "expense" else 1)
    cats = ctx.cats_for(ttype, keep=existing["category_id"] if editing else None)
    if not cats:
        st.warning(f"No active {ttype} categories. Add one in Settings → Categories.")
        return
    # Bumping the form version after a successful save resets its fields, but a
    # validation error keeps what the user typed.
    version = st.session_state.get(f"{key}_v", 0)
    with st.form(key=f"{key}_form_{version}", border=False):
        title = st.text_input("Title", value=existing["title"] if editing else "", max_chars=120,
                              placeholder="e.g. Groceries")
        c1, c2 = st.columns([2, 1])
        amount = c1.text_input("Amount", value=f"{existing['amount_original']:g}" if editing else "",
                               placeholder="0.00")
        cur_default = existing["currency_original"] if editing else ctx.user["preferred_currency"]
        currency = c2.selectbox("Currency", CURRENCY_CODES, index=CURRENCY_CODES.index(cur_default))
        cat_ids = [c["id"] for c in cats]
        cat_idx = cat_ids.index(existing["category_id"]) if editing and existing["category_id"] in cat_ids else 0
        category = st.selectbox("Category", cat_ids, index=cat_idx, format_func=lambda i: cat_label(ctx.cats[i]))
        c3, c4 = st.columns(2)
        tx_date = c3.date_input("Date", value=date.fromisoformat(existing["transaction_date"]) if editing else ctx.today,
                                format="YYYY-MM-DD")
        method = c4.selectbox("Payment method", PAYMENT_METHODS, format_func=lambda m: m or "—",
                              index=PAYMENT_METHODS.index(existing["payment_method"]) if editing else 0)
        notes = st.text_area("Notes", value=existing["notes"] if editing else "", max_chars=500, height=80)
        base = ctx.user["preferred_currency"]
        with st.expander(f"Exchange rate (only used when currency isn't {base})"):
            manual = st.text_input(f"Manual rate: 1 unit of the currency above = ? {base}",
                                   placeholder="Leave blank to use the live/cached rate")
        cadence = None
        if not editing:
            cadence = st.selectbox("Save as a recurring schedule (reference only, nothing is auto-added)",
                                   [""] + CADENCES, format_func=lambda c: c.title() if c else "No")
        submitted = st.form_submit_button("Save changes" if editing else "Add entry", type="primary",
                                          width="stretch")
    if not submitted:
        return
    data, err = build_transaction(ctx.store, ctx.user, {
        "title": title, "transaction_type": ttype, "category_id": category, "amount": amount,
        "currency": currency, "transaction_date": tx_date, "payment_method": method, "notes": notes,
        "manual_rate": manual,
    })
    if err:
        st.error(err)
        return
    try:
        if editing:
            ctx.store.update_transaction(ctx.uid, existing["id"], data)
            flash("Transaction updated")
        else:
            cad = valid_cadence(cadence)
            nd = D.next_due(tx_date, cad).isoformat() if cad else None
            ctx.store.add_transaction(ctx.uid, data, cad, nd)
            st.session_state[f"{key}_v"] = version + 1
            flash(f"{ttype.title()} added: {fmt(data['amount_original'], currency)}")
    except ValueError as e:
        st.error(str(e))
        return
    st.rerun()


def tx_actions(ctx: Ctx, tx: Optional[dict], key: str) -> None:
    """Edit/delete panel for a selected transaction."""
    if not tx:
        st.caption("Select a row to edit or delete it.")
        return
    amt, dcur, rate, src = display_amount(tx, ctx.cur, ctx.bundle)
    st.markdown(f"**{tx['title']}** · {tx['transaction_date']} · {fmt(amt, dcur)}")
    if tx["currency_original"] != tx["base_currency"]:
        st.caption(f"Recorded as {fmt(tx['amount_original'], tx['currency_original'])} → "
                   f"{fmt(tx['amount_base'], tx['base_currency'])} at {tx['exchange_rate']:.6g} "
                   f"({tx['exchange_rate_source']}, {tx['exchange_rate_date'] or 'n/a'})")
    c1, c2 = st.columns(2)
    with c1.popover("✏️ Edit", width="stretch"):
        transaction_form(ctx, f"{key}_edit_{tx['id']}", existing=tx)
    with c2.popover("🗑️ Delete", width="stretch"):
        st.write("Delete this transaction permanently?")
        if st.button("Yes, delete", type="primary", key=f"{key}_del_{tx['id']}"):
            ctx.store.delete_transaction(ctx.uid, tx["id"])
            flash("Transaction deleted", "info")
            st.rerun()

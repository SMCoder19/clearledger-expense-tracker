"""Transactions: filter, search, edit/delete and CSV export."""

from __future__ import annotations

import streamlit as st

from .. import dates as D
from ..constants import PAYMENT_METHODS
from ..money import display_amount, fmt, sum_money
from ..service import transactions_csv
from .common import Ctx, cat_label, tx_actions, tx_table


def render(ctx: Ctx) -> None:
    st.title("Transactions")
    current = D.month_key(ctx.today)
    months = sorted({t["transaction_date"][:7] for t in ctx.transactions} | {current}, reverse=True)

    with st.container(border=True):
        c1, c2, c3, c4, c5 = st.columns([2, 1.3, 1.2, 2, 1.3])
        query = c1.text_input("Search", placeholder="Title or notes", key="tx_q")
        month = c2.selectbox("Month", ["all"] + months, key="tx_month",
                             index=(["all"] + months).index(st.session_state.get("month", current))
                             if st.session_state.get("month", current) in months else 0,
                             format_func=lambda m: "All time" if m == "all" else D.month_label(m, True))
        ttype = c3.selectbox("Type", ["all", "expense", "income"], format_func=str.title, key="tx_type")
        cat_opts = [c for c in ctx.categories if ttype == "all" or c["transaction_type"] == ttype]
        cats = c4.multiselect("Categories", [c["id"] for c in cat_opts], format_func=lambda i: cat_label(ctx.cats[i]),
                              key="tx_cats")
        method = c5.selectbox("Payment", ["any"] + PAYMENT_METHODS, key="tx_method",
                              format_func=lambda m: "Any" if m == "any" else (m or "Not set"))

    q = query.strip().lower()
    rows = [
        t for t in ctx.transactions
        if (month == "all" or t["transaction_date"].startswith(month))
        and (ttype == "all" or t["transaction_type"] == ttype)
        and (not cats or t["category_id"] in cats)
        and (method == "any" or t["payment_method"] == method)
        and (not q or q in t["title"].lower() or q in (t["notes"] or "").lower())
    ]

    inc = sum_money([display_amount(t, ctx.cur, ctx.bundle)[0] for t in rows if t["transaction_type"] == "income"], ctx.cur)
    exp = sum_money([display_amount(t, ctx.cur, ctx.bundle)[0] for t in rows if t["transaction_type"] == "expense"], ctx.cur)
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Matching", len(rows))
    m2.metric("Income", fmt(inc, ctx.cur))
    m3.metric("Expenses", fmt(exp, ctx.cur))
    m4.metric("Net", fmt(inc - exp, ctx.cur, signed=True))

    if not rows:
        st.info("No transactions match these filters." if ctx.transactions else
                "No transactions yet. Add one on the Daily Log page.")
        return

    sel = tx_table(ctx, rows, key="tx_table", height=min(38 * len(rows) + 40, 560))
    tx_actions(ctx, sel, "tx")

    scope = "all" if month == "all" else month
    st.download_button(
        "⬇️ Export these rows as CSV",
        data=transactions_csv(rows, ctx.cats, ctx.cur, ctx.bundle).encode("utf-8"),
        file_name=f"clearledger-transactions-{scope}-{ctx.today.isoformat()}.csv",
        mime="text/csv",
    )

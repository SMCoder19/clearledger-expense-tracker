"""Daily Log: quick entry, day snapshot and saved recurring schedules."""

from __future__ import annotations

import streamlit as st

from ..money import display_amount, fmt, sum_money
from .common import Ctx, flash, transaction_form, tx_actions, tx_table


def render(ctx: Ctx) -> None:
    st.title("Daily Log")
    left, right = st.columns([2, 3], gap="large")
    with left:
        with st.container(border=True):
            st.subheader("New entry")
            transaction_form(ctx, "log_new")

    with right:
        st.subheader("Day snapshot")
        day = st.date_input("Day", value=ctx.today, format="YYYY-MM-DD", key="log_day").isoformat()
        day_tx = [t for t in ctx.transactions if t["transaction_date"] == day]
        inc = sum_money([display_amount(t, ctx.cur, ctx.bundle)[0] for t in day_tx if t["transaction_type"] == "income"], ctx.cur)
        exp = sum_money([display_amount(t, ctx.cur, ctx.bundle)[0] for t in day_tx if t["transaction_type"] == "expense"], ctx.cur)
        c1, c2, c3 = st.columns(3)
        c1.metric("Spent", fmt(exp, ctx.cur))
        c2.metric("Earned", fmt(inc, ctx.cur))
        c3.metric("Entries", len(day_tx))
        if day_tx:
            sel = tx_table(ctx, day_tx, key="log_day_tbl")
            tx_actions(ctx, sel, "log_day")
        else:
            st.caption("No entries for this day.")

        st.subheader("Latest logged")
        latest = sorted(ctx.transactions, key=lambda t: str(t["created_at"]), reverse=True)[:5]
        if latest:
            sel = tx_table(ctx, latest, key="log_latest")
            tx_actions(ctx, sel, "log_latest")
        else:
            st.caption("Nothing logged yet.")

        if ctx.rules:
            st.subheader("Saved recurring schedules")
            st.caption("Reference schedules only. Entries are never duplicated automatically.")
            for r in ctx.rules:
                a, b2, c = st.columns([4, 2, 1])
                a.markdown(f"**{r['title']}**  \n{r['cadence'].title()} · next {r['next_due_date']}")
                b2.markdown(fmt(r["amount"], r["currency_code"]))
                if c.button("🗑️", key=f"rule_del_{r['id']}", help=f"Remove {r['title']}"):
                    ctx.store.delete_recurring_rule(ctx.uid, r["id"])
                    flash("Recurring schedule removed", "info")
                    st.rerun()

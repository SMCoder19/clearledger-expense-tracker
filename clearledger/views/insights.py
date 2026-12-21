"""Insights: factual month-over-month observations and category comparisons."""

from __future__ import annotations

import altair as alt
import pandas as pd
import streamlit as st

from .. import calc
from .. import dates as D
from ..money import fmt
from .common import Ctx, month_picker

TONE = {"positive": "🟢", "caution": "🟠", "neutral": "🔵"}


def render(ctx: Ctx) -> None:
    head, pick = st.columns([3, 1])
    head.title("Insights")
    with pick:
        mk = month_picker(ctx, "ins")
    cur = ctx.cur
    r = calc.insights_report(ctx.transactions, ctx.cats, ctx.budgets, mk, ctx.user, cur, ctx.bundle)

    if r["partial"]:
        st.caption(f"Partial month: day {r['elapsed']} of {r['days']}. Comparisons use the same days of "
                   f"{D.month_label(r['prev_month_key'], True)}.")

    c1, c2, c3, c4 = st.columns(4)
    delta = f"{r['change_pct']:+.1f}% vs {D.month_label(r['prev_month_key'], True)}" if r["change_pct"] is not None else None
    c1.metric("Spent", fmt(r["summary"]["expenses"], cur), delta=delta, delta_color="inverse")
    c2.metric("Avg per day so far", fmt(r["avg_daily_elapsed"], cur))
    c3.metric("Top category", r["highest"]["name"] if r["highest"] else "—",
              help=fmt(r["highest"]["amount"], cur) if r["highest"] else None)
    c4.metric("Net cash flow", fmt(r["summary"]["net"], cur, signed=True))

    st.subheader("Observations")
    if not r["observations"]:
        st.info("Not enough data yet. Add some transactions to see observations.")
    for o in r["observations"]:
        with st.container(border=True):
            st.markdown(f"{TONE[o['tone']]} {o['text']}")
            st.caption(o["basis"])

    left, right = st.columns(2)
    with left:
        st.subheader("Where the money went")
        if r["breakdown"]:
            df = pd.DataFrame(r["breakdown"])
            chart = alt.Chart(df).mark_bar(cornerRadiusEnd=3).encode(
                y=alt.Y("name:N", sort="-x", title=None),
                x=alt.X("amount:Q", title=cur),
                color=alt.Color("name:N", scale=alt.Scale(domain=list(df["name"]), range=list(df["color"])), legend=None),
                tooltip=["name", alt.Tooltip("amount:Q", format=",.2f"), alt.Tooltip("share:Q", title="% of total"),
                         alt.Tooltip("count:Q", title="entries")],
            ).properties(height=max(160, 32 * len(df)))
            st.altair_chart(chart)
        else:
            st.caption("No expenses this month.")
    with right:
        st.subheader(f"Change vs {D.month_label(r['prev_month_key'], True)}")
        if r["comparisons"]:
            df = pd.DataFrame([{
                "Category": c["name"], "This month": fmt(c["current"], cur), "Previous": fmt(c["previous"], cur),
                "Change": fmt(c["diff"], cur, signed=True),
                "%": "new" if c["pct"] is None else f"{c['pct']:+.1f}%",
            } for c in r["comparisons"]])
            st.dataframe(df, hide_index=True, width="stretch")
        else:
            st.caption("No spending in either month to compare.")

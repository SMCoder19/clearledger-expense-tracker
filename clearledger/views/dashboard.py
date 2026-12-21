"""Dashboard: balance, month summary, budget progress, charts, recent activity."""

from __future__ import annotations

import altair as alt
import pandas as pd
import streamlit as st

from .. import calc
from .. import dates as D
from ..money import fmt
from .common import Ctx, money_metric, month_picker, tx_actions, tx_table

INCOME, EXPENSE = "#34D399", "#F87171"


def income_expense_chart(points: list[dict], x_title: str, sort=None) -> alt.Chart:
    df = pd.DataFrame(points)
    long = df.melt(id_vars=["label"], value_vars=["income", "expense"], var_name="Type", value_name="Amount")
    long["Type"] = long["Type"].str.title()
    return (
        alt.Chart(long)
        .mark_bar(cornerRadiusTopLeft=3, cornerRadiusTopRight=3)
        .encode(
            x=alt.X("label:N", title=x_title, sort=sort or list(df["label"]), axis=alt.Axis(labelAngle=0)),
            xOffset="Type:N",
            y=alt.Y("Amount:Q", title=None),
            color=alt.Color("Type:N", scale=alt.Scale(domain=["Income", "Expense"], range=[INCOME, EXPENSE]),
                            legend=alt.Legend(orient="top", title=None)),
            tooltip=["label", "Type", alt.Tooltip("Amount:Q", format=",.2f")],
        )
        .properties(height=280)
    )


def budget_bar(bsum: dict, cur: str) -> None:
    if not bsum["has_budget"]:
        st.info("No budget set for this month. Set one on the Budget page.")
        return
    pct = bsum["pct"] or 0
    label = {"on_track": "🟢 On track", "near_limit": "🟠 Near limit", "over_budget": "🔴 Over budget"}[bsum["status"]]
    st.progress(min(pct / 100, 1.0), text=f"{label} · {pct:.0f}% used")
    rem = bsum["remaining"]
    st.caption(f"{fmt(bsum['spent'], cur)} of {fmt(bsum['amount'], cur)} · "
               + (f"{fmt(rem, cur)} left" if rem >= 0 else f"{fmt(-rem, cur)} over")
               + (" · using default budget" if bsum["source"] == "default" else ""))


def render(ctx: Ctx) -> None:
    head, pick = st.columns([3, 1])
    head.title("Dashboard")
    with pick:
        mk = month_picker(ctx, "dash")

    if not ctx.transactions:
        st.info("**Start tracking your money.** Add your first expense or income on the **Daily Log** page.")

    cur, b = ctx.cur, ctx.bundle
    total = calc.total_balance(ctx.transactions, ctx.user["opening_balance"], ctx.user["opening_balance_currency"], cur, b)
    s = calc.monthly_summary(ctx.transactions, mk, cur, b)
    c1, c2, c3, c4 = st.columns(4)
    money_metric(c1, "Total balance", total["balance"], cur,
                 help=f"Opening {fmt(total['opening'], cur)} + all income − all expenses")
    money_metric(c2, f"Income · {D.month_label(mk, True)}", s["income"], cur)
    money_metric(c3, f"Expenses · {D.month_label(mk, True)}", s["expenses"], cur)
    money_metric(c4, "Net cash flow", s["net"], cur, signed=True)

    left, right = st.columns([3, 2])
    with left:
        st.subheader("Income vs expenses")
        view = st.segmented_control("Period", ["Daily", "Weekly", "6 months"], default="Weekly",
                                    key="dash_period", label_visibility="collapsed") or "Weekly"
        if view == "Daily":
            pts, xt = calc.daily_series(ctx.transactions, mk, cur, b), "Day"
        elif view == "Weekly":
            pts, xt = calc.weekly_series(ctx.transactions, mk, cur, b), "Week"
        else:
            pts, xt = calc.multi_month_series(ctx.transactions, mk, 6, cur, b, ctx.budgets, ctx.user), "Month"
        st.altair_chart(income_expense_chart(pts, xt))

    with right:
        st.subheader("Budget progress")
        budget_bar(calc.budget_summary(ctx.budgets, mk, s["expenses"], ctx.user, cur, b), cur)
        st.subheader("Top spending")
        breakdown = calc.category_breakdown(ctx.transactions, ctx.cats, mk, "expense", cur, b)
        if breakdown:
            df = pd.DataFrame(breakdown)
            chart = (alt.Chart(df).mark_arc(innerRadius=55)
                     .encode(theta="amount:Q",
                             color=alt.Color("name:N", scale=alt.Scale(domain=list(df["name"]), range=list(df["color"])),
                                             legend=alt.Legend(title=None)),
                             tooltip=["name", alt.Tooltip("amount:Q", format=",.2f"), alt.Tooltip("share:Q", title="%")])
                     .properties(height=220))
            st.altair_chart(chart)
        else:
            st.caption("No expenses recorded this month.")

    st.subheader("Recent transactions")
    recent = ctx.transactions[:8]
    if recent:
        sel = tx_table(ctx, recent, key="dash_recent")
        tx_actions(ctx, sel, "dash")
    else:
        st.caption("Nothing yet.")

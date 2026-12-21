"""Budget: monthly budget, default budget, alerts and 6-month history."""

from __future__ import annotations

import altair as alt
import pandas as pd
import streamlit as st

from .. import calc
from .. import dates as D
from ..money import convert, fmt, parse_positive_amount
from .common import Ctx, flash, month_picker
from .dashboard import budget_bar


def render(ctx: Ctx) -> None:
    head, pick = st.columns([3, 1])
    head.title("Budget")
    with pick:
        mk = month_picker(ctx, "budget")
    cur, b, u = ctx.cur, ctx.bundle, ctx.user

    s = calc.monthly_summary(ctx.transactions, mk, cur, b)
    bsum = calc.budget_summary(ctx.budgets, mk, s["expenses"], u, cur, b)
    with st.container(border=True):
        st.subheader(D.month_label(mk))
        budget_bar(bsum, cur)
        if bsum["has_budget"] and u["budget_alerts_enabled"]:
            hit = calc.triggered_thresholds(bsum["pct"], u["budget_alert_thresholds"])
            if hit:
                st.warning(f"Budget alert: you've passed the {hit[-1]}% threshold for {D.month_label(mk)}.")
        if bsum["has_budget"] and mk == D.month_key(ctx.today) and bsum["remaining"] is not None:
            left = D.days_in_month(mk) - ctx.today.day + 1
            if bsum["remaining"] > 0 and left > 0:
                st.caption(f"You can spend about {fmt(bsum['remaining'] / left, cur)} per day for the rest of the month.")

    exact = next((x for x in ctx.budgets if x["month_key"] == mk and not x.get("category_id")), None)
    c1, c2 = st.columns(2)
    with c1, st.container(border=True):
        st.markdown(f"**Budget for {D.month_label(mk)}**")
        st.caption(f"Saved in {u['preferred_currency']}. Overrides the default budget for this month only.")
        with st.form("month_budget"):
            value = f"{convert(exact['amount'], exact['currency_code'], u['preferred_currency'], b):g}" if exact else ""
            amount = st.text_input(f"Amount ({u['preferred_currency']})", value=value)
            save, clear = st.columns(2)
            if save.form_submit_button("Save", type="primary", width="stretch"):
                val, err = parse_positive_amount(amount, u["preferred_currency"])
                if err:
                    st.error(err)
                else:
                    ctx.store.set_month_budget(ctx.uid, mk, val, u["preferred_currency"])
                    flash(f"Budget for {D.month_label(mk)} saved")
                    st.rerun()
            if clear.form_submit_button("Remove", disabled=exact is None, width="stretch"):
                ctx.store.clear_month_budget(ctx.uid, mk)
                flash("Monthly budget removed", "info")
                st.rerun()

    with c2, st.container(border=True):
        st.markdown("**Default monthly budget**")
        st.caption("Used for any month without its own budget.")
        with st.form("default_budget"):
            d = u["default_monthly_budget"]
            amount = st.text_input(f"Amount ({u['default_monthly_budget_currency']})", value=f"{d:g}" if d else "")
            if st.form_submit_button("Save default", width="stretch"):
                if not amount.strip():
                    ctx.store.update_user(ctx.uid, default_monthly_budget=None)
                    flash("Default budget cleared", "info")
                    st.rerun()
                val, err = parse_positive_amount(amount, u["default_monthly_budget_currency"])
                if err:
                    st.error(err)
                else:
                    ctx.store.update_user(ctx.uid, default_monthly_budget=val)
                    flash("Default budget saved")
                    st.rerun()

    st.subheader("Last 6 months")
    hist = calc.multi_month_series(ctx.transactions, mk, 6, cur, b, ctx.budgets, u)
    df = pd.DataFrame(hist)
    bars = alt.Chart(df).mark_bar(color="#F87171", cornerRadiusTopLeft=3, cornerRadiusTopRight=3).encode(
        x=alt.X("label:N", sort=list(df["label"]), title=None, axis=alt.Axis(labelAngle=0)),
        y=alt.Y("expense:Q", title=f"Spent ({cur})"),
        tooltip=[alt.Tooltip("label", title="Month"), alt.Tooltip("expense:Q", format=",.2f", title="Spent"),
                 alt.Tooltip("budget:Q", format=",.2f", title="Budget")])
    line = alt.Chart(df.dropna(subset=["budget"])).mark_line(point=True, color="#FACC15", strokeDash=[4, 3]).encode(
        x=alt.X("label:N", sort=list(df["label"])), y="budget:Q")
    st.altair_chart((bars + line).properties(height=260))
    st.caption("Bars: spending. Dashed line: budget.")

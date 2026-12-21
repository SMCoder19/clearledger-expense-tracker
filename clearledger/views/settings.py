"""Settings: profile, currency, budget alerts, categories, data export and account."""

from __future__ import annotations

import re

import streamlit as st
from psycopg.errors import UniqueViolation

from .. import auth
from ..constants import CURRENCY_CODES, ICON_EMOJI
from ..dates import timezone_options
from ..money import fmt, parse_signed_amount
from ..service import transactions_csv
from .common import Ctx, cat_label, currency_label, flash

ICONS = list(ICON_EMOJI.keys())


def _profile(ctx: Ctx) -> None:
    u = ctx.user
    tzs = timezone_options()
    with st.form("profile"):
        name = st.text_input("Display name", value=u["display_name"], max_chars=80)
        st.text_input("Email", value=u["email"], disabled=True)
        tz = st.selectbox("Timezone", tzs, index=tzs.index(u["timezone"]) if u["timezone"] in tzs else 0,
                          help="Decides what 'today' and the current month mean.")
        if st.form_submit_button("Save profile", type="primary"):
            if not name.strip():
                st.error("Display name is required.")
            else:
                ctx.store.update_user(ctx.uid, display_name=name.strip(), timezone=tz)
                flash("Profile saved")
                st.rerun()


def _currency(ctx: Ctx) -> None:
    u, b = ctx.user, ctx.bundle
    st.caption(f"Rates: {b.get('provider')} · {b.get('source')} · dated {b.get('rate_date')}")
    with st.form("currency"):
        pref = st.selectbox("Preferred reporting currency", CURRENCY_CODES, format_func=currency_label,
                            index=CURRENCY_CODES.index(u["preferred_currency"]),
                            help="New entries are also stored in this currency. Existing entries keep their original amounts.")
        oc = u["opening_balance_currency"]
        ob = st.text_input(f"Opening balance ({oc})", value=f"{u['opening_balance']:g}",
                           help="What you had before your first entry. Can be negative.")
        if st.form_submit_button("Save", type="primary"):
            val, err = parse_signed_amount(ob, oc)
            if err:
                st.error(err)
            else:
                ctx.store.update_user(ctx.uid, preferred_currency=pref, opening_balance=val)
                st.session_state["display_currency"] = pref
                flash("Currency settings saved")
                st.rerun()
    if st.button("🔄 Refresh exchange rates now"):
        st.session_state["refresh_rates"] = True
        flash("Exchange rates refreshed", "info")
        st.rerun()


def _alerts(ctx: Ctx) -> None:
    u = ctx.user
    with st.form("alerts"):
        enabled = st.toggle("Show budget alerts", value=u["budget_alerts_enabled"])
        th = st.text_input("Alert thresholds (% of budget, comma-separated)",
                           value=", ".join(str(t) for t in u["budget_alert_thresholds"]))
        if st.form_submit_button("Save alerts", type="primary"):
            parts = [p.strip() for p in th.split(",") if p.strip()]
            if not parts or not all(re.fullmatch(r"\d{1,3}", p) and 1 <= int(p) <= 200 for p in parts):
                st.error("Use whole numbers between 1 and 200, e.g. 75, 90, 100.")
            else:
                ctx.store.update_user(ctx.uid, budget_alerts_enabled=enabled,
                                      budget_alert_thresholds=sorted({int(p) for p in parts}))
                flash("Budget alerts saved")
                st.rerun()


def _categories(ctx: Ctx) -> None:
    for ttype in ("expense", "income"):
        st.markdown(f"**{ttype.title()} categories**")
        for c in ctx.cats_for(ttype, include_archived=True):
            a, b2, c3 = st.columns([5, 1, 1])
            a.markdown(f"<span style='color:{c['color_hex']}'>●</span> {cat_label(c)}", unsafe_allow_html=True)
            with b2.popover("✏️", help="Edit"):
                with st.form(f"cat_edit_{c['id']}"):
                    name = st.text_input("Name", value=c["name"], max_chars=40)
                    icon = st.selectbox("Icon", ICONS, index=ICONS.index(c["icon_key"]) if c["icon_key"] in ICONS else 0,
                                        format_func=lambda k: f"{ICON_EMOJI[k]} {k}")
                    color = st.color_picker("Color", value=c["color_hex"])
                    archived = st.checkbox("Archived (hidden from new entries)", value=c["is_archived"])
                    if st.form_submit_button("Save", type="primary"):
                        if not name.strip():
                            st.error("Name is required.")
                        else:
                            try:
                                ctx.store.update_category(ctx.uid, c["id"], name, icon, color.upper(), archived)
                            except UniqueViolation:
                                st.error("A category with that name already exists.")
                            else:
                                flash("Category updated")
                                st.rerun()
            with c3.popover("🗑️", help="Delete"):
                used = ctx.store.category_usage(ctx.uid, c["id"])
                if used:
                    st.write(f"Used by {used} transaction(s). Archive it instead to hide it from new entries.")
                else:
                    st.write(f"Delete **{c['name']}**?")
                    if st.button("Delete", type="primary", key=f"cat_del_{c['id']}"):
                        ctx.store.delete_category(ctx.uid, c["id"])
                        flash("Category deleted", "info")
                        st.rerun()
    with st.expander("➕ Add category"):
        with st.form("cat_new", clear_on_submit=True):
            name = st.text_input("Name", max_chars=40)
            ttype = st.radio("Type", ["expense", "income"], horizontal=True, format_func=str.title)
            icon = st.selectbox("Icon", ICONS, format_func=lambda k: f"{ICON_EMOJI[k]} {k}")
            color = st.color_picker("Color", value="#5B8CFF")
            if st.form_submit_button("Add", type="primary"):
                if not name.strip():
                    st.error("Name is required.")
                else:
                    try:
                        ctx.store.add_category(ctx.uid, name, ttype, icon, color.upper())
                    except UniqueViolation:
                        st.error("A category with that name already exists.")
                    else:
                        flash("Category added")
                        st.rerun()


def _data(ctx: Ctx) -> None:
    c1, c2 = st.columns(2)
    c1.download_button("⬇️ All transactions (CSV)", width="stretch",
                       data=transactions_csv(ctx.transactions, ctx.cats, ctx.cur, ctx.bundle).encode("utf-8"),
                       file_name=f"clearledger-transactions-all-{ctx.today.isoformat()}.csv", mime="text/csv")
    c2.download_button("⬇️ Full backup (JSON)", width="stretch",
                       data=ctx.store.export_all(ctx.uid).encode("utf-8"),
                       file_name=f"clearledger-backup-{ctx.today.isoformat()}.json", mime="application/json")


def _account(ctx: Ctx) -> None:
    with st.form("password", clear_on_submit=True):
        st.markdown("**Change password**")
        current = st.text_input("Current password", type="password", autocomplete="current-password")
        new = st.text_input("New password (8+ characters)", type="password", autocomplete="new-password")
        confirm = st.text_input("Confirm new password", type="password", autocomplete="new-password")
        if st.form_submit_button("Update password"):
            if new != confirm:
                st.error("New passwords do not match.")
            else:
                err = auth.change_password(ctx.store, ctx.uid, current, new)
                if err:
                    st.error(err)
                else:
                    flash("Password updated")
                    st.rerun()
    with st.expander("⚠️ Delete account"):
        st.write("This permanently deletes your account and all transactions, budgets and categories.")
        with st.form("delete_account"):
            pw = st.text_input("Confirm with your password", type="password")
            ok = st.checkbox("I understand this cannot be undone")
            if st.form_submit_button("Delete my account", type="primary"):
                user = ctx.store.user_by_id(ctx.uid)
                if not ok:
                    st.error("Tick the confirmation box first.")
                elif not user or not auth.verify_password(pw, user["password_hash"]):
                    st.error("Password is incorrect.")
                else:
                    ctx.store.delete_user(ctx.uid)
                    st.session_state.clear()
                    st.rerun()


def render(ctx: Ctx) -> None:
    st.title("Settings")
    tabs = st.tabs(["Profile", "Currency", "Budget alerts", "Categories", "Data & export", "Account"])
    with tabs[0]:
        _profile(ctx)
    with tabs[1]:
        _currency(ctx)
    with tabs[2]:
        _alerts(ctx)
    with tabs[3]:
        _categories(ctx)
    with tabs[4]:
        _data(ctx)
    with tabs[5]:
        _account(ctx)
    st.caption(f"Signed in as {ctx.user['email']} · total entries: {len(ctx.transactions)} · "
               f"opening balance {fmt(ctx.user['opening_balance'], ctx.user['opening_balance_currency'])}")

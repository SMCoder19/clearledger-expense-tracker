"""Sign in / sign up and first-run onboarding."""

from __future__ import annotations

import streamlit as st

from .. import auth
from ..constants import CURRENCY_CODES
from ..dates import timezone_options
from ..money import parse_positive_amount, parse_signed_amount
from .common import currency_label, flash


def render_auth(store) -> None:
    st.title("💸 ClearLedger")
    st.caption("Track spending, budgets and cash flow across currencies.")
    sign_in_tab, sign_up_tab = st.tabs(["Sign in", "Create account"])
    with sign_in_tab:
        with st.form("signin"):
            email = st.text_input("Email", autocomplete="email")
            password = st.text_input("Password", type="password", autocomplete="current-password")
            if st.form_submit_button("Sign in", type="primary", width="stretch"):
                user, err = auth.sign_in(store, email, password)
                if err:
                    st.error(err)
                else:
                    st.session_state["user_id"] = user["id"]
                    st.rerun()
    with sign_up_tab:
        with st.form("signup"):
            name = st.text_input("Display name", max_chars=80)
            email = st.text_input("Email", key="su_email", autocomplete="email")
            password = st.text_input("Password (8+ characters)", type="password", key="su_pw",
                                     autocomplete="new-password")
            confirm = st.text_input("Confirm password", type="password", autocomplete="new-password")
            if st.form_submit_button("Create account", type="primary", width="stretch"):
                if password != confirm:
                    st.error("Passwords do not match.")
                else:
                    user, err = auth.sign_up(store, email, password, name)
                    if err:
                        st.error(err)
                    else:
                        st.session_state["user_id"] = user["id"]
                        flash("Account created")
                        st.rerun()


def render_onboarding(store, user: dict) -> None:
    st.title(f"Welcome, {user['display_name']} 👋")
    st.write("A few quick settings and you're ready. You can change all of these later in Settings.")
    tzs = timezone_options()
    with st.form("onboarding"):
        cur = st.selectbox("1. Preferred display currency (required)", CURRENCY_CODES,
                           index=CURRENCY_CODES.index(user["preferred_currency"]), format_func=currency_label)
        tz = st.selectbox("2. Timezone", tzs, index=tzs.index(user["timezone"]) if user["timezone"] in tzs else 0)
        opening = st.text_input("3. Opening balance (optional, can be negative)", placeholder="0")
        budget = st.text_input("4. Default monthly budget (optional)", placeholder="e.g. 2000")
        if st.form_submit_button("Start tracking", type="primary", width="stretch"):
            ob, err1 = parse_signed_amount(opening, cur)
            bud, err2 = (None, None) if not budget.strip() else parse_positive_amount(budget, cur)
            if err1 or err2:
                st.error(err1 or err2)
                return
            store.update_user(user["id"], preferred_currency=cur, timezone=tz, opening_balance=ob,
                              opening_balance_currency=cur, default_monthly_budget=bud,
                              default_monthly_budget_currency=cur, onboarding_completed=True)
            st.session_state["display_currency"] = cur
            flash("You're all set!")
            st.rerun()

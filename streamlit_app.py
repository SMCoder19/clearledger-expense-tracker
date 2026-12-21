"""ClearLedger expense tracker: Streamlit edition.

Run locally:   streamlit run streamlit_app.py
Needs a Postgres connection string (Supabase) in .streamlit/secrets.toml as DATABASE_URL,
or in the DATABASE_URL environment variable.
"""

from __future__ import annotations

import os

import streamlit as st

st.set_page_config(page_title="ClearLedger", page_icon="💸", layout="wide")

from clearledger.constants import CURRENCY_CODES  # noqa: E402
from clearledger.db import Store  # noqa: E402
from clearledger.views import auth_view, budget, daily_log, dashboard, insights, settings  # noqa: E402
from clearledger.views import transactions as transactions_view  # noqa: E402
from clearledger.views.common import currency_label, load_ctx, show_flash  # noqa: E402


def database_url() -> str | None:
    try:
        if "DATABASE_URL" in st.secrets:
            return st.secrets["DATABASE_URL"]
    except Exception:  # no secrets file
        pass
    return os.environ.get("DATABASE_URL")


@st.cache_resource(show_spinner="Connecting to the database…")
def get_store(url: str) -> Store:
    return Store(url)


def setup_help(error: str | None = None) -> None:
    st.title("💸 ClearLedger")
    st.error(error or "No database configured.")
    st.markdown(
        "Add your Supabase Postgres connection string as `DATABASE_URL`:\n\n"
        "- **Streamlit Community Cloud:** app → ⋮ → Settings → Secrets\n"
        "- **Locally:** `.streamlit/secrets.toml`\n\n"
        "```toml\nDATABASE_URL = \"postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres\"\n```\n"
        "Use the **Session pooler** string from Supabase → Connect (it works over IPv4)."
    )
    st.stop()


def main() -> None:
    url = database_url()
    if not url:
        setup_help()
    try:
        store = get_store(url)
    except Exception as e:  # noqa: BLE001
        get_store.clear()
        setup_help(f"Could not connect to the database: {type(e).__name__}. Check DATABASE_URL and that the "
                   "Supabase project is running.")

    show_flash()
    user_id = st.session_state.get("user_id")
    if not user_id:
        auth_view.render_auth(store)
        return

    ctx = load_ctx(store, user_id)
    if ctx is None:  # account deleted elsewhere
        st.session_state.clear()
        st.rerun()
    if not ctx.user["onboarding_completed"]:
        auth_view.render_onboarding(store, ctx.user)
        return

    with st.sidebar:
        st.markdown(f"### 💸 ClearLedger\n{ctx.user['display_name']}")
        cur = st.selectbox("Display currency", CURRENCY_CODES, index=CURRENCY_CODES.index(ctx.cur),
                           format_func=currency_label, key="display_currency_sel")
        if cur != ctx.cur:
            st.session_state["display_currency"] = cur
            st.rerun()
        if ctx.bundle.get("source") == "fallback":
            st.caption("⚠️ Live exchange rates unavailable; using reference rates.")

    pages = [
        st.Page(lambda: dashboard.render(ctx), title="Dashboard", icon="📊", url_path="dashboard", default=True),
        st.Page(lambda: daily_log.render(ctx), title="Daily Log", icon="📝", url_path="log"),
        st.Page(lambda: transactions_view.render(ctx), title="Transactions", icon="📒", url_path="transactions"),
        st.Page(lambda: budget.render(ctx), title="Budget", icon="🎯", url_path="budget"),
        st.Page(lambda: insights.render(ctx), title="Insights", icon="💡", url_path="insights"),
        st.Page(lambda: settings.render(ctx), title="Settings", icon="⚙️", url_path="settings"),
    ]
    nav = st.navigation(pages)
    with st.sidebar:
        st.divider()
        if st.button("Sign out", width="stretch"):
            st.session_state.clear()
            st.rerun()
    nav.run()


main()

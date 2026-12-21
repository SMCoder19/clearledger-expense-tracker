"""Financial summaries, budgets and insights (port of calculations.ts and insights.ts)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from . import dates as D
from .money import convert, display_amount, fmt, round_money, sub_money, add_money, sum_money


def month_tx(txs: list[dict], mk: str) -> list[dict]:
    start, end = D.month_bounds(mk)
    return [t for t in txs if start <= t["transaction_date"] <= end]


def _amt(tx: dict, cur: str, bundle: Optional[dict]) -> float:
    return display_amount(tx, cur, bundle)[0]


def monthly_summary(txs: list[dict], mk: str, cur: str, bundle: Optional[dict]) -> dict:
    items = month_tx(txs, mk)
    income = sum_money([_amt(t, cur, bundle) for t in items if t["transaction_type"] == "income"], cur)
    expenses = sum_money([_amt(t, cur, bundle) for t in items if t["transaction_type"] == "expense"], cur)
    return {
        "month_key": mk,
        "income": income,
        "expenses": expenses,
        "net": sub_money(income, expenses, cur),
        "count": len(items),
    }


def total_balance(txs: list[dict], opening: float, opening_cur: str, cur: str, bundle: Optional[dict]) -> dict:
    opening_conv = convert(opening or 0, opening_cur or cur, cur, bundle)
    income = sum_money([_amt(t, cur, bundle) for t in txs if t["transaction_type"] == "income"], cur)
    expenses = sum_money([_amt(t, cur, bundle) for t in txs if t["transaction_type"] == "expense"], cur)
    return {
        "opening": opening_conv,
        "income": income,
        "expenses": expenses,
        "balance": add_money(opening_conv, sub_money(income, expenses, cur), cur),
    }


def resolve_budget(budgets: list[dict], mk: str, profile: dict, cur: str, bundle: Optional[dict]) -> tuple[Optional[float], str]:
    exact = next((b for b in budgets if b["month_key"] == mk and not b.get("category_id")), None)
    if exact and exact["amount"] > 0:
        return convert(exact["amount"], exact["currency_code"], cur, bundle), "monthly"
    default = profile.get("default_monthly_budget")
    if default is not None and default > 0:
        return convert(default, profile.get("default_monthly_budget_currency") or cur, cur, bundle), "default"
    return None, "unset"


def budget_summary(budgets: list[dict], mk: str, spent: float, profile: dict, cur: str, bundle: Optional[dict]) -> dict:
    amount, source = resolve_budget(budgets, mk, profile, cur, bundle)
    if amount is None:
        return {"has_budget": False, "amount": None, "spent": spent, "remaining": None,
                "pct": None, "status": "unset", "source": "unset"}
    pct = round_money(spent / amount * 100, "USD") if amount > 0 else 0.0
    status = "over_budget" if spent > amount else ("near_limit" if pct >= 80 else "on_track")
    return {"has_budget": True, "amount": amount, "spent": spent, "remaining": sub_money(amount, spent, cur),
            "pct": pct, "status": status, "source": source}


def triggered_thresholds(pct: Optional[float], thresholds: list[int]) -> list[int]:
    if pct is None:
        return []
    return [t for t in sorted(thresholds) if pct >= t]


def category_breakdown(txs: list[dict], cats: dict[str, dict], mk: str, tx_type: str, cur: str, bundle: Optional[dict]) -> list[dict]:
    buckets: dict[str, list[float]] = {}
    for t in month_tx(txs, mk):
        if t["transaction_type"] == tx_type:
            buckets.setdefault(t["category_id"], []).append(_amt(t, cur, bundle))
    total = sum_money([a for v in buckets.values() for a in v], cur)
    out = []
    for cid, amounts in buckets.items():
        c = cats.get(cid, {})
        amount = sum_money(amounts, cur)
        out.append({
            "category_id": cid,
            "name": c.get("name", "Uncategorized"),
            "color": c.get("color_hex", "#94A3B8"),
            "icon": c.get("icon_key", "tag"),
            "amount": amount,
            "share": round(amount / total * 1000) / 10 if total > 0 else 0.0,
            "count": len(amounts),
        })
    out.sort(key=lambda r: r["amount"], reverse=True)
    return out


def daily_series(txs: list[dict], mk: str, cur: str, bundle: Optional[dict]) -> list[dict]:
    n = D.days_in_month(mk)
    inc: list[list[float]] = [[] for _ in range(n)]
    exp: list[list[float]] = [[] for _ in range(n)]
    for t in month_tx(txs, mk):
        i = int(t["transaction_date"][8:10]) - 1
        (inc if t["transaction_type"] == "income" else exp)[i].append(_amt(t, cur, bundle))
    return [{"label": str(i + 1), "income": sum_money(inc[i], cur), "expense": sum_money(exp[i], cur)} for i in range(n)]


def weekly_series(txs: list[dict], mk: str, cur: str, bundle: Optional[dict]) -> list[dict]:
    n = D.days_in_month(mk)
    weeks = (n + 6) // 7
    inc: list[list[float]] = [[] for _ in range(weeks)]
    exp: list[list[float]] = [[] for _ in range(weeks)]
    for t in month_tx(txs, mk):
        i = min((int(t["transaction_date"][8:10]) - 1) // 7, weeks - 1)
        (inc if t["transaction_type"] == "income" else exp)[i].append(_amt(t, cur, bundle))
    return [{"label": f"W{i + 1} ({i * 7 + 1}-{min((i + 1) * 7, n)})",
             "income": sum_money(inc[i], cur), "expense": sum_money(exp[i], cur)} for i in range(weeks)]


def multi_month_series(txs: list[dict], end_mk: str, count: int, cur: str, bundle: Optional[dict],
                       budgets: list[dict], profile: dict) -> list[dict]:
    out = []
    for mk in D.recent_months(end_mk, count):
        s = monthly_summary(txs, mk, cur, bundle)
        b, _ = resolve_budget(budgets, mk, profile, cur, bundle)
        out.append({"month_key": mk, "label": D.month_label(mk, short=True), "income": s["income"],
                    "expense": s["expenses"], "net": s["net"], "budget": b})
    return out


def insights_report(txs: list[dict], cats: dict[str, dict], budgets: list[dict], mk: str, profile: dict,
                    cur: str, bundle: Optional[dict], now: Optional[datetime] = None) -> dict:
    tz = profile.get("timezone") or "UTC"
    prev_mk = D.shift_month(mk, -1)
    n_days = D.days_in_month(mk)
    elapsed = D.elapsed_days(mk, tz, now)
    partial = D.is_current_month(mk, tz, now) and elapsed < n_days
    future = D.is_future_month(mk, tz, now)

    summary = monthly_summary(txs, mk, cur, bundle)
    prev_summary = monthly_summary(txs, prev_mk, cur, bundle)

    cutoff = min(elapsed, D.days_in_month(prev_mk)) if partial else D.days_in_month(prev_mk)
    prev_start, prev_end = f"{prev_mk}-01", f"{prev_mk}-{cutoff:02d}"
    prev_exp_tx = [t for t in txs if t["transaction_type"] == "expense" and prev_start <= t["transaction_date"] <= prev_end]
    prev_comparable = sum_money([_amt(t, cur, bundle) for t in prev_exp_tx], cur)

    change_pct = (round((summary["expenses"] - prev_comparable) / prev_comparable * 1000) / 10
                  if not future and prev_comparable > 0 else None)

    breakdown = category_breakdown(txs, cats, mk, "expense", cur, bundle)
    highest = breakdown[0] if breakdown else None

    prev_by_cat: dict[str, list[float]] = {}
    for t in prev_exp_tx:
        prev_by_cat.setdefault(t["category_id"], []).append(_amt(t, cur, bundle))
    cur_by_cat = {b["category_id"]: b for b in breakdown}
    comparisons = []
    for cid in list(cur_by_cat) + [c for c in prev_by_cat if c not in cur_by_cat]:
        ca = cur_by_cat[cid]["amount"] if cid in cur_by_cat else 0.0
        pa = sum_money(prev_by_cat.get(cid, []), cur)
        if ca == 0 and pa == 0:
            continue
        comparisons.append({
            "category_id": cid,
            "name": cats.get(cid, {}).get("name", "Uncategorized"),
            "color": cats.get(cid, {}).get("color_hex", "#94A3B8"),
            "current": ca, "previous": pa, "diff": round_money(ca - pa, cur),
            "pct": round((ca - pa) / pa * 1000) / 10 if pa > 0 else None,
        })
    comparisons.sort(key=lambda c: abs(c["diff"]), reverse=True)

    bsum = budget_summary(budgets, mk, summary["expenses"], profile, cur, bundle)

    obs: list[dict] = []
    ml, pl = D.month_label(mk, short=True), D.month_label(prev_mk, short=True)
    basis = (f"Partial month comparison: days 1–{elapsed} of {ml} vs days 1–{cutoff} of {pl}."
             if partial else f"Full month comparison: {ml} vs {pl}.")
    first_days = f"the first {cutoff} days of " if partial else ""

    def add(text: str, why: str, tone: str = "neutral") -> None:
        obs.append({"text": text, "basis": why, "tone": tone})

    if future:
        add(f"{ml} has not started yet. Add planned entries or set a monthly budget in advance.",
            "Selected month is in the future relative to your configured timezone.")
    else:
        if highest and summary["expenses"] > 0:
            add(f"{highest['name']} is your largest expense category this month at "
                f"{fmt(highest['amount'], cur)} ({highest['share']:.1f}% of expenses).",
                f"Calculated from {ml} expense transactions.")
        if bsum["has_budget"] and bsum["pct"] is not None:
            pct = round(bsum["pct"])
            if bsum["status"] == "over_budget":
                add(f"You have used {pct}% of your monthly budget ({fmt(abs(bsum['remaining']), cur)} over the limit).",
                    f"Based on {fmt(summary['expenses'], cur)} spent vs {fmt(bsum['amount'], cur)} budget in {ml}.",
                    "caution")
            else:
                add(f"You have used {pct}% of your monthly budget, with {fmt(bsum['remaining'], cur)} remaining.",
                    f"Based on {ml} expenses against your active monthly budget.",
                    "caution" if bsum["status"] == "near_limit" else "positive")
        if prev_comparable > 0 and change_pct is not None:
            if abs(change_pct) < 0.5:
                add(f"Total spending is roughly unchanged compared to the same point in {pl}.", basis)
            elif change_pct > 0:
                add(f"Total spending is {abs(change_pct):.1f}% higher than {first_days}{pl}.", basis)
            else:
                add(f"Total spending is {abs(change_pct):.1f}% lower than {first_days}{pl}.", basis, "positive")
        elif prev_comparable == 0 and summary["expenses"] > 0:
            add(f"Spending started from zero compared to {pl}, totaling {fmt(summary['expenses'], cur)}.",
                f"{basis} No percentage change is reported when the prior baseline is zero.")
        shifts = [c for c in comparisons if c["current"] > 0 and c["previous"] > 0 and abs(c["pct"] or 0) >= 5][:2]
        for s in shifts:
            direction = "higher" if s["pct"] > 0 else "lower"
            add(f"{s['name']} spending is {abs(s['pct']):.1f}% {direction} than "
                f"{'the same period in ' if partial else ''}{pl}.", basis,
                "positive" if direction == "lower" else "neutral")
        new = sorted([c for c in comparisons if c["previous"] == 0 and c["current"] > 0],
                     key=lambda c: c["current"], reverse=True)[:1]
        for c in new:
            add(f"{c['name']} spending started from zero this month at {fmt(c['current'], cur)}.",
                f"{basis} Percentage change is omitted because prior spending was zero.")
        if summary["income"] > 0 or summary["expenses"] > 0:
            if summary["net"] >= 0:
                add(f"Net cash flow for {ml} is {fmt(summary['net'], cur, signed=True)}.",
                    f"Monthly income minus monthly expenses for {ml}.", "positive")
            else:
                add(f"Expenses exceeded recorded income by {fmt(abs(summary['net']), cur)} in {ml}.",
                    f"Monthly income minus monthly expenses for {ml}.")

    return {
        "month_key": mk, "prev_month_key": prev_mk, "partial": partial, "future": future,
        "elapsed": elapsed, "days": n_days, "summary": summary, "prev_summary": prev_summary,
        "prev_comparable": prev_comparable, "change_pct": change_pct,
        "avg_daily_elapsed": round_money(summary["expenses"] / elapsed, cur) if elapsed > 0 else 0.0,
        "avg_daily_full": round_money(summary["expenses"] / n_days, cur),
        "highest": highest, "breakdown": breakdown, "comparisons": comparisons,
        "budget": bsum, "observations": obs,
    }

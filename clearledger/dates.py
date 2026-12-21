"""Month/day helpers that respect the user's timezone."""

from __future__ import annotations

import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Optional

try:
    from zoneinfo import ZoneInfo, available_timezones
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore


def tz_today(tz_name: str, now: Optional[datetime] = None) -> date:
    now = now or datetime.now(timezone.utc)
    try:
        return now.astimezone(ZoneInfo(tz_name)).date()
    except Exception:
        return now.astimezone(timezone.utc).date()


def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def parse_month(mk: str) -> tuple[int, int]:
    y, m = mk.split("-")
    return int(y), int(m)


def days_in_month(mk: str) -> int:
    y, m = parse_month(mk)
    return calendar.monthrange(y, m)[1]


def month_bounds(mk: str) -> tuple[str, str]:
    return f"{mk}-01", f"{mk}-{days_in_month(mk):02d}"


def shift_month(mk: str, delta: int) -> str:
    y, m = parse_month(mk)
    idx = y * 12 + (m - 1) + delta
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


def recent_months(end_mk: str, count: int) -> list[str]:
    return [shift_month(end_mk, -i) for i in range(count - 1, -1, -1)]


def month_label(mk: str, short: bool = False) -> str:
    y, m = parse_month(mk)
    name = calendar.month_abbr[m] if short else calendar.month_name[m]
    return f"{name} {y}"


def is_current_month(mk: str, tz_name: str, now: Optional[datetime] = None) -> bool:
    return month_key(tz_today(tz_name, now)) == mk


def is_future_month(mk: str, tz_name: str, now: Optional[datetime] = None) -> bool:
    return mk > month_key(tz_today(tz_name, now))


def elapsed_days(mk: str, tz_name: str, now: Optional[datetime] = None) -> int:
    today = tz_today(tz_name, now)
    cur = month_key(today)
    if mk < cur:
        return days_in_month(mk)
    if mk > cur:
        return 0
    return today.day


def next_due(d: date, cadence: str) -> date:
    if cadence == "weekly":
        return d + timedelta(days=7)
    if cadence == "monthly":
        y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
        return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))
    try:
        return d.replace(year=d.year + 1)
    except ValueError:  # Feb 29
        return d.replace(year=d.year + 1, day=28)


def timezone_options() -> list[str]:
    try:
        return sorted(available_timezones())
    except Exception:
        return ["UTC"]

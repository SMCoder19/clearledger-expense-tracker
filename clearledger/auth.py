"""Password hashing and sign-in rules.

Hashes use the same `salt:hexkey` scrypt format as server/auth.js (N=16384, r=8, p=1, 64-byte key),
with a PBKDF2-SHA256 fallback for Python builds that lack hashlib.scrypt.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from psycopg.errors import UniqueViolation

MAX_FAILED = 5
LOCK_MINUTES = 15
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


HAS_SCRYPT = hasattr(hashlib, "scrypt")
PBKDF2_ITERATIONS = 600_000


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    if HAS_SCRYPT:
        key = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64)
        return f"{salt}:{key.hex()}"
    # Python builds without OpenSSL scrypt (e.g. macOS system Python) use PBKDF2.
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${key.hex()}"


def verify_password(password: str, stored: str) -> bool:
    if not isinstance(stored, str):
        return False
    try:
        if stored.startswith("pbkdf2_sha256$"):
            _, iters, salt, key_hex = stored.split("$")
            expected = bytes.fromhex(key_hex)
            derived = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iters))
        elif ":" in stored and HAS_SCRYPT:
            salt, key_hex = stored.split(":", 1)
            expected = bytes.fromhex(key_hex)
            derived = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=len(expected))
        else:
            return False
    except (ValueError, MemoryError):
        return False
    return hmac.compare_digest(expected, derived)


def valid_email(email: str) -> bool:
    return isinstance(email, str) and len(email) <= 254 and bool(EMAIL_RE.match(email.strip()))


def password_error(password: str) -> Optional[str]:
    if not isinstance(password, str) or len(password) < 8:
        return "Password must be at least 8 characters."
    if len(password) > 128:
        return "Password must be at most 128 characters."
    return None


def sign_up(store, email: str, password: str, display_name: str) -> tuple[Optional[dict], Optional[str]]:
    email = (email or "").strip()
    if not valid_email(email):
        return None, "Enter a valid email address."
    err = password_error(password)
    if err:
        return None, err
    if store.user_by_email(email):
        return None, "An account with this email already exists."
    name = (display_name or "").strip()[:80] or email.split("@")[0]
    try:
        return store.create_user(email, hash_password(password), name), None
    except UniqueViolation:  # two sign-ups raced for the same email
        return None, "An account with this email already exists."



def sign_in(store, email: str, password: str) -> tuple[Optional[dict], Optional[str]]:
    generic = "Incorrect email or password."
    user = store.user_by_email((email or "").strip())
    if not user:
        verify_password(password or "", "00:00")  # keep timing roughly constant
        return None, generic
    now = datetime.now(timezone.utc)
    if user.get("locked_until") and user["locked_until"] > now:
        mins = max(1, int((user["locked_until"] - now).total_seconds() // 60) + 1)
        return None, f"Too many failed attempts. Try again in about {mins} minute(s)."
    if not verify_password(password or "", user["password_hash"]):
        failed = int(user.get("failed_logins") or 0) + 1
        if failed >= MAX_FAILED:
            store.update_user(user["id"], failed_logins=0, locked_until=now + timedelta(minutes=LOCK_MINUTES))
        else:
            store.update_user(user["id"], failed_logins=failed)
        return None, generic
    if user.get("failed_logins") or user.get("locked_until"):
        store.update_user(user["id"], failed_logins=0, locked_until=None)
    return user, None


def change_password(store, user_id: str, current: str, new: str) -> Optional[str]:
    user = store.user_by_id(user_id)
    if not user or not verify_password(current or "", user["password_hash"]):
        return "Current password is incorrect."
    err = password_error(new)
    if err:
        return err
    store.update_user(user_id, password_hash=hash_password(new))
    return None

"""Shared constants for the ClearLedger Streamlit app (mirrors the React app)."""

from __future__ import annotations

# code -> (name, symbol, minor units)
CURRENCIES: dict[str, tuple[str, str, int]] = {
    "INR": ("Indian Rupee", "₹", 2),
    "USD": ("US Dollar", "$", 2),
    "EUR": ("Euro", "€", 2),
    "GBP": ("British Pound", "£", 2),
    "JPY": ("Japanese Yen", "¥", 0),
    "AUD": ("Australian Dollar", "A$", 2),
    "CAD": ("Canadian Dollar", "C$", 2),
    "SGD": ("Singapore Dollar", "S$", 2),
    "AED": ("UAE Dirham", "AED ", 2),
    "CHF": ("Swiss Franc", "CHF ", 2),
    "CNY": ("Chinese Yuan", "CN¥", 2),
    "HKD": ("Hong Kong Dollar", "HK$", 2),
    "NZD": ("New Zealand Dollar", "NZ$", 2),
    "SEK": ("Swedish Krona", "SEK ", 2),
    "NOK": ("Norwegian Krone", "NOK ", 2),
    "DKK": ("Danish Krone", "DKK ", 2),
    "MXN": ("Mexican Peso", "MX$", 2),
    "BRL": ("Brazilian Real", "R$", 2),
    "ZAR": ("South African Rand", "R", 2),
    "KRW": ("South Korean Won", "₩", 0),
    "THB": ("Thai Baht", "฿", 2),
    "MYR": ("Malaysian Ringgit", "RM", 2),
    "IDR": ("Indonesian Rupiah", "Rp", 0),
    "PHP": ("Philippine Peso", "₱", 2),
    "PLN": ("Polish Zloty", "zł", 2),
    "TRY": ("Turkish Lira", "₺", 2),
    "SAR": ("Saudi Riyal", "SAR ", 2),
    "ILS": ("Israeli New Shekel", "₪", 2),
}
CURRENCY_CODES = list(CURRENCIES.keys())

# Offline reference rates per 1 USD, used only when live and cached rates are unavailable.
FALLBACK_USD_RATES: dict[str, float] = {
    "USD": 1, "INR": 84.5, "EUR": 0.92, "GBP": 0.79, "JPY": 151.0, "AUD": 1.54,
    "CAD": 1.39, "SGD": 1.34, "AED": 3.6725, "CHF": 0.88, "CNY": 7.23, "HKD": 7.78,
    "NZD": 1.69, "SEK": 10.75, "NOK": 10.95, "DKK": 6.86, "MXN": 20.1, "BRL": 5.75,
    "ZAR": 18.0, "KRW": 1390.0, "THB": 34.4, "MYR": 4.44, "IDR": 15850.0, "PHP": 58.3,
    "PLN": 4.05, "TRY": 34.4, "SAR": 3.75, "ILS": 3.72,
}

PAYMENT_METHODS = ["", "Cash", "UPI", "Card", "Bank Transfer", "Other"]
CADENCES = ["weekly", "monthly", "yearly"]
TX_TYPES = ["expense", "income"]

STARTER_CATEGORIES = [
    ("Food & Dining", "expense", "utensils", "#F97316"),
    ("Transport", "expense", "car", "#38BDF8"),
    ("Shopping", "expense", "shopping-bag", "#A78BFA"),
    ("Bills & Utilities", "expense", "zap", "#FACC15"),
    ("Entertainment", "expense", "film", "#EC4899"),
    ("Health", "expense", "heart-pulse", "#F43F5E"),
    ("Education", "expense", "graduation-cap", "#6366F1"),
    ("Travel", "expense", "plane", "#14B8A6"),
    ("Personal Care", "expense", "sparkles", "#E879F9"),
    ("Other Expense", "expense", "receipt", "#94A3B8"),
    ("Salary / Allowance", "income", "briefcase", "#34D399"),
    ("Freelance / Business", "income", "laptop", "#22D3EE"),
    ("Investment / Interest", "income", "trending-up", "#60A5FA"),
    ("Gift / Refund", "income", "gift", "#A3E635"),
    ("Other Income", "income", "wallet", "#818CF8"),
]

ICON_EMOJI = {
    "utensils": "🍽️", "car": "🚗", "shopping-bag": "🛍️", "zap": "⚡", "film": "🎬",
    "heart-pulse": "❤️", "graduation-cap": "🎓", "plane": "✈️", "sparkles": "✨",
    "receipt": "🧾", "briefcase": "💼", "laptop": "💻", "trending-up": "📈",
    "gift": "🎁", "wallet": "👛", "tag": "🏷️", "home": "🏠", "coffee": "☕",
    "gamepad": "🎮", "baby": "🍼", "paw": "🐾", "dumbbell": "🏋️",
}

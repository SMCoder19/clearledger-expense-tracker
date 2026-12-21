// Seed reference rates relative to 1 USD (used only as offline fallback when live
// Frankfurter/ECB rates cannot be reached and no cached rates exist yet).
const FALLBACK_USD_RATES = {
  USD: 1,
  INR: 84.5,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 151.0,
  AUD: 1.54,
  CAD: 1.39,
  SGD: 1.34,
  AED: 3.6725,
  CHF: 0.88,
  CNY: 7.23,
  HKD: 7.78,
  NZD: 1.69,
  SEK: 10.75,
  NOK: 10.95,
  DKK: 6.86,
  MXN: 20.1,
  BRL: 5.75,
  ZAR: 18.0,
  KRW: 1390.0,
  THB: 34.4,
  MYR: 4.44,
  IDR: 15850.0,
  PHP: 58.3,
  PLN: 4.05,
  TRY: 34.4,
  SAR: 3.75,
  ILS: 3.72,
};

const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

function convertTableToBase(usdRates, targetBase) {
  const base = targetBase.toUpperCase();
  const baseRateInUsd = usdRates[base] ?? 1;
  const out = {};
  for (const [code, rate] of Object.entries(usdRates)) {
    out[code] = rate / baseRateInUsd;
  }
  out[base] = 1;
  return out;
}

export async function getExchangeRates(db, requestedBase = 'USD', forceRefresh = false) {
  const base = (requestedBase || 'USD').toUpperCase();
  const apiUrl = process.env.EXCHANGE_RATE_API_URL ?? 'https://api.frankfurter.app';

  // Read cached USD-based rows
  const cachedRows = db
    .prepare(
      `SELECT quote_currency, rate, rate_date, provider, fetched_at
       FROM exchange_rates
       WHERE base_currency = 'USD'
       ORDER BY rate_date DESC`,
    )
    .all();

  const latestFetchedAt = cachedRows.length > 0 ? cachedRows[0].fetched_at : null;
  const latestRateDate = cachedRows.length > 0 ? cachedRows[0].rate_date : null;
  const isFresh =
    latestFetchedAt && Date.now() - new Date(latestFetchedAt).getTime() < CACHE_TTL_MS;

  if (!forceRefresh && isFresh && cachedRows.length >= 10) {
    const usdRates = { ...FALLBACK_USD_RATES, USD: 1 };
    for (const row of cachedRows) {
      if (row.rate_date === latestRateDate) {
        usdRates[row.quote_currency] = Number(row.rate);
      }
    }
    return {
      base_currency: base,
      rates: convertTableToBase(usdRates, base),
      rate_date: latestRateDate,
      source: 'cached',
      provider: cachedRows[0].provider || 'frankfurter',
      fetched_at: latestFetchedAt,
    };
  }

  // Try fetching live keyless rates from Frankfurter (ECB data)
  if (apiUrl !== 'disabled') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${apiUrl.replace(/\/$/, '')}/latest?from=USD`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = await res.json();
        if (json && json.rates && typeof json.rates === 'object') {
          const fetchedAt = new Date().toISOString();
          const rateDate = json.date || fetchedAt.slice(0, 10);
          const usdRates = { ...FALLBACK_USD_RATES, USD: 1 };

          const upsert = db.prepare(
            `INSERT INTO exchange_rates (base_currency, quote_currency, rate, rate_date, provider, fetched_at)
             VALUES ('USD', ?, ?, ?, 'frankfurter', ?)
             ON CONFLICT(base_currency, quote_currency, rate_date)
             DO UPDATE SET rate = excluded.rate, fetched_at = excluded.fetched_at`,
          );

          for (const [code, rate] of Object.entries(json.rates)) {
            if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
              usdRates[code.toUpperCase()] = rate;
              upsert.run(code.toUpperCase(), rate, rateDate, fetchedAt);
            }
          }
          upsert.run('USD', 1, rateDate, fetchedAt);

          return {
            base_currency: base,
            rates: convertTableToBase(usdRates, base),
            rate_date: rateDate,
            source: 'live',
            provider: 'frankfurter (ECB)',
            fetched_at: fetchedAt,
          };
        }
      }
    } catch {
      // Fall through gracefully to cached/fallback rates
    }
  }

  if (cachedRows.length > 0 && latestRateDate) {
    const usdRates = { ...FALLBACK_USD_RATES, USD: 1 };
    for (const row of cachedRows) {
      if (row.rate_date === latestRateDate) {
        usdRates[row.quote_currency] = Number(row.rate);
      }
    }
    return {
      base_currency: base,
      rates: convertTableToBase(usdRates, base),
      rate_date: latestRateDate,
      source: 'cached',
      provider: cachedRows[0].provider || 'frankfurter',
      fetched_at: latestFetchedAt,
    };
  }

  return {
    base_currency: base,
    rates: convertTableToBase(FALLBACK_USD_RATES, base),
    rate_date: 'reference',
    source: 'fallback',
    provider: 'built-in reference table',
    fetched_at: new Date().toISOString(),
  };
}

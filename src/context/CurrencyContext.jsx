import { createContext, useContext } from 'react';

// Vibe Wear sells in ONE currency only: Ghana Cedis (GHS), for every customer in
// every country. Prices are stored in GHS in the database and shown exactly as
// stored — there's no exchange-rate fetching, no country detection and no
// currency switcher. (Previously prices were stored in USD and converted for
// display; see scripts/migrate-prices-usd-to-ghs.js for the one-time migration.)
export const CURRENCY = { code: 'GHS', symbol: '₵', name: 'Ghana Cedi', flag: '🇬🇭', locale: 'en-GH' };

function formatGHS(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '—';
  try {
    return new Intl.NumberFormat(CURRENCY.locale, {
      style: 'currency', currency: 'GHS', minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${CURRENCY.symbol}${n.toFixed(2)}`;
  }
}

const value = {
  currency: CURRENCY.code,
  currentCurrency: CURRENCY,
  formatPrice: formatGHS,
  convert: (amount) => amount, // kept so existing callers keep working; GHS in = GHS out
};

const CurrencyContext = createContext(value);

export function CurrencyProvider({ children }) {
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

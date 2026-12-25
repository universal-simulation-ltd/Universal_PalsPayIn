import { getT, usesDecimalComma } from '../i18n/runtime';

// Money is an integer count of minor units. There is no floating-point value
// anywhere in the ledger, at any point, ever. `assertMinor` guards every
// arithmetic path; a non-integer here means a bug upstream, not a rounding
// preference.

/** ISO 4217 currencies whose minor-unit exponent is NOT 2. */
const EXPONENT_0 = new Set(['JPY', 'KRW', 'CLP', 'VND', 'ISK', 'XOF', 'XAF', 'XPF']);
const EXPONENT_3 = new Set(['BHD', 'KWD', 'JOD', 'OMR', 'TND', 'IQD', 'LYD']);

/** Currencies offered in the picker; any valid ISO code typed in still works. */
export const COMMON_CURRENCIES = [
  'GBP', 'EUR', 'USD', 'AUD', 'CAD', 'CHF', 'JPY', 'NZD', 'SEK', 'NOK',
  'DKK', 'PLN', 'CZK', 'HUF', 'TRY', 'AED', 'THB', 'INR', 'ZAR', 'MXN',
];

export function currencyExponent(code: string): number {
  if (EXPONENT_0.has(code)) return 0;
  if (EXPONENT_3.has(code)) return 3;
  return 2;
}

export function assertMinor(n: number, context: string): number {
  if (!Number.isSafeInteger(n)) {
    throw new Error(`Non-integer money in ${context}: ${n}`);
  }
  return n;
}

/**
 * Turn what somebody typed into a plain "-1234.56" string, or null if it
 * cannot be read one way only. A comma is the decimal key on most of Europe's
 * phone keypads, so "12,50" is twelve and a half, never twelve hundred and
 * fifty. Three digits after a single comma ("1,250") is a thousands mark,
 * unless the reader writes decimals with a comma, when it is refused.
 */
function toPlainNumber(text: string, decimals: number, decimalComma: boolean): string | null {
  const t = text.replace(/[\s\u00a0\u202f'’]/g, '');
  const m = /^(-?)([\d.,]+)$/.exec(t);
  if (!m || !/\d/.test(m[2])) return null;
  const [, sign, body] = m;
  const commas = body.split(',').length - 1;
  const dots = body.split('.').length - 1;
  const grouped = (s: string, sep: ',' | '.') => new RegExp(`^[1-9]\\d{0,2}(\\${sep}\\d{3})+$`).test(s);
  if (commas && dots) {
    // Both marks: the last one is the decimal point, the other groups thousands.
    const dec = body.lastIndexOf(',') > body.lastIndexOf('.') ? ',' : '.';
    const [whole, frac, ...more] = body.split(dec);
    if (more.length || !grouped(whole, dec === ',' ? '.' : ',')) return null;
    return `${sign}${whole.replace(/[.,]/g, '')}.${frac}`;
  }
  if (commas > 1) return grouped(body, ',') ? sign + body.replace(/,/g, '') : null;
  if (dots > 1) return grouped(body, '.') ? sign + body.replace(/\./g, '') : null;
  if (commas === 1) {
    if (decimals !== 3 && grouped(body, ',')) return decimalComma ? null : sign + body.replace(',', '');
    return sign + body.replace(',', '.');
  }
  return sign + body;
}

/** Parse user input like "42.60" or "42,60" into minor units for a currency. null = invalid. */
export function parseAmount(text: string, currency: string, decimalComma = usesDecimalComma()): number | null {
  const exp = currencyExponent(currency);
  const plain = toPlainNumber(text.trim(), exp, decimalComma);
  if (plain === null) return null;
  const neg = plain.startsWith('-');
  const [whole, frac = ''] = (neg ? plain.slice(1) : plain).split('.');
  if (frac.length > exp) return null; // more precision than the currency has
  const minor = parseInt(whole || '0', 10) * 10 ** exp + parseInt(frac.padEnd(exp, '0') || '0', 10);
  if (!Number.isSafeInteger(minor)) return null;
  return neg && minor !== 0 ? -minor : minor;
}

/** A percentage as typed ("33.33" or "33,33") in basis points. null = not a percentage with at most two decimals. */
export function parsePercent(text: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{0,2}))?$/.exec(text.trim().replace(/\s*%$/, ''));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}

/** Today on this device's calendar, as yyyy-mm-dd. `toISOString` would give UTC's day. */
export function localToday(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Format minor units for display, e.g. 4260 GBP -> "£42.60". */
export function formatAmount(minor: number, currency: string, opts?: { sign?: boolean }): string {
  assertMinor(minor, 'formatAmount');
  const exp = currencyExponent(currency);
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 10 ** exp);
  const frac = String(abs % 10 ** exp).padStart(exp, '0');
  const symbol = CURRENCY_SYMBOLS[currency];
  // Thousands and decimal marks as the reader writes them.
  const locale = getT().locale;
  const num = exp === 0 ? String(whole) : `${whole.toLocaleString(locale)}${usesDecimalComma() ? ',' : '.'}${frac}`;
  const prefix = neg ? '-' : opts?.sign ? '+' : '';
  return symbol ? `${prefix}${symbol}${num}` : `${prefix}${num} ${currency}`;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  GBP: '£', EUR: '€', USD: '$', JPY: '¥', AUD: 'A$', CAD: 'C$', NZD: 'NZ$', INR: '₹', TRY: '₺', THB: '฿',
};

/**
 * A user-supplied exchange rate, stored exactly as typed: `amount` in `from`
 * currency was worth `equals` in `to` currency. Never a float, never fetched.
 */
export interface UserRate {
  from: string;
  fromMinor: number;
  to: string;
  toMinor: number;
}

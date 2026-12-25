// Bring a group in from Splitwise's "Export as spreadsheet" CSV.
//
//   Date, Description, Category, Cost, Currency, <one column per person>
//   …one row per entry, then a "Total balance" row with a blank Cost.
//
// A person's cell is what they paid minus their share: positive means the
// others owe them for it. The columns are read by position, because the
// headings follow the exporter's language. Nothing is rounded or guessed: a
// line that does not add up refuses the whole file, and the result is checked
// against the file's own totals before it is offered.

import { balances } from './balances';
import { MEMBER_COLOURS } from './codec';
import { effectiveLedger, type EventId, type LedgerEvent } from './events';
import { currencyExponent } from './money';

export const MAX_IMPORT_PEOPLE = 30;

export type SplitwiseProblem = 'not-splitwise' | 'people' | 'line' | 'sum' | 'totals' | 'empty';

export class SplitwiseError extends Error {
  constructor(
    public code: SplitwiseProblem,
    /** 1-based line of the file, where one line is at fault. */
    public line?: number,
  ) {
    super(`Splitwise file: ${code}${line ? ` (line ${line})` : ''}`);
  }
}

export interface SplitwiseImport {
  payload: { groupId: string; name: string; events: LedgerEvent[] };
  expenses: number;
  payments: number;
  /** Lines that change nobody's balance (someone paid only for themselves). */
  leftOut: number;
  /** Lines more than one person paid: brought in as what each is owed. */
  severalPayers: number;
}

/** RFC 4180 rows: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

/** "-12.50" in minor units. Extra decimals are accepted only when they are zeros; null = not an amount. */
function cellMinor(text: string, currency: string): number | null {
  const t = text.trim();
  if (t === '') return 0;
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t);
  if (!m) return null;
  const exp = currencyExponent(currency);
  const frac = m[3] ?? '';
  if (/[^0]/.test(frac.slice(exp))) return null;
  const minor = Number(m[2]) * 10 ** exp + Number(frac.slice(0, exp).padEnd(exp, '0') || '0');
  if (!Number.isSafeInteger(minor)) return null;
  return m[1] && minor ? -minor : minor;
}

/** "weekend-away_2024-02-01_export.csv" → "Weekend away". */
export function groupNameFromFile(fileName: string): string {
  const stem = fileName
    .replace(/\.csv$/i, '')
    .replace(/( \(\d+\))?$/, '')
    .replace(/[_ -]\d{4}-\d{2}-\d{2}([_ -]export)?$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return stem ? stem[0].toUpperCase() + stem.slice(1) : 'Splitwise';
}

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The same file always makes the same group and the same entry ids, so opening
 * it twice opens the group rather than doubling it.
 */
export async function readSplitwise(text: string, fileName: string, now = Date.now()): Promise<SplitwiseImport> {
  const rows = parseCsv(text)
    .map((cells, i) => ({ cells: cells.map((c) => c.trim()), line: i + 1 }))
    .filter((r) => r.cells.some((c) => c !== ''));
  const [header, ...body] = rows;
  if (!header || header.cells.length < 7 || !body.length || !/^\d{4}-\d{2}-\d{2}$/.test(body[0].cells[0])) {
    throw new SplitwiseError('not-splitwise');
  }
  const names = header.cells.slice(5);
  if (names.length > MAX_IMPORT_PEOPLE || names.some((n) => !n)) throw new SplitwiseError('people');

  const groupId = (await digest(text)).slice(0, 32);
  let count = 0;
  const ids: EventId[] = [];
  const nextId = async () => (await digest(`${groupId}:${count++}`)).slice(0, 12);
  // A second apart, so the file's order survives (timestamps are whole seconds).
  const start = Math.floor(now / 1000) * 1000 - (names.length + body.length * names.length) * 1000;
  let clock = 0;
  const base = async () => ({ id: await nextId(), author: 'splitwise', at: start + clock++ * 1000 });

  const events: LedgerEvent[] = [];
  for (const [i, name] of names.entries()) {
    const b = await base();
    ids.push(b.id);
    events.push({ kind: 'member', ...b, name, colour: MEMBER_COLOURS[i % MEMBER_COLOURS.length] });
  }

  const sums = new Map<string, number[]>();
  const totals: { currency: string; cells: number[]; line: number }[] = [];
  let expenses = 0;
  let payments = 0;
  let leftOut = 0;
  let severalPayers = 0;

  for (const { cells, line } of body) {
    const [date, description, category, costText, currency] = cells;
    const bad = () => new SplitwiseError('line', line);
    if (cells.length !== header.cells.length || !/^[A-Z]{3}$/.test(currency)) throw bad();
    const d = cells.slice(5).map((c) => cellMinor(c, currency));
    if (d.some((v) => v === null)) throw bad();
    const nets = d as number[];
    if (costText === '') {
      totals.push({ currency, cells: nets, line });
      continue;
    }
    const cost = cellMinor(costText, currency);
    if (cost === null || cost < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw bad();
    if (nets.reduce((a, b) => a + b, 0) !== 0) throw new SplitwiseError('sum', line);

    const up = nets.flatMap((v, i) => (v > 0 ? [{ i, v }] : []));
    const down = nets.flatMap((v, i) => (v < 0 ? [{ i, v: -v }] : []));
    if (up.length === 0) {
      leftOut++;
      continue;
    }
    const lent = up.reduce((a, c) => a + c.v, 0);
    if (lent > cost) throw bad();
    const sum = sums.get(currency) ?? nets.map(() => 0);
    sums.set(currency, sum.map((v, i) => v + nets[i]));
    const text = { currency, date, description: description || category || 'Splitwise' };

    if (category.toLowerCase() === 'payment' && up.length === 1 && down.length === 1 && lent === cost) {
      events.push({ kind: 'payment', ...(await base()), from: ids[up[0].i], to: ids[down[0].i], minor: cost, currency, date, ...(description ? { note: description } : {}) });
      payments++;
      continue;
    }

    // One payer: their own share is what they did not lend. Several: the file
    // does not say who paid how much, so each gets an entry for what they are
    // owed, shared among the people who owe.
    const single = up.length === 1;
    if (!single) severalPayers++;
    const left = down.map((x) => ({ ...x }));
    for (const payer of up) {
      const amounts: { member: EventId; minor: number }[] = [];
      let need = payer.v;
      for (const debtor of left) {
        const take = Math.min(need, debtor.v);
        if (take === 0) continue;
        amounts.push({ member: ids[debtor.i], minor: take });
        debtor.v -= take;
        need -= take;
      }
      const own = single ? cost - lent : 0;
      if (own > 0) amounts.push({ member: ids[payer.i], minor: own });
      events.push({
        kind: 'expense', ...(await base()), ...text, payer: ids[payer.i], minor: payer.v + own,
        ...(category && category !== 'General' ? { category } : {}),
        split: { mode: 'exact', amounts },
      });
      expenses++;
    }
  }

  if (expenses + payments === 0) throw new SplitwiseError('empty');

  // The balances the app will show must be the ones the file ends with.
  const shown = balances(effectiveLedger(events)).nets;
  const agrees = (currency: string, cells: number[]) => ids.every((id, i) => (shown.get(currency)?.get(id) ?? 0) === cells[i]);
  for (const [currency, cells] of sums) if (!agrees(currency, cells)) throw new SplitwiseError('totals');
  for (const t of totals) if (!agrees(t.currency, t.cells)) throw new SplitwiseError('totals', t.line);

  return { payload: { groupId, name: groupNameFromFile(fileName), events }, expenses, payments, leftOut, severalPayers };
}

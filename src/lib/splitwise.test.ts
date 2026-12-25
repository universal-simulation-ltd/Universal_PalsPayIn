import { describe, expect, it } from 'vitest';
import { balances } from './balances';
import { decodeLedger, encodeLedger, minimumVersion } from './codec';
import { effectiveLedger } from './events';
import { groupNameFromFile, parseCsv, readSplitwise, type SplitwiseError } from './splitwise';

const HEAD = 'Date,Description,Category,Cost,Currency,Alice,Bob,Carol,Dave';
const file = (...lines: string[]) => [HEAD, '', ...lines, ''].join('\r\n');

// The rows of a real Splitwise export, as published in Spliit's issue 342.
const REAL = file(
  '2025-05-16,Altruist payment,General,20.00,USD,20.00,-10.00,-10.00,0.00',
  '2025-05-16,By percentage,General,40.00,USD,-20.00,30.00,-10.00,0.00',
  '2025-05-16,By shares,General,50.00,USD,-10.00,-30.00,40.00,0.00',
  '2025-05-17,Income,General,30.00,USD,-20.00,10.00,10.00,0.00',
  '2025-05-17,Bob paid Carol,Payment,10.00,USD,0.00,10.00,-10.00,0.00',
  '2025-05-17,Self-payment,General,100.00,USD,0.00,0.00,0.00,0.00',
  '',
  '2025-05-17,Total balance, , ,USD,-30.00,10.00,20.00,0.00',
);

const netsByName = (r: Awaited<ReturnType<typeof readSplitwise>>, currency: string) => {
  const ledger = effectiveLedger(r.payload.events);
  const nets = balances(ledger).nets.get(currency);
  return Object.fromEntries(ledger.members.map((m) => [m.name, nets?.get(m.id) ?? 0]));
};

const failure = async (text: string) => readSplitwise(text, 'x.csv').then(() => null, (e: SplitwiseError) => [e.code, e.line]);

describe('Splitwise import', () => {
  it('ends on the same balances as the file, to the penny', async () => {
    const r = await readSplitwise(REAL, 'trip_2025-05-17_export.csv');
    expect(netsByName(r, 'USD')).toEqual({ Alice: -3000, Bob: 1000, Carol: 2000, Dave: 0 });
    expect(r).toMatchObject({ payments: 1, leftOut: 1, severalPayers: 1, expenses: 5 });
    expect(r.payload.name).toBe('Trip');
    expect(effectiveLedger(r.payload.events).members.map((m) => m.name)).toEqual(['Alice', 'Bob', 'Carol', 'Dave']);
  });

  it('keeps the payer’s own share, and makes the same ids every time', async () => {
    const text = file('2025-01-01,"Dinner, with ""wine""",Dining out,30.00,EUR,20.00,-10.00,-10.00,0.00');
    const a = await readSplitwise(text, 'x.csv', 1_700_000_000_000);
    const b = await readSplitwise(text, 'x.csv', 1_800_000_000_000);
    expect(b.payload.events.map((e) => e.id)).toEqual(a.payload.events.map((e) => e.id));
    expect(b.payload.groupId).toBe(a.payload.groupId);
    expect(a.payload.events[4]).toMatchObject({ kind: 'expense', minor: 3000, description: 'Dinner, with "wine"', category: 'Dining out' });
  });

  it('reads currencies with no decimal places', async () => {
    const r = await readSplitwise(file('2025-01-01,Ramen,General,3000.00,JPY,2000,-1000,-1000,0'), 'x.csv');
    expect(netsByName(r, 'JPY')).toEqual({ Alice: 2000, Bob: -1000, Carol: -1000, Dave: 0 });
  });

  it('refuses a file it would have to guess at, naming the line', async () => {
    expect(await failure('name,amount\nx,1')).toEqual(['not-splitwise', undefined]);
    expect(await failure(file('2025-01-01,x,General,30.00,EUR,20.00,-10.00,-9.99,0'))).toEqual(['sum', 3]);
    expect(await failure(file('2025-01-01,x,General,30.00,EUR,20.005,-20.005,0,0'))).toEqual(['line', 3]);
    expect(await failure(file('2025-01-01,x,General,"30,00",EUR,20,-20,0,0'))).toEqual(['line', 3]);
    expect(await failure(file('2025-01-01,x,General,10.00,EUR,20,-20,0,0'))).toEqual(['line', 3]);
    expect(await failure(file('2025-01-01,x,General,30.00,EUR,20,-20,0,0', '2025-01-02,Total balance, , ,EUR,19,-19,0,0'))).toEqual(['totals', 4]);
  });

  it('keeps dates before 2020 through a share link', async () => {
    const r = await readSplitwise(file('2016-03-04,Old,General,30.00,GBP,20.00,-10.00,-10.00,0.00'), 'x.csv');
    expect(minimumVersion(r.payload.events)).toBe(4);
    const back = decodeLedger(encodeLedger(r.payload));
    expect(back.events.at(-1)).toMatchObject({ date: '2016-03-04', minor: 3000 });
  });

  it('parses quoted fields and names groups from the file', () => {
    expect(parseCsv('\uFEFFa,"b\nc",""\r\n1,2,3')).toEqual([['a', 'b\nc', ''], ['1', '2', '3']]);
    expect(groupNameFromFile('flat-12_2024-02-01_export (1).csv')).toBe('Flat 12');
  });
});

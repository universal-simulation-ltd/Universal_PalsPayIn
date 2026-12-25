import { describe, expect, it } from 'vitest';
import { allocate } from './allocate';
import { balances } from './balances';
import { effectiveLedger, type LedgerEvent, type SplitSpec } from './events';
import { parseAmount, parsePercent } from './money';
import { sharesFor } from './split';

describe('parseAmount', () => {
  it('reads a decimal comma as a decimal, never as a hundred times more', () => {
    expect(parseAmount('12,50', 'EUR')).toBe(1250);
    expect(parseAmount('12,5', 'EUR', true)).toBe(1250);
    expect(parseAmount('0,05', 'EUR')).toBe(5);
    expect(parseAmount('1.234,56', 'EUR')).toBe(123456);
    expect(parseAmount('1 234,56', 'EUR')).toBe(123456);
    expect(parseAmount('1.234.567', 'EUR')).toBe(123456700);
  });

  it('keeps reading English input', () => {
    expect(parseAmount('42.60', 'GBP')).toBe(4260);
    expect(parseAmount('1,234.56', 'GBP')).toBe(123456);
    expect(parseAmount('1,250', 'GBP')).toBe(125000);
    expect(parseAmount('1,250', 'JPY')).toBe(1250);
    expect(parseAmount('1,250', 'KWD')).toBe(1250);
    expect(parseAmount('.5', 'GBP')).toBe(50);
    expect(parseAmount('-3.10', 'GBP')).toBe(-310);
  });

  it('refuses what can be read two ways or not at all', () => {
    expect(parseAmount('1,250', 'EUR', true)).toBeNull();
    for (const bad of ['', '.', ',', '-', '1,2,3', '12.34,5,6', '1.234.56', 'abc', '1e3', '42.605', '1,23.4']) {
      expect(parseAmount(bad, 'GBP'), bad).toBeNull();
    }
  });

  it('reads percentages into basis points', () => {
    expect(parsePercent('33.33')).toBe(3333);
    expect(parsePercent('33,3')).toBe(3330);
    expect(parsePercent('100 %')).toBe(10000);
    expect(parsePercent('33.333')).toBeNull();
    expect(parsePercent('-5')).toBeNull();
  });
});

// Every way of splitting a bill has to add up to the bill, in every kind of
// currency: none, two or three decimal places are all just whole minor units.
describe('every split adds up exactly', () => {
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const ids = ['a', 'b', 'c', 'd', 'e'].map((c) => c.repeat(12));

  /** A random split of a random total, in one of the four modes. */
  const randomSplit = (who: string[]): { total: number; split: SplitSpec } => {
    const total = 1 + rnd(5_000_000);
    switch (rnd(4)) {
      case 0:
        return { total, split: { mode: 'even', participants: who } };
      case 1: {
        const amounts = allocate(total, who.map(() => 1 + rnd(20)), 'x').map((minor, i) => ({ member: who[i], minor }));
        return { total, split: { mode: 'exact', amounts } };
      }
      case 2:
        return { total, split: { mode: 'shares', shares: who.map((member) => ({ member, weight: 1 + rnd(10_000) })) } };
      default: {
        const items = Array.from({ length: 1 + rnd(4) }, (_, i) => ({
          label: `item ${i}`,
          minor: 1000 + rnd(100_000),
          assignees: who.slice(0, 1 + rnd(who.length)),
        }));
        const sum = items.reduce((a, i) => a + i.minor, 0);
        const allocs = ['prorata', 'even', { member: items[0].assignees[0] }] as const;
        const adjustments = [
          { kind: 'service' as const, minor: rnd(sum), alloc: allocs[rnd(3)] },
          { kind: 'discount' as const, minor: -rnd(500), alloc: allocs[rnd(2)] },
        ].slice(0, rnd(3));
        return { total: sum + adjustments.reduce((a, j) => a + j.minor, 0), split: { mode: 'itemised', items, adjustments } };
      }
    }
  };

  it('shares are whole numbers that sum to the total', () => {
    for (let n = 0; n < 4000; n++) {
      const { total, split } = randomSplit(ids.slice(0, 2 + rnd(4)));
      const shares = [...sharesFor(split, total, `seed${n}`).values()];
      expect(shares.every(Number.isSafeInteger)).toBe(true);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it('balances sum to zero in every currency', () => {
    for (let n = 0; n < 200; n++) {
      const events: LedgerEvent[] = ids.map((id, i) => ({ kind: 'member', id, author: 't', at: i, name: id[0], colour: '#000' }));
      for (let e = 0; e < 12; e++) {
        const who = ids.slice(0, 2 + rnd(4));
        const { total, split } = randomSplit(who);
        events.push({
          kind: 'expense', id: `${n}-${e}`, author: 't', at: 100 + e, payer: ids[rnd(5)], minor: total,
          currency: ['GBP', 'JPY', 'KWD'][rnd(3)], date: '2026-01-01', description: 'x', split,
        });
      }
      const bal = balances(effectiveLedger(events));
      expect(bal.corruptCurrencies).toEqual([]);
      for (const nets of bal.nets.values()) expect([...nets.values()].reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});

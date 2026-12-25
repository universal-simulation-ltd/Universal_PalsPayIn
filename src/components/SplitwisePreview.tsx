import { useState } from 'react';
import { useRevealOnOpen } from '@unisim/sdk';
import { balances } from '../lib/balances';
import { effectiveLedger } from '../lib/events';
import { formatAmount } from '../lib/money';
import { MAX_IMPORT_PEOPLE, SplitwiseError, type SplitwiseImport } from '../lib/splitwise';
import { useGroupStore } from '../stores/groupStore';
import { btnPrimary, btnQuiet, CheckIcon, inputCls, Key, label, MemberDot } from './ui';

export function splitwiseProblem(e: unknown): string {
  if (!(e instanceof SplitwiseError)) return 'Could not read that file.';
  switch (e.code) {
    case 'not-splitwise':
      return 'That is not a Splitwise spreadsheet export.';
    case 'people':
      return `A group here holds up to ${MAX_IMPORT_PEOPLE} named people.`;
    case 'sum':
      return `Line ${e.line} does not add up to zero, so nothing was brought in.`;
    case 'totals':
      return 'The balances do not match the totals in the file, so nothing was brought in.';
    case 'empty':
      return 'There is nothing to bring in from that file.';
    default:
      return `Line ${e.line} could not be read, so nothing was brought in.`;
  }
}

/** What the file holds, shown before a group is made from it. */
export default function SplitwisePreview({ result, onClose }: { result: SplitwiseImport; onClose: () => void }) {
  const revealRef = useRevealOnOpen();
  const importPayload = useGroupStore((s) => s.importPayload);
  const [name, setName] = useState(result.payload.name);
  const ledger = effectiveLedger(result.payload.events);
  const { nets } = balances(ledger);

  const create = async () => {
    await importPayload({ ...result.payload, name: name.trim() || result.payload.name });
    onClose();
  };

  return (
    <div ref={revealRef} className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <div>
        <label className={label} htmlFor="splitwise-name">Group name</label>
        <input id="splitwise-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <p className="text-sm text-slate-700 dark:text-slate-300">
        Expenses: {result.expenses} · Payments: {result.payments}
      </p>
      <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
        {ledger.members.map((m) => {
          const owed = [...nets].flatMap(([currency, by]) => (by.get(m.id) ? [formatAmount(by.get(m.id)!, currency, { sign: true })] : []));
          return (
            <li key={m.id} className="flex flex-wrap justify-between gap-2">
              <MemberDot colour={m.colour} name={m.name} />
              <span className="tabular">{owed.length ? owed.join(' · ') : 'All square'}</span>
            </li>
          );
        })}
      </ul>
      {result.severalPayers > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Entries with several payers: {result.severalPayers}. The file doesn't say who paid what, so only the amounts owed are
          brought in. Balances match, total spent reads lower.
        </p>
      )}
      {result.leftOut > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">Left out because they change nobody's balance: {result.leftOut}.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} onClick={() => void create()}>
          <Key>
            <CheckIcon />
          </Key>
          Create group
        </button>
        <button type="button" className={btnQuiet} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

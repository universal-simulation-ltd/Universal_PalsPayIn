import { useState } from 'react';
import { useRevealOnOpen } from '@unisim/sdk';
import { balances } from '../lib/balances';
import { effectiveLedger } from '../lib/events';
import { formatAmount } from '../lib/money';
import { MAX_IMPORT_PEOPLE, SplitwiseError, type SplitwiseImport } from '../lib/splitwise';
import { useGroupStore } from '../stores/groupStore';
import { btnPrimary, btnQuiet, CheckIcon, inputCls, Key, label, MemberDot } from './ui';
import { useT } from '../i18n';
import { getT } from '../i18n/runtime';

export function splitwiseProblem(e: unknown): string {
  const t = getT();
  if (!(e instanceof SplitwiseError)) return t('list.unreadable');
  switch (e.code) {
    case 'not-splitwise':
      return t('splitwise.not_splitwise');
    case 'people':
      return t('splitwise.too_many', { count: MAX_IMPORT_PEOPLE });
    case 'sum':
      return t('splitwise.bad_sum', { line: e.line ?? 0 });
    case 'totals':
      return t('splitwise.bad_totals');
    case 'empty':
      return t('splitwise.empty');
    default:
      return t('splitwise.bad_line', { line: e.line ?? 0 });
  }
}

/** What the file holds, shown before a group is made from it. */
export default function SplitwisePreview({ result, onClose }: { result: SplitwiseImport; onClose: () => void }) {
  const t = useT();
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
        <label className={label} htmlFor="splitwise-name">{t('list.group_name')}</label>
        <input id="splitwise-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <p className="text-sm text-slate-700 dark:text-slate-300">
        {t('splitwise.counts', { expenses: result.expenses, payments: result.payments })}
      </p>
      <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
        {ledger.members.map((m) => {
          const owed = [...nets].flatMap(([currency, by]) => (by.get(m.id) ? [formatAmount(by.get(m.id)!, currency, { sign: true })] : []));
          return (
            <li key={m.id} className="flex flex-wrap justify-between gap-2">
              <MemberDot colour={m.colour} name={m.name} />
              <span className="tabular">{owed.length ? owed.join(' · ') : t('common.all_square')}</span>
            </li>
          );
        })}
      </ul>
      {result.severalPayers > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {t('splitwise.several', { count: result.severalPayers })}
        </p>
      )}
      {result.leftOut > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('splitwise.left_out', { count: result.leftOut })}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} onClick={() => void create()}>
          <Key>
            <CheckIcon />
          </Key>
          {t('list.create')}
        </button>
        <button type="button" className={btnQuiet} onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}

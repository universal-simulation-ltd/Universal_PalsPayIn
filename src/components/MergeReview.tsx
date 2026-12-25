import { useState } from 'react';
import type { EventId } from '../lib/events';
import { formatAmount } from '../lib/money';
import { useGroupStore, type PendingSuspicions } from '../stores/groupStore';
import { btnGhost, btnPrimary, card } from './ui';
import { useT } from '../i18n';

/**
 * "Did you get the taxi? I got the taxi." Two same-looking expenses arrived
 * in a merge. They might be one bill entered twice — or two genuine identical
 * bills — and NO merge rule can tell those apart, so the app asks and never
 * decides on its own.
 */
export default function MergeReview({ pending }: { pending: PendingSuspicions }) {
  const t = useT();
  const resolveSuspicions = useGroupStore((s) => s.resolveSuspicions);
  // For each suspicious pair: keep both (default) or void one.
  const [choices, setChoices] = useState<(EventId | null)[]>(pending.suspicions.map(() => null));

  const apply = () => {
    void resolveSuspicions(choices.filter((c): c is EventId => c !== null));
  };

  return (
    <section className={`${card} no-print mb-4 border-amber-300 dark:border-amber-800`}>
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        {t.plural('merge.title', pending.suspicions.length)}
      </h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {t('merge.body')}
      </p>
      <ul className="mt-3 space-y-3">
        {pending.suspicions.map((s, i) => (
          <li key={`${s.a.id}-${s.b.id}`} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <p className="text-slate-700 dark:text-slate-300">
              {t('merge.pair', { a: s.a.description, dateA: s.a.date, b: s.b.description, dateB: s.b.date, amount: formatAmount(s.a.minor, s.a.currency) })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {([
                [null, t('merge.keep_both')],
                [s.b.id, t('merge.remove_incoming', { name: s.b.description, date: s.b.date })],
                [s.a.id, t('merge.remove_existing', { name: s.a.description, date: s.a.date })],
              ] as const).map(([value, text]) => (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() => setChoices((c) => c.map((x, j) => (j === i ? value : x)))}
                  className={`rounded-full border px-3 py-1 font-medium ${
                    choices[i] === value
                      ? 'border-orange-400 bg-orange-50 text-orange-900 dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-200'
                      : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <button type="button" className={btnPrimary} onClick={apply}>
          {t('common.apply')}
        </button>
        <button type="button" className={btnGhost} onClick={() => void resolveSuspicions([])}>
          {t('merge.keep_all')}
        </button>
      </div>
    </section>
  );
}

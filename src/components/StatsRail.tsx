// The summary rail — the narrow right-hand column beside the group list and
// beside an open group.
//
// It is a READ of the ledger and nothing else: no control here changes money,
// and the only button jumps to a tab. The wording follows the same rule as the
// rest of the app — it says what is owed BETWEEN people, never what is held,
// because nothing is ever held.

import type { ReactNode } from 'react';
import { formatAmount } from '../lib/money';
import type { CurrencyTotal, GroupStats, PortfolioStats } from '../lib/stats';
import { emptyFrame, keyCard } from './ui';
import { useT } from '../i18n';
import { getT } from '../i18n/runtime';

/** yyyy-mm-dd → "1 Aug 2026", parsed as calendar parts so a timezone west of
 *  UTC cannot roll the date back a day. */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(getT().locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * A summary: figures read from the ledger, so the suite's Key box
 * (BRANDING.md → Boxes, C), its tab naming the figures. The tab stays
 * neutral; "still owed" and "all square" keep their colours in the figures.
 */
function RailCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={keyCard}>
      <h2 className="u-box__key">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ label, value, tone = 'text-slate-900 dark:text-slate-100' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      {/* tabular-nums so a column of figures lines up on the decimal point. */}
      <dd className={`truncate text-lg font-bold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

const OWED_TONE = 'text-orange-700 dark:text-orange-400';
const SQUARE_TONE = 'text-emerald-700 dark:text-emerald-400';

/**
 * One currency's block. Currencies are never netted together — a group that
 * spent £400 and €90 has two blocks, because asserting one number would mean
 * asserting an exchange rate nobody gave us.
 */
function CurrencyBlock({ total, perPerson }: { total: CurrencyTotal; perPerson?: number }) {
  const t = useT();
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-2 gap-3">
        <Figure label={t('rail.total')} value={formatAmount(total.spent, total.currency)} />
        <Figure
          label={t(total.owed === 0 ? 'rail.outstanding' : 'rail.still_owed')}
          value={total.owed === 0 ? t('common.all_square') : formatAmount(total.owed, total.currency)}
          tone={total.owed === 0 ? SQUARE_TONE : OWED_TONE}
        />
      </dl>
      {perPerson !== undefined && perPerson > 0 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {t('rail.each', { amount: formatAmount(perPerson, total.currency) })}
        </p>
      )}
    </div>
  );
}

function CurrencySections({ totals, members }: { totals: CurrencyTotal[]; members?: number }) {
  return (
    <div className="space-y-4">
      {totals.map((t, i) => (
        <div key={t.currency} className={i > 0 ? 'border-t border-slate-200 pt-4 dark:border-slate-800' : ''}>
          {totals.length > 1 && (
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{t.currency}</p>
          )}
          <CurrencyBlock total={t} perPerson={members && members > 0 ? Math.round(t.spent / members) : undefined} />
        </div>
      ))}
    </div>
  );
}

/** The standing disclaimer, in the one place a column of money figures could
 *  be misread as a balance somebody is holding. */
function NeverHolds() {
  const t = useT();
  return (
    <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
      {t('rail.between')}
    </p>
  );
}

function FoldedNote() {
  const t = useT();
  return (
    <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
      {t('rail.folded')}
    </p>
  );
}

// ---------------------------------------------------------------- group list

/**
 * The rail before there is anything to summarise.
 *
 * It holds the column open rather than letting the page reflow from one wide
 * column to two the moment a first group exists — and it shows the actual
 * headings with their values dashed out, so what arrives later is recognisably
 * the thing that was promised. Dashed border: the same "this is a placeholder,
 * not your data" signal the example-group banner uses.
 */
export function EmptyRail() {
  const t = useT();
  // Nothing to add up yet: the Viewfinder with nothing in frame (BRANDING.md
  // → Boxes, D · empty), all four corners muted, in place of the dashed border.
  return (
    <section className={`${emptyFrame} text-left`}>
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('rail.across')}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3 opacity-45">
        <Figure label={t('rail.groups')} value="-" />
        <Figure label={t('rail.to_settle')} value="-" />
        <Figure label={t('rail.total')} value="-" />
        <Figure label={t('rail.still_owed')} value="-" />
      </dl>
      <p className="mt-4 text-xs leading-snug text-slate-500 dark:text-slate-400">
        {t('rail.empty')}
      </p>
    </section>
  );
}

export function PortfolioRail({ stats }: { stats: PortfolioStats }) {
  const t = useT();
  return (
    <>
      <RailCard title={t('rail.across')}>
        <dl className="grid grid-cols-2 gap-3">
          <Figure label={t('rail.groups')} value={String(stats.groups)} />
          <Figure
            label={t('rail.to_settle')}
            value={stats.open === 0 ? t('rail.none') : t('rail.of', { open: stats.open, all: stats.groups })}
            tone={stats.open === 0 ? SQUARE_TONE : OWED_TONE}
          />
          <Figure label={t('rail.expenses')} value={String(stats.expenses)} />
          <Figure label={t('rail.payments')} value={String(stats.payments)} />
        </dl>
      </RailCard>

      {stats.totals.length > 0 && (
        <RailCard title={t('rail.money')}>
          <CurrencySections totals={stats.totals} />
          <div className="mt-4 space-y-1.5">
            <NeverHolds />
            {stats.folded && <FoldedNote />}
          </div>
        </RailCard>
      )}
    </>
  );
}

// --------------------------------------------------------------- one group

export function GroupRail({
  stats,
  transfers,
  onSettle,
}: {
  stats: GroupStats;
  /** Transfers in the settle-up plan currently on offer, across all currencies. */
  transfers: number;
  onSettle: () => void;
}) {
  const t = useT();
  const entries = stats.expenses + stats.payments;
  return (
    <>
      <RailCard title={t('rail.glance')}>
        {/* Expenses and payments, not a combined "entries" — the total is the
            sum of the two figures next to it, and a rail should not spend a
            slot on arithmetic the reader can do. */}
        <dl className="grid grid-cols-2 gap-3">
          <Figure label={t('rail.people')} value={String(stats.members)} />
          <Figure label={t('rail.expenses')} value={String(stats.expenses)} />
          <Figure label={t('rail.payments')} value={String(stats.payments)} />
        </dl>
        {stats.first && stats.last && (
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            {stats.first === stats.last ? shortDate(stats.first) : `${shortDate(stats.first)} → ${shortDate(stats.last)}`}
          </p>
        )}
      </RailCard>

      {stats.totals.length > 0 ? (
        <RailCard title={t('rail.money')}>
          <CurrencySections totals={stats.totals} members={stats.members} />
          <div className="mt-4 space-y-1.5">
            <NeverHolds />
            {stats.folded && <FoldedNote />}
          </div>
        </RailCard>
      ) : (
        // No money yet: an empty Viewfinder (Boxes, D · empty), as EmptyRail.
        <section className={`${emptyFrame} text-left`}>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('rail.money')}</h2>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            {t('rail.no_money')}
          </p>
        </section>
      )}

      {entries > 0 && (
        <RailCard title={t('group.tab_settle')}>
          {transfers === 0 ? (
            <p className={`text-lg font-bold ${SQUARE_TONE}`}>{t('common.all_square')}</p>
          ) : (
            <>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                <strong className="font-semibold">{t.plural('rail.clears', transfers)}</strong>
              </p>
              <button
                type="button"
                onClick={onSettle}
                className="no-print mt-2 text-sm font-semibold text-orange-700 underline-offset-2 hover:underline dark:text-orange-400"
              >
                {t('rail.see')}
              </button>
            </>
          )}
        </RailCard>
      )}
    </>
  );
}

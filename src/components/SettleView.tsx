import { useId, useMemo, useState } from 'react';
import type { BalancesResult } from '../lib/balances';
import type { EffectiveLedger, EventId } from '../lib/events';
import { PAY_METHODS, offersMethod } from '../lib/events';
import { formatAmount } from '../lib/money';
import { payOptions } from '../lib/paylinks';
import type { SettleChoice, Transfer } from '../lib/settle';
import { settlementMessage } from '../lib/summary';
import PaymentForm from './PaymentForm';
import { btnGhost, btnSoft, card, checkboxCls, CopyButton, keyCard, MemberDot, ScrollFade } from './ui';
import { useT } from '../i18n';

export default function SettleView({
  ledger,
  bal,
  choice,
  groupName,
}: {
  ledger: EffectiveLedger;
  bal: BalancesResult;
  /** Computed by the parent — the summary rail shows the transfer count on
   *  every tab, and the exact search is too expensive to run twice. */
  choice: SettleChoice;
  groupName: string;
}) {
  const t = useT();
  const [recording, setRecording] = useState<{ from: EventId; to: EventId; minor: number; currency: string } | null>(null);
  const [showUnconstrained, setShowUnconstrained] = useState(false);

  const nameOf = (id: EventId) => ledger.members.find((m) => m.id === id)?.name ?? t('common.someone');
  const colourOf = (id: EventId) => ledger.members.find((m) => m.id === id)?.colour ?? '#999';

  if (choice.plan.length === 0) {
    return (
      <div className="space-y-4">
        <section className={keyCard}>
          <h2 className="u-box__key">{t('group.tab_settle')}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('settle.square')}</p>
        </section>
        {/* Worth sending too: "we're square" is the message that ends the thread. */}
        <ShareSummary groupName={groupName} ledger={ledger} bal={bal} plan={[]} />
      </div>
    );
  }

  const plan = showUnconstrained ? choice.unconstrainedPlan : choice.plan;
  const n = plan.length;

  // Honest labels, three cases: never "fewest" when it wasn't proved.
  const headline = t.plural(
    !showUnconstrained && choice.usedConstrained && choice.plan.length > choice.unconstrainedCount
      ? 'settle.extra'
      : choice.exact || (showUnconstrained && !choice.usedConstrained)
        ? 'settle.fewest'
        : 'settle.close',
    n,
  );

  return (
    <div className="space-y-4">
      {/* The plan: a result computed from the balances, so the suite's Key box
          (BRANDING.md → Boxes, C), its tab naming it. */}
      <section className={keyCard}>
        <h2 className="u-box__key">{t('group.tab_settle')}</h2>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{headline}</h3>
          {choice.usedConstrained && choice.plan.length > choice.unconstrainedCount && (
            <button
              type="button"
              className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline dark:text-slate-400"
              onClick={() => setShowUnconstrained((v) => !v)}
            >
              {showUnconstrained
                ? t('settle.back')
                : t.plural('settle.shorter', choice.unconstrainedCount)}
            </button>
          )}
        </div>
        <ul className="space-y-1.5 text-sm">
          {plan.map((t, i) => (
            <TransferRow
              key={i}
              transfer={t}
              ledger={ledger}
              nameOf={nameOf}
              colourOf={colourOf}
              onRecord={() => setRecording({ from: t.from, to: t.to, minor: t.minor, currency: t.currency })}
            />
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {t('settle.note')}
        </p>
      </section>

      <ShareSummary groupName={groupName} ledger={ledger} bal={bal} plan={plan} />

      {recording && (
        <PaymentForm
          members={ledger.members}
          prefill={recording}
          onClose={() => setRecording(null)}
        />
      )}
    </div>
  );
}

/**
 * The message you paste into the group chat. Built from the same balances and
 * the same plan that are on screen above it, so there is no second source of
 * truth to drift — and shown in full before it is copied, because a button
 * that puts text you have not read onto your clipboard and then into a group
 * chat is a button nobody should trust.
 */
function ShareSummary({
  groupName,
  ledger,
  bal,
  plan,
}: {
  groupName: string;
  ledger: EffectiveLedger;
  bal: BalancesResult;
  plan: Transfer[];
}) {
  const t = useT();
  const [includePayDetails, setIncludePayDetails] = useState(true);

  const payeesWithDetails = useMemo(() => {
    const payees = new Set(plan.map((t) => t.to));
    return ledger.members.filter((m) => payees.has(m.id) && PAY_METHODS.some((k) => offersMethod(m.handles, k)));
  }, [plan, ledger.members]);

  const message = useMemo(
    () => settlementMessage({ groupName, ledger, bal, plan, includePayDetails: includePayDetails && payeesWithDetails.length > 0 }),
    // The message is written in the reader's language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupName, ledger, bal, plan, includePayDetails, payeesWithDetails.length, t.lang],
  );

  return (
    <section className={`${card} no-print`}>
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('settle.send_title')}</h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {t('settle.send_note')}
      </p>

      {payeesWithDetails.length > 0 ? (
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" className={checkboxCls} checked={includePayDetails} onChange={(e) => setIncludePayDetails(e.target.checked)} />
          {t('settle.include', { names: new Intl.ListFormat(t.locale).format(payeesWithDetails.map((m) => m.name)) })}
        </label>
      ) : (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          {t('settle.no_details')}
        </p>
      )}

      <ScrollFade axis="y" className="mt-3 max-h-72 rounded-lg bg-slate-50 dark:bg-slate-800/60">
        <pre className="p-3 font-sans text-xs whitespace-pre-wrap text-slate-700 dark:text-slate-200">{message}</pre>
      </ScrollFade>

      <div className="mt-3 flex flex-wrap gap-2">
        {typeof navigator !== 'undefined' && 'share' in navigator && (
          // The device's own share sheet: you pick who gets it and press send.
          <button type="button" className={btnGhost} onClick={() => void navigator.share({ text: message }).catch(() => {})}>
            {t('settle.share')}
          </button>
        )}
        <CopyButton text={message} label={t('settle.copy_message')} />
      </div>
    </section>
  );
}

/**
 * One transfer row: the amount, the "pay them" deep links the payee chose to
 * share (§18.4 shapes only — the user authorises inside their own app and we
 * never learn the outcome), and the record-a-claim button. After a pay
 * option fires, the row asks "did that go through?" — recording the answer
 * as an assertion, never a verification.
 */
function TransferRow({
  transfer,
  ledger,
  nameOf,
  colourOf,
  onRecord,
}: {
  transfer: Transfer;
  ledger: EffectiveLedger;
  nameOf: (id: EventId) => string;
  colourOf: (id: EventId) => string;
  onRecord: () => void;
}) {
  const tr = useT();
  const [showPay, setShowPay] = useState(false);
  const payId = useId();
  const [fired, setFired] = useState(false);
  const payee = ledger.members.find((m) => m.id === transfer.to);
  const options = payOptions(payee?.handles, transfer.minor, transfer.currency);

  return (
    <li className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-700 dark:text-slate-300">
          <MemberDot colour={colourOf(transfer.from)} name={nameOf(transfer.from)} /> <span className="text-slate-400">{tr('settle.pays')}</span>{' '}
          <MemberDot colour={colourOf(transfer.to)} name={nameOf(transfer.to)} />
        </span>
        <span className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="tabular font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">{formatAmount(transfer.minor, transfer.currency)}</span>
          {options.length > 0 && (
            <button
              type="button"
              className={`${btnSoft} u-btn--sm no-print`}
              onClick={() => setShowPay((v) => !v)}
              aria-expanded={showPay}
              aria-controls={payId}
            >
              {tr('settle.pay_name', { name: nameOf(transfer.to) })} {showPay ? '▴' : '▾'}
            </button>
          )}
          <button
            type="button"
            className={`${btnGhost} u-btn--sm no-print`}
            onClick={onRecord}
          >
            {tr('settle.sent')}
          </button>
        </span>
      </div>
      {showPay && (
        <div id={payId} className="no-print mt-2 space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-700">
          {options.map((o) => (
            <div key={o.kind} className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={`${btnGhost} u-btn--sm`}
                onClick={() => {
                  if (o.copyText) void navigator.clipboard.writeText(o.copyText);
                  if (o.url) window.open(o.url, '_blank', 'noopener');
                  setFired(true);
                }}
              >
                {o.label}
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{o.note}</span>
            </div>
          ))}
          {fired && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {tr('settle.did_it')}{' '}
              <button type="button" className="font-semibold text-orange-700 underline underline-offset-2 dark:text-orange-400" onClick={onRecord}>
                {tr('settle.record_sent')}
              </button>
            </p>
          )}
        </div>
      )}
    </li>
  );
}

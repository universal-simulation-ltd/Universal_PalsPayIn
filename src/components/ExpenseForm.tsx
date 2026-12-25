import { useId, useMemo, useState } from 'react';
import { useRevealOnOpen } from '@unisim/sdk';
import type { EventId, ExpenseEvent, MemberEvent, SplitSpec } from '../lib/events';
import { COMMON_CURRENCIES, currencyExponent, formatAmount, parseAmount, parsePercent, localToday } from '../lib/money';
import { usesDecimalComma } from '../i18n/runtime';
import { splitProblem } from '../lib/split';
import { useGroupStore, type ExpenseFields } from '../stores/groupStore';
import { btnPrimary, btnQuiet, card, CheckIcon, Key, inputCls, label, selectCls, MemberDot, usePrimaryClaim } from './ui';
import { useT } from '../i18n';

type Mode = 'even' | 'exact' | 'shares' | 'percent' | 'itemised';

interface ItemDraft {
  label: string;
  amount: string;
  assignees: EventId[];
}
interface AdjDraft {
  kind: 'tax' | 'tip' | 'service' | 'discount';
  amount: string;
  alloc: 'prorata' | 'even' | EventId; // member id = assigned to one person
}

const today = () => localToday();

export default function ExpenseForm({
  members,
  editing,
  onClose,
}: {
  members: MemberEvent[];
  /** When set, saving writes an amend of this expense instead of a new one. */
  editing?: ExpenseEvent;
  onClose: () => void;
}) {
  const t = useT();
  // Opened by Add expense or Fine-tune: scroll the whole form on screen.
  const revealRef = useRevealOnOpen<HTMLElement>();
  const chargedId = useId();
  // Its submit is the view's one primary while it is open.
  usePrimaryClaim();
  const addExpense = useGroupStore((s) => s.addExpense);
  const amendExpense = useGroupStore((s) => s.amendExpense);
  const addRecurring = useGroupStore((s) => s.addRecurring);

  const [payer, setPayer] = useState<EventId>(editing?.payer ?? members[0]?.id ?? '');
  const [amount, setAmount] = useState(editing ? minorToText(editing.minor, editing.currency) : '');
  const [currency, setCurrency] = useState(editing?.currency ?? 'GBP');
  const [date, setDate] = useState(editing?.date ?? today());
  const [description, setDescription] = useState(editing?.description ?? '');
  const [category, setCategory] = useState(editing?.category ?? '');
  const [mode, setMode] = useState<Mode>(initialMode(editing?.split));
  const [participants, setParticipants] = useState<EventId[]>(
    editing?.split.mode === 'even' ? editing.split.participants : members.map((m) => m.id),
  );
  const [exactAmounts, setExactAmounts] = useState<Record<EventId, string>>(() => initialExact(editing));
  const [weights, setWeights] = useState<Record<EventId, string>>(() => initialWeights(editing, members));
  const [percents, setPercents] = useState<Record<EventId, string>>(() => initialPercents(editing));
  const [items, setItems] = useState<ItemDraft[]>(() => initialItems(editing));
  const [adjustments, setAdjustments] = useState<AdjDraft[]>(() => initialAdjs(editing));
  const [repeatMonthly, setRepeatMonthly] = useState(false);
  const [showCharged, setShowCharged] = useState(Boolean(editing?.charged));
  const [chargedCurrency, setChargedCurrency] = useState(editing?.charged?.currency ?? 'GBP');
  const [chargedAmount, setChargedAmount] = useState(editing?.charged ? minorToText(editing.charged.minor, editing.charged.currency) : '');

  const minor = parseAmount(amount, currency);

  const split: SplitSpec | null = useMemo(() => {
    try {
      if (mode === 'even') return { mode: 'even', participants };
      if (mode === 'exact') {
        return {
          mode: 'exact',
          amounts: members
            .filter((m) => (exactAmounts[m.id] ?? '').trim() !== '')
            .map((m) => ({ member: m.id, minor: parseAmount(exactAmounts[m.id], currency) ?? NaN })),
        };
      }
      if (mode === 'shares') {
        return {
          mode: 'shares',
          shares: members
            .filter((m) => (weights[m.id] ?? '').trim() !== '' && Number(weights[m.id]) > 0)
            .map((m) => ({ member: m.id, weight: Math.floor(Number(weights[m.id])) })),
        };
      }
      if (mode === 'percent') {
        return {
          mode: 'shares',
          shares: members
            .filter((m) => (percents[m.id] ?? '').trim() !== '')
            .map((m) => ({ member: m.id, weight: parsePercent(percents[m.id]) ?? NaN })), // basis points
        };
      }
      return {
        mode: 'itemised',
        items: items.map((i) => ({ label: i.label.trim() || t('form.item_default'), minor: parseAmount(i.amount, currency) ?? NaN, assignees: i.assignees })),
        adjustments: adjustments.map((a) => ({
          kind: a.kind,
          minor: applySign(a.kind, parseAmount(a.amount, currency) ?? NaN),
          alloc: a.alloc === 'prorata' || a.alloc === 'even' ? a.alloc : { member: a.alloc },
        })),
      };
    } catch {
      return null;
    }
  }, [mode, participants, exactAmounts, weights, percents, items, adjustments, members, currency, t]);

  // Summed in basis points, as whole numbers: the split must reach exactly 10,000.
  const percentSum = mode === 'percent' ? members.reduce((a, m) => a + (parsePercent(percents[m.id] ?? '') ?? 0), 0) : 10_000;
  // The running total for the uneven split. Blank and unparseable boxes count
  // as nothing rather than freezing the tally — you are meant to watch this
  // while you type, and it is the save button's job to refuse a bad split.
  const exactSum =
    mode === 'exact'
      ? members.reduce((a, m) => a + (parseAmount(exactAmounts[m.id] ?? '', currency) ?? 0), 0)
      : 0;
  const hasNaN =
    split !== null &&
    ((split.mode === 'exact' && split.amounts.some((a) => Number.isNaN(a.minor))) ||
      (split.mode === 'shares' && split.shares.some((a) => Number.isNaN(a.weight))) ||
      (split.mode === 'itemised' &&
        (split.items.some((i) => Number.isNaN(i.minor)) || split.adjustments.some((a) => Number.isNaN(a.minor)))));

  const problem =
    minor === null || minor <= 0
      ? amount.trim() === ''
        ? t('form.enter_amount')
        : t('form.bad_amount', { currency })
      : description.trim() === ''
        ? t('form.need_description')
        : mode === 'percent' && percentSum !== 10_000
          ? t('form.percent_off', { percent: t.num(percentSum / 100) })
          : split === null || hasNaN
            ? t('form.fill_all')
            : split.mode === 'exact' && exactSum !== minor
              ? t('form.exact_off', { sum: formatAmount(exactSum, currency), total: formatAmount(minor, currency) })
              : splitProblem(split, minor);

  const chargedMinor = showCharged ? parseAmount(chargedAmount, chargedCurrency) : null;
  const chargedProblem = showCharged && (chargedMinor === null || chargedMinor <= 0 || chargedCurrency === currency);

  const canSave = !problem && !chargedProblem && payer !== '';

  const onSave = async () => {
    if (!canSave || !split || minor === null) return;
    const fields: ExpenseFields = {
      payer,
      minor,
      currency,
      date,
      description: description.trim(),
      split,
      ...(category.trim() ? { category: category.trim() } : {}),
      ...(showCharged && chargedMinor ? { charged: { currency: chargedCurrency, minor: chargedMinor } } : {}),
    };
    if (editing) await amendExpense(editing.id, fields);
    else await addExpense(fields);
    if (!editing && repeatMonthly) {
      await addRecurring({
        description: fields.description,
        minor: fields.minor,
        currency: fields.currency,
        payer: fields.payer,
        split: fields.split,
        dayOfMonth: Math.min(28, Number(date.slice(8, 10)) || 1),
      });
    }
    onClose();
  };

  const modeButtons: { id: Mode; title: string }[] = [
    { id: 'even', title: t('form.mode_even') },
    { id: 'exact', title: t('form.mode_exact') },
    { id: 'shares', title: t('form.mode_shares') },
    { id: 'percent', title: t('form.mode_percent') },
    { id: 'itemised', title: t('form.mode_itemised') },
  ];

  return (
    <section ref={revealRef} className={`${card} no-print space-y-4`}>
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t(editing ? 'form.edit_title' : 'form.add_title')}</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label className={label}>{t('form.description')}</label>
          <input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('form.description_placeholder')} autoFocus />
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div className="min-w-0">
            <label className={label}>{t('form.amount')}</label>
            <input className={`${inputCls} tabular`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={usesDecimalComma() ? '42,60' : '42.60'} />
          </div>
          <div className="min-w-0">
            <label className={label}>{t('form.currency')}</label>
            <CurrencySelect value={currency} onChange={setCurrency} />
          </div>
        </div>
        <div className="min-w-0">
          <label className={label}>{t('form.paid_by')}</label>
          <select className={`${selectCls} w-full`} value={payer} onChange={(e) => setPayer(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        {/* Stacked on a phone: a date field cannot shrink past the date it
            shows, so half a narrow row is not enough for it. */}
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="min-w-0">
            <label className={label}>{t('form.date')}</label>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="min-w-0">
            <label className={label}>{t('form.category')}</label>
            <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} placeholder={t('form.category_placeholder')} />
          </div>
        </div>
      </div>

      <div>
        <label className={label}>{t('form.split')}</label>
        <div className="u-tabs">
          {modeButtons.map((m) => (
            <button key={m.id} type="button" onClick={() => setMode(m.id)} aria-pressed={mode === m.id} className="u-tab">
              {m.title}
            </button>
          ))}
        </div>
      </div>

      {mode === 'even' && (
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = participants.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setParticipants((p) => (on ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                className={`rounded-full border px-3 py-1.5 text-sm ${
                  on
                    ? 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200'
                    : 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                }`}
              >
                <MemberDot colour={m.colour} name={m.name} />
              </button>
            );
          })}
        </div>
      )}

      {(mode === 'exact' || mode === 'shares' || mode === 'percent') && (
        <div className="grid gap-2 sm:grid-cols-2">
          {mode === 'exact' && (
            <p className="text-xs text-slate-500 sm:col-span-2 dark:text-slate-400">
              {t('form.exact_hint')}
            </p>
          )}
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-2">
              <span className="w-24 shrink-0 truncate text-sm text-slate-700 sm:w-32 dark:text-slate-300">
                <MemberDot colour={m.colour} name={m.name} />
              </span>
              <input
                className={`${inputCls} tabular`}
                inputMode="decimal"
                placeholder={mode === 'exact' ? (usesDecimalComma() ? '0,00' : '0.00') : mode === 'percent' ? '%' : t('form.shares_placeholder')}
                value={(mode === 'exact' ? exactAmounts : mode === 'shares' ? weights : percents)[m.id] ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (mode === 'exact') setExactAmounts((s) => ({ ...s, [m.id]: v }));
                  else if (mode === 'shares') setWeights((s) => ({ ...s, [m.id]: v }));
                  else setPercents((s) => ({ ...s, [m.id]: v }));
                }}
              />
            </div>
          ))}
          {mode === 'percent' && (
            <p className={`text-xs ${percentSum !== 10_000 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>
              {t('form.total_percent', { percent: t.num(percentSum / 100) })}
            </p>
          )}
          {mode === 'exact' && (
            <div className="sm:col-span-2">
              <AllocationMeter allocated={exactSum} total={minor} currency={currency} />
            </div>
          )}
        </div>
      )}

      {mode === 'itemised' && (
        <ItemisedEditor
          members={members}
          currency={currency}
          totalMinor={minor}
          items={items}
          setItems={setItems}
          adjustments={adjustments}
          setAdjustments={setAdjustments}
        />
      )}

      <div>
        <button type="button" className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline dark:text-slate-400" onClick={() => setShowCharged((v) => !v)} aria-expanded={showCharged} aria-controls={chargedId}>
          {showCharged ? '▾' : '▸'} {t('form.card_toggle')}
        </button>
        {showCharged && (
          <div id={chargedId} className="mt-2 grid grid-cols-[1fr_auto] gap-2 sm:max-w-sm">
            <div className="min-w-0">
              <label className={label}>{t('form.card_charged')}</label>
              <input className={`${inputCls} tabular`} inputMode="decimal" value={chargedAmount} onChange={(e) => setChargedAmount(e.target.value)} placeholder={usesDecimalComma() ? '36,90' : '36.90'} />
            </div>
            <div className="min-w-0">
              <label className={label}>{t('form.card_in')}</label>
              <CurrencySelect value={chargedCurrency} onChange={setChargedCurrency} />
            </div>
            <p className="col-span-2 text-xs text-slate-500 dark:text-slate-400">
              {t('form.card_note', { currency })}
              {chargedMinor && minor ? ` ${t('form.card_pair', { charged: formatAmount(chargedMinor, chargedCurrency), bill: formatAmount(minor, currency) })}` : ''}
            </p>
          </div>
        )}
      </div>

      {!editing && (
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={repeatMonthly} onChange={(e) => setRepeatMonthly(e.target.checked)} className="accent-orange-600" />
          {t('form.repeat', { day: Math.min(28, Number(date.slice(8, 10)) || 1) })}
        </label>
      )}

      {problem && amount.trim() !== '' && description.trim() !== '' && (
        <p className="text-sm font-medium text-amber-700 dark:text-amber-400">{problem}</p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} disabled={!canSave} onClick={() => void onSave()}>
          <Key>
            <CheckIcon />
          </Key>
          {t(editing ? 'common.save_changes' : 'group.add_expense')}
        </button>
        <button type="button" className={btnQuiet} onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </section>
  );
}

/**
 * "£75 of £100 — £25 left to allocate." Splitting a bill unevenly is
 * arithmetic done in your head at a table, and the one thing you want to see
 * while doing it is how much is still unaccounted for.
 */
function AllocationMeter({ allocated, total, currency }: { allocated: number; total: number | null; currency: string }) {
  const t = useT();
  if (total === null || total <= 0) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t('form.allocated_open', { amount: formatAmount(allocated, currency) })}
      </p>
    );
  }
  const left = total - allocated;
  const pct = Math.max(0, Math.min(100, (allocated / total) * 100));
  const tone = left === 0 ? 'text-emerald-700 dark:text-emerald-400' : left < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400';
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div
          className={`h-full rounded-full transition-[width] ${left < 0 ? 'bg-amber-500' : left === 0 ? 'bg-emerald-500' : 'bg-orange-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className={`mt-1 text-xs ${tone}`}>
        <span className="tabular">{t('form.allocated', { amount: formatAmount(allocated, currency), total: formatAmount(total, currency) })}</span>
        {' · '}
        <span className="tabular font-semibold">
          {left > 0
            ? t('form.to_go', { amount: formatAmount(left, currency) })
            : left < 0
              ? t('form.over', { amount: formatAmount(-left, currency) })
              : t('form.all_of_it')}
        </span>
      </p>
    </div>
  );
}

function ItemisedEditor({
  members,
  currency,
  totalMinor,
  items,
  setItems,
  adjustments,
  setAdjustments,
}: {
  members: MemberEvent[];
  currency: string;
  totalMinor: number | null;
  items: ItemDraft[];
  setItems: (fn: (v: ItemDraft[]) => ItemDraft[]) => void;
  adjustments: AdjDraft[];
  setAdjustments: (fn: (v: AdjDraft[]) => AdjDraft[]) => void;
}) {
  const t = useT();
  const itemSum = items.reduce((a, i) => a + (parseAmount(i.amount, currency) ?? 0), 0);
  const adjSum = adjustments.reduce((a, j) => a + applySign(j.kind, parseAmount(j.amount, currency) ?? 0), 0);
  const diff = totalMinor !== null ? totalMinor - itemSum - adjSum : null;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      {items.map((item, idx) => (
        <div key={idx} className="space-y-1.5">
          <div className="flex gap-2">
            <input
              className={inputCls}
              placeholder={t('form.item_placeholder')}
              value={item.label}
              onChange={(e) => setItems((v) => v.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
            />
            <input
              className={`${inputCls} tabular shrink-0 grow-0 basis-24 sm:basis-28`}
              inputMode="decimal"
              placeholder={usesDecimalComma() ? '0,00' : '0.00'}
              value={item.amount}
              onChange={(e) => setItems((v) => v.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
            />
            <button
              type="button"
              className="shrink-0 text-slate-400 hover:text-red-600"
              aria-label={t('form.remove_item')}
              onClick={() => setItems((v) => v.filter((_, i) => i !== idx))}
            >
              ×
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => {
              const on = item.assignees.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    setItems((v) =>
                      v.map((x, i) =>
                        i === idx ? { ...x, assignees: on ? x.assignees.filter((a) => a !== m.id) : [...x.assignees, m.id] } : x,
                      ),
                    )
                  }
                  className={`rounded-full border px-2 py-0.5 text-xs ${
                    on
                      ? 'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-200'
                      : 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
            {item.assignees.length === 0 && (
              <span className="text-xs text-amber-700 dark:text-amber-400">{t('form.unassigned')}</span>
            )}
          </div>
        </div>
      ))}
      <button type="button" className="text-sm font-medium text-orange-700 hover:underline dark:text-orange-400" onClick={() => setItems((v) => [...v, { label: '', amount: '', assignees: [] }])}>
        {t('form.add_item')}
      </button>

      {adjustments.map((adj, idx) => (
        <div key={idx} className="flex flex-wrap items-center gap-2">
          <select
            className={selectCls}
            value={adj.kind}
            onChange={(e) => setAdjustments((v) => v.map((x, i) => (i === idx ? { ...x, kind: e.target.value as AdjDraft['kind'] } : x)))}
          >
            <option value="tax">{t('form.tax')}</option>
            <option value="tip">{t('form.tip')}</option>
            <option value="service">{t('form.service')}</option>
            <option value="discount">{t('form.discount')}</option>
          </select>
          <input
            className={`${inputCls} tabular shrink-0 grow-0 basis-24 sm:basis-28`}
            inputMode="decimal"
            placeholder={usesDecimalComma() ? '0,00' : '0.00'}
            value={adj.amount}
            onChange={(e) => setAdjustments((v) => v.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
          />
          <select
            className={selectCls}
            value={typeof adj.alloc === 'string' ? adj.alloc : adj.alloc}
            onChange={(e) => setAdjustments((v) => v.map((x, i) => (i === idx ? { ...x, alloc: e.target.value as AdjDraft['alloc'] } : x)))}
          >
            <option value="prorata">{t('form.prorata')}</option>
            <option value="even">{t('form.even')}</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {t('form.alone', { name: m.name })}
              </option>
            ))}
          </select>
          <button type="button" className="shrink-0 text-slate-400 hover:text-red-600" aria-label={t('form.remove_adjustment')} onClick={() => setAdjustments((v) => v.filter((_, i) => i !== idx))}>
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="text-sm font-medium text-orange-700 hover:underline dark:text-orange-400"
        onClick={() => setAdjustments((v) => [...v, { kind: 'tip', amount: '', alloc: 'prorata' }])}
      >
        {t('form.add_adjustment')}
      </button>

      {diff !== null && diff !== 0 && (
        <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
          {t(diff > 0 ? 'form.short' : 'form.long', { amount: formatAmount(Math.abs(diff), currency) })}
        </p>
      )}
    </div>
  );
}

function CurrencySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const list = COMMON_CURRENCIES.includes(value) ? COMMON_CURRENCIES : [value, ...COMMON_CURRENCIES];
  return (
    <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
      {list.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

function applySign(kind: AdjDraft['kind'], minor: number): number {
  // Users type discounts as a positive number; the ledger stores them negative.
  return kind === 'discount' ? -Math.abs(minor) : minor;
}

function minorToText(minor: number, currency: string): string {
  const exp = currencyExponent(currency);
  const abs = Math.abs(minor);
  const s = exp === 0 ? String(abs) : `${Math.floor(abs / 10 ** exp)}.${String(abs % 10 ** exp).padStart(exp, '0')}`;
  const shown = usesDecimalComma() ? s.replace('.', ',') : s;
  return minor < 0 ? `-${shown}` : shown;
}

function initialMode(split?: SplitSpec): Mode {
  if (!split) return 'even';
  if (split.mode === 'shares') {
    const sum = split.shares.reduce((a, s) => a + s.weight, 0);
    return sum === 10_000 ? 'percent' : 'shares';
  }
  return split.mode;
}

function initialExact(editing?: ExpenseEvent): Record<EventId, string> {
  if (editing?.split.mode !== 'exact') return {};
  return Object.fromEntries(editing.split.amounts.map((a) => [a.member, minorToText(a.minor, editing.currency)]));
}

function initialWeights(editing: ExpenseEvent | undefined, members: MemberEvent[]): Record<EventId, string> {
  if (editing?.split.mode === 'shares') {
    return Object.fromEntries(editing.split.shares.map((s) => [s.member, String(s.weight)]));
  }
  return Object.fromEntries(members.map((m) => [m.id, '1']));
}

function initialPercents(editing?: ExpenseEvent): Record<EventId, string> {
  if (editing?.split.mode !== 'shares') return {};
  const sum = editing.split.shares.reduce((a, s) => a + s.weight, 0);
  if (sum !== 10_000) return {};
  return Object.fromEntries(editing.split.shares.map((s) => [s.member, String(s.weight / 100).replace('.', usesDecimalComma() ? ',' : '.')]));
}

function initialItems(editing?: ExpenseEvent): ItemDraft[] {
  if (editing?.split.mode !== 'itemised') return [{ label: '', amount: '', assignees: [] }];
  return editing.split.items.map((i) => ({ label: i.label, amount: minorToText(i.minor, editing.currency), assignees: [...i.assignees] }));
}

function initialAdjs(editing?: ExpenseEvent): AdjDraft[] {
  if (editing?.split.mode !== 'itemised') return [];
  return editing.split.adjustments.map((a) => ({
    kind: a.kind,
    amount: minorToText(Math.abs(a.minor), editing.currency),
    alloc: a.alloc === 'prorata' || a.alloc === 'even' ? a.alloc : a.alloc.member,
  }));
}

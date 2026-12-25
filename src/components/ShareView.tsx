import { useEffect, useState } from 'react';
import { useFileDrop, useRevealOnOpen } from '@unisim/sdk';
import type { EffectiveLedger } from '../lib/events';
import type { StoredGroup } from '../lib/store';
import { encodeShareFragment, exportJson, linkSizeVerdict } from '../lib/codec';
import { ledgerCsv } from '../lib/csv';
import { capabilityFragment } from '../lib/relay';
import { useGroupStore } from '../stores/groupStore';
import UnisimQr from './UnisimQr';
import { BinIcon, btnDanger, btnGhost, btnPrimary, btnQuiet, card, DownloadIcon, Key, UploadIcon, usePrimaryClaim } from './ui';
import { useT } from '../i18n';

export default function ShareView({ group, ledger }: { group: StoredGroup; ledger: EffectiveLedger }) {
  const t = useT();
  const tr = t; // `t` is a reminder template inside the list below
  const importFile = useGroupStore((s) => s.importFile);
  const compactBefore = useGroupStore((s) => s.compactBefore);
  const removeRecurring = useGroupStore((s) => s.removeRecurring);
  const enableRelay = useGroupStore((s) => s.enableRelay);
  const disableRelay = useGroupStore((s) => s.disableRelay);
  const syncNow = useGroupStore((s) => s.syncNow);
  const removeGroup = useGroupStore((s) => s.removeGroup);
  const sync = useGroupStore((s) => s.sync);

  const [link, setLink] = useState<string | null>(null);
  // Copy link is this tab's one primary, so the header's Add expense steps down.
  usePrimaryClaim(link !== null);
  const [copied, setCopied] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Each "…" button swaps itself for its choices: keep them on screen.
  const revealRef = useRevealOnOpen<HTMLSpanElement>();
  const importPicker = useFileDrop({
    onFiles: (files) => {
      const f = files[0];
      if (!f) return;
      setImportError(null);
      void f
        .text()
        .then((t) => importFile(t))
        .catch((err) => setImportError(err instanceof Error ? err.message : t('list.unreadable')));
    },
    accept: 'application/json,.json',
    multiple: false,
    clickToBrowse: false,
  });

  useEffect(() => {
    let alive = true;
    void encodeShareFragment(group).then((frag) => {
      if (alive) setLink(`${location.origin}${import.meta.env.BASE_URL}#d=${frag}`);
    });
    return () => {
      alive = false;
    };
  }, [group]);

  const copy = async (text: string, which: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(which);
    setTimeout(() => setCopied(null), 1800);
  };

  const download = (name: string, content: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const verdict = link ? linkSizeVerdict(link.length) : 'qr';
  const relayLink = group.relayKey
    ? `${location.origin}${import.meta.env.BASE_URL}#${capabilityFragment(group.groupId, group.relayKey)}&n=${encodeURIComponent(group.name)}`
    : null;

  const slug = group.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ the share link */}
      <section className={card}>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('share.link_title')}</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t('share.link_note')}
        </p>
        {link && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className={btnPrimary} onClick={() => void copy(link, 'link')}>
                {t(copied === 'link' ? 'common.copied' : 'share.copy_link')}
              </button>
              <SizeMeter chars={link.length} verdict={verdict} />
            </div>
            {verdict === 'qr' && (
              <div className="mt-3">
                <UnisimQr value={link} fileName={`${slug}-qr`} alt={t('share.qr_alt', { group: group.name })} />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('share.qr_note')}
                </p>
              </div>
            )}
            {verdict === 'fragile' && (
              <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
                {t('share.fragile_note')}
              </p>
            )}
          </>
        )}
      </section>

      {/* ------------------------------------------------ encrypted sync */}
      <section className={card}>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('share.sync_title')}</h2>
        {!group.relayEnabled ? (
          <>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('share.sync_off')}
            </p>
            {/* Secondary: Copy link above is this tab's one primary. */}
            <button type="button" className={`${btnGhost} mt-3`} onClick={() => void enableRelay()}>
              {t('share.sync_turn_on')}
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('share.sync_on')}
            </p>
            {relayLink && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" className={btnGhost} onClick={() => void copy(relayLink, 'relay')}>
                  {t(copied === 'relay' ? 'common.copied' : 'share.copy_join')}
                </button>
                <button type="button" className={btnGhost} onClick={() => void syncNow()} disabled={sync.syncing}>
                  {t(sync.syncing ? 'share.syncing' : 'share.sync_now')}
                </button>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {sync.problem ? <span className="font-medium text-red-600 dark:text-red-400">{sync.problem}</span> : sync.lastSync ? t('share.last_synced', { time: new Date(sync.lastSync).toLocaleTimeString(t.locale) }) : null}
                </span>
              </div>
            )}
            {relayLink && (
              <div className="mt-3">
                <UnisimQr value={relayLink} fileName={`${slug}-join-qr`} alt={t('share.join_qr_alt', { group: group.name })} />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('share.join_qr_note')}
                </p>
              </div>
            )}
            <div className="mt-3">
              {!confirmDisable ? (
                <button type="button" className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline dark:text-slate-400" onClick={() => setConfirmDisable(true)}>
                  {t('share.turn_off')}
                </button>
              ) : (
                <span ref={revealRef} className="flex flex-wrap gap-2 text-xs">
                  <button type="button" className={btnGhost} onClick={() => { void disableRelay(false); setConfirmDisable(false); }}>
                    {t('share.off_here')}
                  </button>
                  <button type="button" className={btnDanger} onClick={() => { void disableRelay(true); setConfirmDisable(false); }}>
                    {t('share.off_everyone')}
                  </button>
                  <button type="button" className={btnQuiet} onClick={() => setConfirmDisable(false)}>
                    {t('common.cancel')}
                  </button>
                </span>
              )}
            </div>
          </>
        )}
      </section>

      {/* ------------------------------------------------ file + exports */}
      <section className={card}>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('share.files')}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnGhost} onClick={() => download(`${slug}-ledger.json`, exportJson(group), 'application/json')}>
            <Key>
              <DownloadIcon />
            </Key>
            {t('share.download_ledger')}
          </button>
          <button type="button" className={btnGhost} onClick={importPicker.open}>
            <Key>
              <UploadIcon />
            </Key>
            {t('list.import_file')}
          </button>
          <button type="button" className={btnGhost} onClick={() => download(`${slug}.csv`, ledgerCsv(ledger), 'text/csv')}>
            {t('share.download_csv')}
          </button>
          <button type="button" className={btnGhost} onClick={() => window.print()}>
            {t('share.print')}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {t('share.files_note')}
        </p>
        {importError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{importError}</p>}
        <input {...importPicker.inputProps} className="hidden" />
      </section>

      {/* ------------------------------------------------ housekeeping */}
      <section className={card}>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('share.housekeeping')}</h2>
        {(group.recurring?.length ?? 0) > 0 && (
          <div className="mt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('share.nudges')}</h3>
            <ul className="mt-1.5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {group.recurring!.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <span>
                    {tr('share.nudge_day', { description: t.description, day: t.dayOfMonth })}
                  </span>
                  <button type="button" className="text-xs font-medium text-red-600/70 hover:text-red-600 hover:underline" onClick={() => void removeRecurring(t.id)}>
                    {tr('share.stop')}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t('share.nudges_note')}
            </p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={btnGhost}
            onClick={() => {
              const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
              void compactBefore(cutoff).then((n) =>
                useGroupStore.setState({
                  importNotice: n === 0 ? t('share.fold_none') : t.plural('share.folded', n),
                }),
              );
            }}
          >
            {t('share.fold')}
          </button>
          {!confirmDelete ? (
            <button type="button" className={btnDanger} onClick={() => setConfirmDelete(true)}>
              <Key>
                <BinIcon />
              </Key>
              {t('share.delete_here')}
            </button>
          ) : (
            <span ref={revealRef} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">{t('share.delete_sure')}</span>
              <button type="button" className={btnDanger} onClick={() => void removeGroup(group.groupId)}>
                {t('share.delete_yes')}
              </button>
              <button type="button" className={btnQuiet} onClick={() => setConfirmDelete(false)}>
                {t('common.cancel')}
              </button>
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

function SizeMeter({ chars, verdict }: { chars: number; verdict: 'qr' | 'safe' | 'fragile' }) {
  const t = useT();
  const styles = {
    qr: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
    safe: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
    fragile: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
  } as const;
  const count = chars.toLocaleString(t.locale);
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${styles[verdict]}`}>{t(`share.size_${verdict}`, { count })}</span>;
}

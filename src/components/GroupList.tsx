import { useMemo, useState } from 'react';
import SplitwisePreview, { splitwiseProblem } from './SplitwisePreview';
import { readSplitwise, type SplitwiseImport } from '../lib/splitwise';
import { phoneConfirm, SelectCheckbox, SelectionBar, useFileDrop, useRevealOnOpen, useSelection, type ListSelection } from '@unisim/sdk';
import { useGroupStore } from '../stores/groupStore';
import { balances } from '../lib/balances';
import { effectiveLedger } from '../lib/events';
import { formatAmount } from '../lib/money';
import { groupStats, portfolioStats, type GroupStats } from '../lib/stats';
import type { StoredGroup } from '../lib/store';
import { EmptyRail, PortfolioRail } from './StatsRail';
import { BinIcon, btnDanger, btnGhost, btnPrimary, btnQuiet, card, inputCls, Key, label, orbitCard, PlusIcon, UploadIcon } from './ui';

export default function GroupList() {
  const groups = useGroupStore((s) => s.groups);
  const open = useGroupStore((s) => s.open);
  const createGroup = useGroupStore((s) => s.createGroup);
  const importFile = useGroupStore((s) => s.importFile);
  const loadExample = useGroupStore((s) => s.loadExample);
  const removeGroup = useGroupStore((s) => s.removeGroup);

  const [name, setName] = useState('');
  const [members, setMembers] = useState('');
  const [creating, setCreating] = useState(groups.length === 0);
  // New group swaps its buttons for the form: scroll the form on screen.
  const revealRef = useRevealOnOpen();
  const [importError, setImportError] = useState<string | null>(null);
  /** The group whose ✕ has been pressed — deleting is one tap away, but never one tap. */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const importPicker = useFileDrop({
    onFiles: (files) => { if (files[0]) void onFile(files[0]); },
    accept: 'application/json,.json',
    multiple: false,
    clickToBrowse: false,
  });

  const [splitwise, setSplitwise] = useState<SplitwiseImport | null>(null);
  const splitwisePicker = useFileDrop({
    onFiles: (files) => { if (files[0]) void onSplitwise(files[0]); },
    accept: 'text/csv,.csv',
    multiple: false,
    clickToBrowse: false,
  });

  // One pass over every ledger, feeding both the cards and the rail beside
  // them. The settle-up PLAN is deliberately not computed here: it is an exact
  // search per group, and the landing page would pay for all of them at once.
  const rows = useMemo(
    () =>
      groups.map((g) => {
        const ledger = effectiveLedger(g.events);
        return { group: g, stats: groupStats(ledger, balances(ledger)) };
      }),
    [groups],
  );
  const portfolio = useMemo(() => portfolioStats(rows.map((r) => r.stats)), [rows]);

  // Select several groups, then delete them together — each one exactly as
  // its own ✕ would (this device's copy only).
  const sel = useSelection(rows.map((r) => r.group.groupId));
  const confirmBulkDelete = (_message: string, n: number) => {
    const picked = groups.filter((g) => sel.has(g.groupId));
    const synced = picked.filter((g) => g.relayEnabled).length;
    return phoneConfirm({ message: bulkDeleteMessage(n, synced), confirmLabel: 'Delete', danger: true });
  };
  const deleteGroups = async (ids: string[]) => {
    if (confirmDelete && ids.includes(confirmDelete)) setConfirmDelete(null);
    for (const id of ids) await removeGroup(id);
  };

  const memberNames = members.split(/[,\n]/).map((m) => m.trim()).filter(Boolean);
  const canCreate = name.trim().length > 0 && memberNames.length >= 2;

  const onCreate = async () => {
    if (!canCreate) return;
    await createGroup(name, memberNames);
  };

  const onFile = async (file: File) => {
    setImportError(null);
    try {
      await importFile(await file.text());
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not read that file.');
    }
  };

  const onSplitwise = async (file: File) => {
    setImportError(null);
    setSplitwise(null);
    try {
      setSplitwise(await readSplitwise(await file.text(), file.name));
    } catch (e) {
      setImportError(splitwiseProblem(e));
    }
  };

  const splitwiseButton = (
    <button type="button" className={btnGhost} onClick={splitwisePicker.open} title="Open the .csv that Splitwise’s “Export as spreadsheet” saves">
      <Key>
        <UploadIcon />
      </Key>
      Bring in from Splitwise…
    </button>
  );

  const startPanel = (
    <section className={card}>
      {!creating ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
            <Key>
              <PlusIcon />
            </Key>
            New group
          </button>
          <button type="button" className={btnGhost} onClick={importPicker.open}>
            <Key>
              <UploadIcon />
            </Key>
            Import a ledger file…
          </button>
          {splitwiseButton}
          <button type="button" className={btnGhost} onClick={() => void loadExample()}>
            Load an example
          </button>
          <p className="text-xs text-slate-500 dark:text-slate-400">Got a share link instead? Just open it — it lands here by itself.</p>
        </div>
      ) : (
        <div ref={revealRef} className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">New group</h2>
          <div>
            <label className={label} htmlFor="group-name">
              Group name
            </label>
            <input id="group-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekend away" autoFocus />
          </div>
          <div>
            <label className={label} htmlFor="group-members">
              Who's in it? (comma-separated — just names, no emails, no accounts)
            </label>
            <input
              id="group-members"
              className={inputCls}
              value={members}
              onChange={(e) => setMembers(e.target.value)}
              placeholder="Sam, Alex, Jo"
            />
            {members.trim() !== '' && memberNames.length < 2 && (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">A split needs at least two people.</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={!canCreate} onClick={() => void onCreate()}>
              <Key>
                <PlusIcon />
              </Key>
              Create group
            </button>
            {groups.length > 0 && (
              <button type="button" className={btnQuiet} onClick={() => setCreating(false)}>
                Cancel
              </button>
            )}
            <button type="button" className={btnGhost} onClick={importPicker.open}>
              <Key>
                <UploadIcon />
              </Key>
              Import a ledger file…
            </button>
            {splitwiseButton}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Not sure how a split should look?{' '}
            <button
              type="button"
              onClick={() => void loadExample()}
              className="font-semibold text-orange-700 underline underline-offset-2 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
            >
              Load an example
            </button>{' '}
            — a worked dinner-and-booking weekend for three you can poke at, then delete.
          </p>
        </div>
      )}
      {importError && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{importError}</p>}
      {/* The hook clears the value after every pick, so the same ledger file
          can be re-imported. */}
      <input {...importPicker.inputProps} className="hidden" />
      <input {...splitwisePicker.inputProps} className="hidden" />
      {splitwise && <SplitwisePreview result={splitwise} onClose={() => setSplitwise(null)} />}
    </section>
  );

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Split bills with friends</h1>
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
          Log who paid for what, split it evenly, exactly, by shares or item by item, and settle up in the fewest transfers.
          Everything stays in this browser unless you share it. No account, no ads — and the app <strong>never moves money</strong>.
        </p>
      </header>

      {/* Two columns at desktop widths, 2:1 — the groups and the way in on the
          left, the numbers they add up to on the right. Below `lg` it is one
          column and the rail falls under the list, where a summary belongs on a
          phone.

          The grid is here from the first visit, with a placeholder in the rail
          rather than nothing: a first group should fill the column that is
          already there, not rearrange the page around itself. */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {rows.length > 0 && (
            <div className="space-y-3">
              <SelectionBar
                sel={sel}
                className="no-print"
                noun={{ one: 'group', other: 'groups' }}
                confirm={confirmBulkDelete}
                onDelete={deleteGroups}
              />
              <ul className="grid gap-3 sm:grid-cols-2">
                {rows.map(({ group, stats }) => (
                  <li key={group.groupId}>
                    {confirmDelete === group.groupId ? (
                      <DeleteConfirm
                        group={group}
                        onCancel={() => setConfirmDelete(null)}
                        onConfirm={() => {
                          setConfirmDelete(null);
                          void removeGroup(group.groupId);
                        }}
                      />
                    ) : (
                      <GroupCard
                        group={group}
                        stats={stats}
                        sel={sel}
                        onOpen={() => open(group.groupId)}
                        onDelete={() => setConfirmDelete(group.groupId)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {startPanel}
        </div>

        {/* space-y-6: room for each box's key tab, which stands above its top edge. */}
        <aside className="space-y-6 self-start lg:sticky lg:top-6">
          {rows.length === 0 ? <EmptyRail /> : <PortfolioRail stats={portfolio} />}
        </aside>
      </div>
    </div>
  );
}

/**
 * A group card, with its own ✕.
 *
 * The ✕ is a SIBLING of the card button, positioned over its corner, not a
 * child: a button inside a button is invalid HTML, and browsers resolve it by
 * dropping one of them — which one is not something to find out in the field.
 */
function GroupCard({
  group,
  stats,
  sel,
  onOpen,
  onDelete,
}: {
  group: StoredGroup;
  stats: GroupStats;
  sel: ListSelection;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const entries = stats.expenses + stats.payments;
  const outstanding = stats.totals.filter((t) => t.owed > 0);
  return (
    <div className="relative h-full">
      <button
        type="button"
        onClick={onOpen}
        // A button centres its content vertically by default, so a card
        // stretched to match a taller neighbour in the row would float its
        // title down the middle. Flex column, top-aligned, pins it back.
        // pl-12: room on the left for the tick box sitting over that corner.
        // A card you tap to open the group: the suite's Orbit corner
        // (BRANDING.md → Boxes, A), its arc sweeping further round on hover.
        className={`${orbitCard} flex h-full w-full flex-col items-stretch justify-start !pl-12 text-left`}
      >
        {/* pr-8 keeps the title clear of the ✕ sitting over this corner. */}
        <div className="flex items-center justify-between gap-2 pr-8">
          <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{group.name}</h2>
          {group.relayEnabled && (
            <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
              encrypted sync on
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {stats.members} {stats.members === 1 ? 'person' : 'people'} · {entries} {entries === 1 ? 'entry' : 'entries'}
        </p>
        {entries > 0 && (
          <p className="mt-2 text-sm font-semibold tabular-nums">
            {outstanding.length === 0 ? (
              <span className="text-emerald-700 dark:text-emerald-400">All square</span>
            ) : (
              <span className="text-orange-700 dark:text-orange-400">
                {outstanding.map((t) => formatAmount(t.owed, t.currency)).join(' · ')} still owed
              </span>
            )}
          </p>
        )}
      </button>
      {/* A sibling of the card button, like the ✕: a tick box inside a button is invalid HTML. */}
      <SelectCheckbox
        className="no-print absolute left-4 top-[1.15rem] sm:left-5 sm:top-[1.4rem]"
        checked={sel.has(group.groupId)}
        onChange={() => sel.toggle(group.groupId)}
        label={`Select ${group.name}`}
      />
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete ${group.name}`}
        title={`Delete ${group.name}`}
        className="no-print absolute right-2 top-2 rounded-lg px-2 py-1 text-sm font-semibold leading-none text-slate-400 transition hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 dark:text-slate-500 dark:hover:bg-red-950 dark:hover:text-red-400"
      >
        ✕
      </button>
    </div>
  );
}

/**
 * The question before deleting several groups: the same two sentences as one
 * group's own confirmation, chosen by whether the groups sync.
 */
function bulkDeleteMessage(n: number, synced: number): string {
  const head = `Delete ${n} ${n === 1 ? 'group' : 'groups'} from this device?`;
  const syncedLine = 'The synced copy and everyone else’s copies are untouched — re-open the join link to get it back.';
  const localLine = 'This copy is the only one, unless you have shared a link or saved the ledger file. It cannot be undone.';
  if (synced === n) return `${head} ${n === 1 ? syncedLine : 'They sync, so the synced copies and everyone else’s copies are untouched — re-open a join link to get one back.'}`;
  if (synced === 0) return `${head} ${n === 1 ? localLine : 'These copies are the only ones, unless you have shared a link or saved the ledger file. It cannot be undone.'}`;
  return (
    `${head} ${synced} of them ${synced === 1 ? 'syncs' : 'sync'}: ${synced === 1 ? 'its' : 'their'} synced ${synced === 1 ? 'copy and everyone else’s copies are' : 'copies and everyone else’s are'} untouched — re-open the join link to get ${synced === 1 ? 'it' : 'one'} back. ` +
    `For the ${n - synced === 1 ? 'other one' : `other ${n - synced}`}, this device has the only copy unless you have shared a link or saved the ledger file, and that cannot be undone.`
  );
}

/**
 * The card turns into its own confirmation rather than raising a dialog. A
 * delete on this page is irreversible for the copy on this device, and the
 * sentence that matters differs per group — whether anyone else still has it.
 */
function DeleteConfirm({ group, onConfirm, onCancel }: { group: StoredGroup; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className={`${card} h-full border-red-300 dark:border-red-900`}>
      <p className="text-sm text-slate-700 dark:text-slate-300">
        Delete <strong className="font-semibold">{group.name}</strong> from this device?
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        {group.relayEnabled
          ? 'The synced copy and everyone else’s copies are untouched — re-open the join link to get it back.'
          : 'This copy is the only one, unless you have shared a link or saved the ledger file. It cannot be undone.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnDanger} onClick={onConfirm} autoFocus>
          <Key>
            <BinIcon />
          </Key>
          Delete
        </button>
        <button type="button" className={btnQuiet} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

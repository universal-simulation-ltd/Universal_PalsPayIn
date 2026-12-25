import { MENU, type MenuTheme } from '@unisim/sdk'
// Generated — `npm run credits` after any dependency change. Never edit it by
// hand: it is read off the installed tree, so a hand-kept list drifts from the
// lockfile the first time anyone upgrades anything, and a credits list naming a
// package we removed is worse than no list at all.
import credits from '../../generated/credits.json'
import { useGroupStore } from '../../stores/groupStore';
import { useThemeStore } from '../../stores/themeStore';
import { useT } from '../../i18n';
import { registerLanguages, makeBasicTranslator, type MessageKey } from '../../i18n/runtime';
import { TRANSLATIONS } from '../../i18n/languages';

// ABOUT is built as this module loads, before i18n/index registers anything.
registerLanguages(TRANSLATIONS);

// The per-app rows that slot into <UniversalAppsNavBar />'s `actions` prop —
// ROWS ONLY, no trigger and no panel of its own. Inline styles match the SDK
// dropdown's own row rhythm (8px/14px, 13px labels); these render inside SDK
// chrome, not ours.
//
// No Appearance rows (Light / Dark / Match my device) here: the colour scheme
// lives only in Tune this app, whose Colour scheme row is bound to this app's
// theme store (App.tsx passes `themeStore` to the navbar). Don't add them back
// — two controls for one setting, as Universal Compress found.

const TINT = { bg: '#fff7ed', fg: '#c2410c' };
const REST_COLOR = '#374151';
const LIGHT_FAINT = '#9ca3af';

// Light renders exactly as it always did; dark takes the SDK menu palette, so
// the rows read on the dark dropdown the bar opens when the app is dark.
const tintFor = (theme: MenuTheme) => (theme === 'dark' ? { bg: MENU.dark.accentBg, fg: MENU.dark.accentText } : TINT);
const restFor = (theme: MenuTheme) => (theme === 'dark' ? MENU.dark.body : REST_COLOR);
const faintFor = (theme: MenuTheme) => (theme === 'dark' ? MENU.dark.muted : LIGHT_FAINT);


// About this app: at the foot of Tune this app (the navbar's `about`, App.tsx).
// It was the only row of an Advanced section in this menu until SDK 0.308.0
// (James, 2026-12-16: the pill is the profile, the app's rows and Tune this
// app; Advanced and the knowledge base live in Tune).
/** The About card takes its words per language and picks the reader's. */
function everyLanguage(key: MessageKey) {
  const codes = ['fr', 'es', 'it', 'de', 'pt-BR', 'pt-PT', 'tr'];
  return Object.fromEntries([['en', makeBasicTranslator('en')(key)], ...codes.map((c) => [c, makeBasicTranslator(c)(key)])]) as {
    en: string;
  } & Record<string, string>;
}

export const ABOUT = {
  repo:    'https://github.com/universal-simulation-ltd/Universal_PalsPayIn',
  subject: everyLanguage('app.about_subject'),
  except:  everyLanguage('app.about_except'),
  headline: everyLanguage('app.about_headline'),
  version: __APP_VERSION__,
  credits,
  noticesHref: 'https://github.com/universal-simulation-ltd/Universal_PalsPayIn/blob/main/THIRD-PARTY-NOTICES.md',
};

export default function AppMenu() {
  const t = useT();
  const theme = useThemeStore((s) => s.effective);
  const open = useGroupStore((s) => s.open);
  const activeId = useGroupStore((s) => s.activeId);

  return (
    <>
      <MenuLabel theme={theme}>{t('app.groups')}</MenuLabel>
      <MenuRow theme={theme} glyph="👥" label={t('app.all_groups')} onClick={() => open(null)} disabled={activeId === null} />
    </>
  );
}

function MenuLabel({ children, theme }: { children: string; theme: MenuTheme }) {
  return (
    <div
      style={{
        padding: '8px 14px 4px',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        color: faintFor(theme),
      }}
    >
      {children}
    </div>
  );
}

function MenuRow({
  theme,
  glyph,
  label,
  onClick,
  disabled = false,
}: {
  theme: MenuTheme;
  glyph: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  const tint = tintFor(theme);
  const rest = restFor(theme);
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: '100%',
        padding: '8px 14px',
        fontSize: 13,
        fontFamily: 'inherit',
        textAlign: 'left',
        border: 0,
        background: 'transparent',
        color: disabled ? faintFor(theme) : rest,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        transition: 'background 120ms, color 120ms',
      }}
      onMouseEnter={(e) => {
        if (disabled) return;
        e.currentTarget.style.background = tint.bg;
        e.currentTarget.style.color = tint.fg;
      }}
      onMouseLeave={(e) => {
        if (disabled) return;
        e.currentTarget.style.background = 'transparent';
        e.currentTarget.style.color = rest;
      }}
    >
      <span aria-hidden>{glyph}</span>
      <span style={{ flex: 1, minWidth: 0, fontWeight: 500, lineHeight: 1.3 }}>{label}</span>
    </button>
  );
}

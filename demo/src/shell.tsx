import { useState } from "react";
import { ChevronDown } from "@/components/icons";
import { Logo } from "@/components/logo";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n";
import { useT } from "@/i18n/client";
import { go, Link } from "./router";
import { useStore } from "./store";

export const DEMO_EMAIL = "demo@socialshare.app";

const BANNER: Record<Locale, string> = {
  tr: "Demo: gerçek hesaplara bağlanmaz, hiçbir video yüklenmez. Veriler sadece bu sekmede durur.",
  en: "Demo: no real accounts are connected and no video leaves your browser. Data lives only in this tab.",
};

export function DemoBanner() {
  const { locale } = useT();
  return (
    <div className="note" role="note" style={{ marginBottom: 16 }}>
      {BANNER[locale]}{" "}
      <a href="https://github.com/Burcuxx/SocialShare" target="_blank" rel="noreferrer">GitHub ↗</a>
    </div>
  );
}

function initial(name: string) {
  return name.trim().charAt(0).toLocaleUpperCase() || "?";
}

function AccountLinks({ activeId, onNavigate }: { activeId: number; onNavigate?: () => void }) {
  const { t } = useT();
  const { accounts, createAccount } = useStore();
  const [name, setName] = useState("");
  return (
    <>
      {accounts.map((a) => (
        <Link
          key={a.id}
          href={`/accounts/${a.id}`}
          className="side-item"
          aria-current={a.id === activeId ? "page" : undefined}
          onClick={onNavigate}
        >
          <span className="side-initial">{initial(a.name)}</span>
          <span className="ellipsis">{a.name}</span>
        </Link>
      ))}
      <form
        className="side-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const id = createAccount(name.trim());
          setName("");
          onNavigate?.();
          go(`/accounts/${id}`);
        }}
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.nav.newAccount}
          aria-label={t.nav.newAccount}
          required
        />
        <button aria-label={t.nav.addAccount}>+</button>
      </form>
    </>
  );
}

function UserBlock() {
  const { t } = useT();
  return (
    <div className="side-user">
      <span className="ellipsis">{DEMO_EMAIL}</span>
      <button className="link-button" onClick={() => go("/login")}>{t.nav.logout}</button>
    </div>
  );
}

function LanguageSegment({ setLocale }: { setLocale: (l: Locale) => void }) {
  const { t, locale } = useT();
  return (
    <div className="lang">
      <span className="side-label">{t.nav.language}</span>
      <div role="radiogroup" aria-label={t.nav.language} className="segment segment-dark">
        {LOCALES.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={l === locale} onClick={() => setLocale(l)}>
            {LOCALE_NAMES[l]}
          </button>
        ))}
      </div>
    </div>
  );
}

function LanguageMenu({ setLocale }: { setLocale: (l: Locale) => void }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="popover-wrap">
      <button
        type="button"
        className="topbar-button"
        aria-label={t.nav.languageMenu(LOCALE_NAMES[locale])}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {locale.toUpperCase()}
      </button>
      {open && (
        <div className="popover" role="radiogroup" aria-label={t.nav.language}>
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={l === locale}
              onClick={() => {
                setOpen(false);
                setLocale(l);
              }}
            >
              {LOCALE_NAMES[l]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Same markup as the real Sidebar: dark side panel on desktop, top bar on phones. */
export function Shell({ path, setLocale, children }: {
  path: string;
  setLocale: (l: Locale) => void;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const { accounts, videos } = useStore();
  const [open, setOpen] = useState(false);
  const postId = Number(path.match(/^\/posts\/(\d+)/)?.[1]);
  const activeId =
    Number(path.match(/^\/accounts\/(\d+)/)?.[1]) || videos.find((v) => v.id === postId)?.account_id || 0;
  const active = accounts.find((a) => a.id === activeId);

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" aria-label="Social Share"><Logo size={28} /></Link>
        <div className="topbar-actions">
          <LanguageMenu setLocale={setLocale} />
          <div className="popover-wrap">
            <button
              type="button"
              className="topbar-button topbar-account"
              aria-label={t.nav.accountsMenu}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <span className="ellipsis">{active?.name ?? t.nav.accounts}</span>
              <ChevronDown />
            </button>
            {open && (
              <nav className="popover popover-wide" aria-label={t.nav.accounts}>
                <AccountLinks activeId={activeId} onNavigate={() => setOpen(false)} />
                <UserBlock />
              </nav>
            )}
          </div>
        </div>
      </header>

      <aside className="side">
        <Link href="/" className="side-logo" aria-label="Social Share"><Logo size={32} /></Link>
        <nav aria-label={t.nav.accounts} className="side-nav">
          <span className="side-label">{t.nav.accounts}</span>
          <AccountLinks activeId={activeId} />
        </nav>
        <div className="side-bottom">
          <LanguageSegment setLocale={setLocale} />
          <UserBlock />
        </div>
      </aside>

      <main className="content">
        <DemoBanner />
        {children}
      </main>
    </div>
  );
}

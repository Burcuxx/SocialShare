import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { isLocale, type Locale } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { AccountPage, Home, LoginPage, PostPage, VideosPage } from "./pages";
import { usePath } from "./router";
import { Shell } from "./shell";
import { StoreProvider } from "./store";

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem("locale");
    if (isLocale(saved)) return saved;
  } catch {
    /* storage may be unavailable */
  }
  return navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
}

function App() {
  const path = usePath();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const setLocale = (l: Locale) => {
    setLocaleState(l);
    document.documentElement.lang = l;
    try {
      localStorage.setItem("locale", l);
    } catch {
      /* ignore */
    }
  };

  let page: React.ReactNode;
  let m: RegExpMatchArray | null;
  if (path === "/login") page = null;
  else if ((m = path.match(/^\/accounts\/(\d+)\/videos$/))) page = <VideosPage id={Number(m[1])} />;
  else if ((m = path.match(/^\/accounts\/(\d+)$/))) page = <AccountPage id={Number(m[1])} />;
  else if ((m = path.match(/^\/posts\/(\d+)$/))) page = <PostPage id={Number(m[1])} />;
  else page = <Home />;

  return (
    <I18nProvider locale={locale}>
      {path === "/login" ? (
        <LoginPage setLocale={setLocale} />
      ) : (
        <Shell path={path} setLocale={setLocale}>{page}</Shell>
      )}
    </I18nProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
);

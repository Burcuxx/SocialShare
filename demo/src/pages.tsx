import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { EmojiPicker } from "@/components/emoji-picker";
import { ArrowRight, ChevronLeft, ChevronRight, Close, Info, Retry, Search, Upload } from "@/components/icons";
import { Logo } from "@/components/logo";
import { PlatformMark } from "@/components/platform-mark";
import { StatusChip } from "@/components/status-chip";
import { VideoThumb } from "@/components/video-thumb";
import { formatDate, formatDuration, LOCALE_NAMES, LOCALES, type Locale } from "@/i18n";
import { useT } from "@/i18n/client";
import type { Platform } from "@/lib/db";
import { PLATFORM_NAMES, PLATFORMS } from "@/lib/labels";
import { go, Link } from "./router";
import { DEMO_EMAIL } from "./shell";
import { isScheduled, type Job, type Video, useStore } from "./store";

/* ---------- Account header (tabs) ---------- */

function AccountHeader({ accountId, name, tab }: { accountId: number; name: string; tab: "new" | "videos" }) {
  const { t } = useT();
  const { videos } = useStore();
  const n = videos.filter((v) => v.account_id === accountId).length;
  return (
    <div className="page-head">
      <h1 className="ellipsis">{name}</h1>
      <nav aria-label={t.tabs.sections} className="segment tabs">
        <Link href={`/accounts/${accountId}`} aria-current={tab === "new" ? "page" : undefined}>{t.tabs.newVideo}</Link>
        <Link href={`/accounts/${accountId}/videos`} aria-current={tab === "videos" ? "page" : undefined}>
          {t.tabs.videos} <span className="num">{n}</span>
        </Link>
      </nav>
    </div>
  );
}

const CONNECT_NOTE: Record<Locale, string> = {
  tr: "Demoda platform bağlanamaz; gerçek uygulama burada YouTube, TikTok veya Instagram girişini açar.",
  en: "Platforms can't be connected in the demo; the real app opens the YouTube, TikTok or Instagram sign-in here.",
};

/* ---------- Account page: connections + new post form ---------- */

export function AccountPage({ id }: { id: number }) {
  const { t, locale } = useT();
  const { accounts, connections, deleteAccount } = useStore();
  const [note, setNote] = useState(false);
  const account = accounts.find((a) => a.id === id);
  if (!account) return <NotFound />;
  const conns = connections.filter((c) => c.account_id === id);

  return (
    <div className="page">
      <AccountHeader accountId={id} name={account.name} tab="new" />
      <section aria-label={t.account.connections} className="card strip">
        <div className="row">
          <span className="muted">{conns.length ? t.account.connected : t.account.none}</span>
          {conns.map((c) => (
            <span key={c.id} className="conn-chip">
              <PlatformMark platform={c.platform} size={22} />
              <span className="ellipsis">{c.display_name}</span>
            </span>
          ))}
        </div>
        <div className="row">
          {(["YouTube", "TikTok", "Instagram"] as const).map((p) => (
            <button key={p} type="button" className="btn btn-sm" onClick={() => setNote(true)}>+ {p}</button>
          ))}
        </div>
      </section>
      {note && <div className="alert" role="status">{CONNECT_NOTE[locale]}</div>}

      <NewPostForm
        key={id}
        accountId={id}
        targets={conns.map((c) => ({ id: c.id, platform: c.platform, name: c.display_name }))}
      />

      <section className="card danger">
        <div className="stack-tight">
          <h2>{t.account.deleteTitle}</h2>
          <p className="muted">{t.account.deleteHint}</p>
        </div>
        <button
          className="btn btn-danger"
          onClick={() => {
            deleteAccount(id);
            go("/");
          }}
        >
          {t.account.deleteButton}
        </button>
      </section>
    </div>
  );
}

/* ---------- New post form (same UI as the real one; upload is simulated) ---------- */

type Target = { id: number; platform: Platform; name: string };
const TITLE_MAX = 100;
const DESCRIPTION_MAX = 2000;

function readDuration(file: File) {
  return new Promise<number>((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve(video.duration);
    video.onerror = () => resolve(0);
    video.src = URL.createObjectURL(file);
  });
}

function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function Counter({ value, max }: { value: number; max: number }) {
  const level = value > max ? " over" : value >= max * 0.9 ? " near" : "";
  return <span className={`counter${level}`}>{value} / {max}</span>;
}

const SAMPLE: Record<Locale, { title: string; description: string; button: string }> = {
  tr: { title: "St. Julian's'ta gün batımı", description: "Spinola Koyu'nda akşam yürüyüşü 🌅", button: "Örnek videoyla dene" },
  en: { title: "Sunset in St. Julian's", description: "An evening walk around Spinola Bay 🌅", button: "Try with a sample video" },
};

function NewPostForm({ accountId, targets }: { accountId: number; targets: Target[] }) {
  const { t, locale } = useT();
  const { send } = useStore();
  const [file, setFile] = useState<{ name: string; size: number; url: string | null } | null>(null);
  const [duration, setDuration] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState(() => new Set(targets.map((x) => x.id)));
  const [progress, setProgress] = useState<number | null>(null);
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [when, setWhen] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  function insertAt(
    el: HTMLInputElement | HTMLTextAreaElement | null,
    value: string,
    set: (v: string) => void,
    max: number,
    text: string,
  ) {
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    if (next.length > max) return;
    set(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  const busy = progress !== null;
  const whenDate = mode === "schedule" && when ? new Date(when) : null;
  const scheduleOk = mode === "now" || (!!whenDate && whenDate.getTime() > Date.now());
  const canSend = !!file && title.trim() !== "" && selected.size > 0 && scheduleOk && !busy;
  const missing = PLATFORMS.filter((p) => !targets.some((x) => x.platform === p));

  function pick(f: File | undefined) {
    if (!f) return;
    setFile({ name: f.name, size: f.size, url: URL.createObjectURL(f) });
    setDuration(0);
    readDuration(f).then(setDuration);
  }

  function useSample() {
    const s = SAMPLE[locale];
    setFile({ name: "sunset-st-julians.mp4", size: 18.4 * 1024 * 1024, url: null });
    setDuration(42);
    setTitle(s.title);
    setDescription(s.description);
  }

  function toggle(id: number) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  // Simulated upload: progress climbs to 100%, then the post is created.
  useEffect(() => {
    if (progress === null) return;
    if (progress >= 100) {
      const id = send({
        accountId,
        title,
        description,
        durationSec: duration,
        previewUrl: file?.url ?? null,
        targets: [...selected],
        scheduledAt: whenDate ? whenDate.toISOString().slice(0, 19).replace("T", " ") : null,
      });
      go(`/posts/${id}`);
      return;
    }
    const timer = setTimeout(() => setProgress((p) => Math.min(100, (p ?? 0) + 7 + Math.random() * 12)), 120);
    return () => clearTimeout(timer);
  }, [progress]); // eslint-disable-line react-hooks/exhaustive-deps

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (canSend) setProgress(0);
  }

  const sizeMb = file ? `${(file.size / 1024 / 1024).toFixed(file.size < 10 * 1024 * 1024 ? 1 : 0)} MB` : "";
  const dur = formatDuration(duration ? Math.round(duration) : null);
  const pct = Math.round(progress ?? 0);

  return (
    <form className="cols cols-new" onSubmit={submit}>
      <section className="card stack">
        <h2>{t.newPost.title}</h2>

        {file ? (
          <div className="file-row">
            {file.url ? (
              <video className="thumb thumb-sm" src={`${file.url}#t=0.1`} muted playsInline preload="metadata" aria-hidden="true" />
            ) : (
              <span className="thumb thumb-sm" style={{ background: "#2F6690" }} aria-hidden="true" />
            )}
            <span className="file-meta">
              <span className="file-name">{file.name}</span>
              <span className="num muted">{[dur, sizeMb].filter(Boolean).join(" · ")}</span>
            </span>
            <button type="button" className="icon-button" aria-label={t.newPost.removeFile} onClick={() => setFile(null)} disabled={busy}>
              <Close />
            </button>
          </div>
        ) : (
          <>
            <label
              className={`dropzone${dragging ? " dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pick(e.dataTransfer.files[0]);
              }}
            >
              <span className="dropzone-icon"><Upload /></span>
              <strong>{t.newPost.dropTitle}</strong>
              <span className="muted">{t.newPost.dropHint}</span>
              <input
                type="file"
                className="visually-hidden"
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </label>
            <button type="button" className="btn btn-sm" onClick={useSample}>{SAMPLE[locale].button}</button>
          </>
        )}

        <label className="field">
          <span className="field-label">
            {t.newPost.fieldTitle}
            <span className="field-tools">
              <EmojiPicker onPick={(e) => insertAt(titleRef.current, title, setTitle, TITLE_MAX, e)} />
              <Counter value={title.length} max={TITLE_MAX} />
            </span>
          </span>
          <input ref={titleRef} type="text" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label className="field">
          <span className="field-label">
            {t.newPost.fieldDescription}
            <span className="field-tools">
              <EmojiPicker onPick={(e) => insertAt(descriptionRef.current, description, setDescription, DESCRIPTION_MAX, e)} />
              <Counter value={description.length} max={DESCRIPTION_MAX} />
            </span>
          </span>
          <textarea ref={descriptionRef} rows={5} value={description} maxLength={DESCRIPTION_MAX} onChange={(e) => setDescription(e.target.value)} />
        </label>
      </section>

      <section className="stack">
        <h2>{t.newPost.where}</h2>

        {targets.length === 0 && (
          <div className="card empty">
            <strong>{t.newPost.emptyTitle}</strong>
            <span className="muted">{t.newPost.emptyText}</span>
            <span className="muted">{CONNECT_NOTE[locale]}</span>
          </div>
        )}

        {targets.map((x) => (
          <label key={x.id} className={`target${selected.has(x.id) ? " selected" : ""}`}>
            <PlatformMark platform={x.platform} />
            <span className="target-body">
              <strong>{x.platform === "instagram" ? "Instagram Reels" : PLATFORM_NAMES[x.platform]}</strong>
              <span className="muted ellipsis">{x.name}</span>
              {t.newPost.notes[x.platform] && <span className="warn-note">{t.newPost.notes[x.platform]}</span>}
            </span>
            <input type="checkbox" checked={selected.has(x.id)} onChange={() => toggle(x.id)} disabled={busy} />
          </label>
        ))}

        {targets.length > 0 &&
          missing.map((p) => (
            <div key={p} className="target target-off">
              <PlatformMark platform={p} muted />
              <span className="target-body">
                <strong>{p === "instagram" ? "Instagram Reels" : PLATFORM_NAMES[p]}</strong>
                <span className="muted">{t.newPost.notConnected}</span>
              </span>
            </div>
          ))}

        <p className="muted info"><Info /> {t.newPost.captionNote}</p>

        {targets.length > 0 && (
          <fieldset className="card when">
            <legend className="field-label">{t.newPost.when}</legend>
            <div className="segment" role="radiogroup" aria-label={t.newPost.when}>
              {(["now", "schedule"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  aria-current={mode === m ? "page" : undefined}
                  onClick={() => setMode(m)}
                  disabled={busy}
                >
                  {m === "now" ? t.newPost.now : t.newPost.schedule}
                </button>
              ))}
            </div>
            {mode === "schedule" && (
              <label className="field">
                <span className="field-label">{t.newPost.scheduleLabel}</span>
                <input type="datetime-local" value={when} min={localNow()} onChange={(e) => setWhen(e.target.value)} required />
                <span className="muted small">{t.newPost.scheduleHint}</span>
              </label>
            )}
          </fieldset>
        )}

        <div className="send-bar">
          {busy && (
            <div className="progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
          )}
          <button className="btn btn-primary" disabled={!canSend}>
            {busy
              ? pct < 100
                ? t.newPost.uploadingPct(pct)
                : t.newPost.sending
              : mode === "schedule"
                ? t.newPost.scheduleButton(selected.size)
                : t.newPost.send(selected.size)}
            {!busy && <ArrowRight />}
          </button>
        </div>
      </section>
    </form>
  );
}

/* ---------- Video list ---------- */

const FILTERS = ["all", "scheduled", "processing", "completed", "failed"] as const;
type Filter = (typeof FILTERS)[number];

function category(v: Video, jobs: Job[]): Exclude<Filter, "all"> {
  const own = jobs.filter((j) => j.video_id === v.id);
  if (own.some((j) => j.status === "failed")) return "failed";
  if (isScheduled(v)) return "scheduled";
  if (own.every((j) => j.status === "done")) return "completed";
  return "processing";
}

export function VideosPage({ id }: { id: number }) {
  const { t, locale } = useT();
  const { accounts, videos, jobs, connections } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const account = accounts.find((a) => a.id === id);
  if (!account) return <NotFound />;

  const rows = videos
    .filter((v) => v.account_id === id && v.title.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a, b) => b.id - a.id);
  const counts = { all: rows.length, scheduled: 0, processing: 0, completed: 0, failed: 0 };
  for (const r of rows) counts[category(r, jobs)]++;
  const shown = filter === "all" ? rows : rows.filter((r) => category(r, jobs) === filter);
  const platformOf = (connId: number) => connections.find((c) => c.id === connId)?.platform ?? "youtube";

  return (
    <div className="page">
      <AccountHeader accountId={id} name={account.name} tab="videos" />
      <div className="toolbar">
        <nav aria-label={t.videos.filterLabel} className="chips">
          {FILTERS.map((f) => (
            <a
              key={f}
              href="#"
              className="chip"
              aria-current={f === filter ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setFilter(f);
              }}
            >
              {t.videos.filters[f]} · <span className="num">{counts[f]}</span>
            </a>
          ))}
        </nav>
        <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
          <Search />
          <label className="visually-hidden" htmlFor="q">{t.videos.searchLabel}</label>
          <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.videos.searchPlaceholder} />
        </form>
      </div>

      {rows.length === 0 && !q ? (
        <div className="card empty">
          <strong>{t.videos.empty}</strong>
          <Link className="btn" href={`/accounts/${id}`}>{t.videos.emptyCta}</Link>
        </div>
      ) : (
        <div className="card list">
          <div className="list-head" aria-hidden="true">
            <span />
            <span>{t.videos.colVideo}</span>
            <span>{t.videos.colDate}</span>
            <span>{t.videos.colPlatforms}</span>
            <span />
          </div>
          {shown.length === 0 && <p className="muted list-empty">{t.videos.noResults}</p>}
          {shown.map((v) => (
            <Link key={v.id} href={`/posts/${v.id}`} className="list-row">
              <VideoThumb id={v.id} durationSec={v.duration_sec} />
              <span className="list-title">
                <strong className="ellipsis">{v.title}</strong>
                {v.description && <span className="muted ellipsis">{v.description.split("\n")[0]}</span>}
              </span>
              <span className="muted list-wide">{formatDate(v.scheduled_at ?? v.created_at, locale)}</span>
              <span className="badges list-wide">
                {jobs
                  .filter((j) => j.video_id === v.id)
                  .map((j) => {
                    const name = PLATFORM_NAMES[platformOf(j.target_connection_id)];
                    return (
                      <StatusChip key={j.id} status={j.status}>
                        {j.status === "pending" && isScheduled(v) ? t.scheduledChip(name) : t.chip(j.status, name)}
                      </StatusChip>
                    );
                  })}
              </span>
              <span className="list-chevron muted"><ChevronRight /></span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Post detail with live job progress ---------- */

function stepOf(job: Job) {
  if (job.status === "done") return 2;
  if (job.status === "pending") return 0;
  return 1;
}

export function PostPage({ id }: { id: number }) {
  const { t, locale } = useT();
  const { videos, jobs: allJobs, connections, accounts, retry, sendNow } = useStore();
  const video = videos.find((v) => v.id === id);
  const account = video && accounts.find((a) => a.id === video.account_id);
  if (!video || !account) return <NotFound />;

  const jobs = allJobs.filter((j) => j.video_id === id);
  const scheduled = isScheduled(video);
  const doneCount = jobs.filter((j) => j.status === "done").length;
  const dur = formatDuration(video.duration_sec);
  const steps = [t.post.stepQueued, t.post.stepUploading, t.post.stepSent];

  return (
    <div className="page">
      <Link href={`/accounts/${account.id}/videos`} className="back"><ChevronLeft /> {t.post.back}</Link>

      <div className="cols cols-post">
        <section className="stack">
          {video.preview_url ? (
            <video className="player" src={video.preview_url} controls playsInline preload="metadata" />
          ) : (
            <VideoThumb id={video.id} durationSec={video.duration_sec} large />
          )}
          <h1 className="post-title">{video.title}</h1>
          <div className="meta muted">
            <span>{account.name}</span>
            <span>{formatDate(video.created_at, locale)}</span>
            {dur && <span className="num">{dur}</span>}
          </div>
          {video.description && <p className="post-desc">{video.description}</p>}
        </section>

        <section className="stack">
          <div className="section-head">
            <h2>{t.post.platforms}</h2>
            <span className="muted"><span className="num">{doneCount} / {jobs.length}</span> {t.post.completed}</span>
          </div>

          {scheduled && (
            <div className="card scheduled">
              <strong>{t.post.scheduledTitle(formatDate(video.scheduled_at!, locale))}</strong>
              <span className="muted">{t.post.scheduledText}</span>
              <div><button className="btn btn-sm" onClick={() => sendNow(video.id)}>{t.post.sendNow}</button></div>
            </div>
          )}

          {jobs.map((job) => {
            const conn = connections.find((c) => c.id === job.target_connection_id);
            if (!conn) return null;
            const waiting = scheduled && job.status === "pending";
            const active = !waiting && job.status !== "done" && job.status !== "failed";
            const step = stepOf(job);
            return (
              <article key={job.id} className={`card job${active ? " job-active" : ""}`}>
                <div className="job-head">
                  <PlatformMark platform={conn.platform} />
                  <span className="target-body">
                    <strong>{PLATFORM_NAMES[conn.platform]}</strong>
                    <span className="muted ellipsis">{conn.display_name}</span>
                  </span>
                  <StatusChip status={job.status}>
                    {waiting
                      ? t.videos.filters.scheduled
                      : job.status === "failed"
                        ? t.post.failedAttempts(job.attempts)
                        : job.status === "done"
                          ? `✓ ${t.status.done}`
                          : t.status[job.status]}
                  </StatusChip>
                </div>

                {active && (
                  <>
                    <ol className="steps" aria-label={t.post.steps}>
                      {steps.map((label, i) => (
                        <li
                          key={label}
                          className={i < step ? "step-done" : i === step ? "step-current" : ""}
                          aria-current={i === step ? "step" : undefined}
                        >
                          <span className="step-bar" />
                          {i < step ? `✓ ${label}` : label}
                        </li>
                      ))}
                    </ol>
                    <span className="muted">{t.post.autoRefresh}</span>
                  </>
                )}

                {job.status === "done" && (
                  <>
                    <div className="note">{t.post.done[conn.platform]}</div>
                    {conn.platform === "tiktok" && (
                      <div className="row"><CopyButton text={[video.title, video.description].filter(Boolean).join("\n\n")} /></div>
                    )}
                  </>
                )}

                {job.status === "failed" && (
                  <>
                    {job.error && <div className="alert">{job.error}</div>}
                    <div><button className="btn" onClick={() => retry(job.id)}><Retry /> {t.post.retry}</button></div>
                  </>
                )}
              </article>
            );
          })}
        </section>
      </div>
    </div>
  );
}

/* ---------- Login (shown after "Log out") ---------- */

export function LoginPage({ setLocale }: { setLocale: (l: Locale) => void }) {
  const { t, locale } = useT();
  const segment = (
    <div role="radiogroup" aria-label={t.nav.language} className="segment segment-dark">
      {LOCALES.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={l === locale} onClick={() => setLocale(l)}>
          {LOCALE_NAMES[l]}
        </button>
      ))}
    </div>
  );
  return (
    <div className="auth">
      <section className="auth-panel">
        <Logo size={32} />
        <div className="auth-pitch">
          <h2>{t.auth.slogan[0]}<br />{t.auth.slogan[1]}</h2>
          <p>{t.auth.pitch}</p>
          <div className="row">
            <span className="dot-chip"><span className="dot dot-youtube" />YouTube</span>
            <span className="dot-chip"><span className="dot dot-tiktok" />TikTok</span>
            <span className="dot-chip"><span className="dot dot-instagram" />Instagram</span>
          </div>
        </div>
        <div className="lang">{segment}</div>
      </section>
      <section className="auth-main">
        <form
          className="auth-form"
          onSubmit={(e) => {
            e.preventDefault();
            go("/");
          }}
        >
          <div className="auth-mobile-head">
            <Logo size={28} variant="onLight" />
            <div className="lang">{segment}</div>
          </div>
          <div className="auth-title"><h1>{t.auth.loginTitle}</h1></div>
          <label className="field">
            <span className="field-label">{t.auth.email}</span>
            <input type="email" defaultValue={DEMO_EMAIL} required />
          </label>
          <label className="field">
            <span className="field-label">{t.auth.password}</span>
            <input type="password" defaultValue="demo-password" required />
          </label>
          <button className="btn btn-primary btn-wide">{t.auth.loginTitle}</button>
        </form>
      </section>
    </div>
  );
}

export function Home() {
  const { t } = useT();
  const { accounts } = useStore();
  useEffect(() => {
    if (accounts[0]) go(`/accounts/${accounts[0].id}`);
  }, [accounts]);
  return (
    <div className="page">
      <h1>{t.home.welcome}</h1>
      <p className="muted">{t.home.start}</p>
    </div>
  );
}

function NotFound() {
  const { t } = useT();
  return (
    <div className="page">
      <Link href="/" className="back"><ChevronLeft /> {t.home.welcome}</Link>
    </div>
  );
}

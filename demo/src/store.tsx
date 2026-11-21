import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { JobStatus, Platform } from "@/lib/db";

/** In-memory stand-ins for the SQLite tables. Nothing leaves the browser. */
export type Account = { id: number; name: string };
export type Connection = { id: number; account_id: number; platform: Platform; display_name: string };
export type Video = {
  id: number;
  account_id: number;
  title: string;
  description: string | null;
  duration_sec: number | null;
  preview_url: string | null;
  scheduled_at: string | null;
  created_at: string;
};
export type Job = {
  id: number;
  video_id: number;
  target_connection_id: number;
  status: JobStatus;
  attempts: number;
  error: string | null;
  remote_id: string | null;
};

type State = { accounts: Account[]; connections: Connection[]; videos: Video[]; jobs: Job[] };

/** UTC "YYYY-MM-DD HH:MM:SS", the format the real app stores. */
export const toDbDate = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");
const ago = (min: number) => toDbDate(new Date(Date.now() - min * 60_000));
const ahead = (min: number) => toDbDate(new Date(Date.now() + min * 60_000));

export const isScheduled = (v: Pick<Video, "scheduled_at">) => !!v.scheduled_at && v.scheduled_at > toDbDate(new Date());

const SEED: State = {
  accounts: [
    { id: 1, name: "Burcu Vlog" },
    { id: 2, name: "Konser Kayıtları" },
  ],
  connections: [
    { id: 1, account_id: 1, platform: "youtube", display_name: "Burcu Vlog" },
    { id: 2, account_id: 1, platform: "tiktok", display_name: "@burcuvlog" },
    { id: 3, account_id: 1, platform: "instagram", display_name: "@burcu.vlog" },
    { id: 4, account_id: 2, platform: "youtube", display_name: "Konser Kayıtları" },
    { id: 5, account_id: 2, platform: "tiktok", display_name: "@konserkayit" },
  ],
  videos: [
    { id: 1, account_id: 1, title: "Valletta'da bir gün", description: "Malta'nın başkentinde sabahtan akşama.", duration_sec: 58, preview_url: null, scheduled_at: null, created_at: ago(60 * 26) },
    { id: 2, account_id: 1, title: "Gozo feribot yolculuğu", description: "Sabah 7 feribotu, kahve ve deniz.", duration_sec: 43, preview_url: null, scheduled_at: null, created_at: ago(90) },
    { id: 3, account_id: 1, title: "Mdina gece yürüyüşü", description: "Sessiz şehirde akşam turu.", duration_sec: 37, preview_url: null, scheduled_at: ahead(60 * 20), created_at: ago(15) },
    { id: 4, account_id: 2, title: "Konserden kısa bir an", description: "İlk şarkıdan 30 saniye.", duration_sec: 31, preview_url: null, scheduled_at: null, created_at: ago(60 * 50) },
  ],
  jobs: [
    { id: 1, video_id: 1, target_connection_id: 1, status: "done", attempts: 1, error: null, remote_id: "demo" },
    { id: 2, video_id: 1, target_connection_id: 2, status: "done", attempts: 1, error: null, remote_id: "demo" },
    { id: 3, video_id: 1, target_connection_id: 3, status: "done", attempts: 1, error: null, remote_id: null },
    { id: 4, video_id: 2, target_connection_id: 1, status: "done", attempts: 1, error: null, remote_id: "demo" },
    { id: 5, video_id: 2, target_connection_id: 2, status: "failed", attempts: 3, error: "Demo: TikTok rate limit, try again later.", remote_id: null },
    { id: 6, video_id: 3, target_connection_id: 1, status: "pending", attempts: 0, error: null, remote_id: null },
    { id: 7, video_id: 3, target_connection_id: 3, status: "pending", attempts: 0, error: null, remote_id: null },
    { id: 8, video_id: 4, target_connection_id: 4, status: "done", attempts: 1, error: null, remote_id: "demo" },
    { id: 9, video_id: 4, target_connection_id: 5, status: "done", attempts: 1, error: null, remote_id: "demo" },
  ],
};

/** The order a real job moves through in the worker. */
const NEXT: Partial<Record<JobStatus, JobStatus>> = {
  pending: "downloading",
  downloading: "processing",
  processing: "uploading",
  uploading: "done",
};

type Api = State & {
  createAccount: (name: string) => number;
  deleteAccount: (id: number) => void;
  send: (input: {
    accountId: number;
    title: string;
    description: string;
    durationSec: number;
    previewUrl: string | null;
    targets: number[];
    scheduledAt: string | null;
  }) => number;
  retry: (jobId: number) => void;
  sendNow: (videoId: number) => void;
};

const Ctx = createContext<Api | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(SEED);
  const ids = useRef({ account: 10, video: 10, job: 20 });

  // A fake worker: every tick, each unfinished job that isn't scheduled moves one step.
  useEffect(() => {
    const timer = setInterval(() => {
      setState((s) => {
        let changed = false;
        const jobs = s.jobs.map((j) => {
          const video = s.videos.find((v) => v.id === j.video_id);
          const next = NEXT[j.status];
          if (!next || !video || isScheduled(video)) return j;
          // Stagger platforms so they don't all move in lockstep.
          if (Math.random() < 0.35) return j;
          changed = true;
          return { ...j, status: next, attempts: j.status === "pending" ? j.attempts + 1 : j.attempts, remote_id: next === "done" ? "demo" : null };
        });
        return changed ? { ...s, jobs } : s;
      });
    }, 1200);
    return () => clearInterval(timer);
  }, []);

  const api: Api = {
    ...state,
    createAccount(name) {
      const id = ++ids.current.account;
      setState((s) => ({ ...s, accounts: [...s.accounts, { id, name }] }));
      return id;
    },
    deleteAccount(id) {
      setState((s) => {
        const videoIds = new Set(s.videos.filter((v) => v.account_id === id).map((v) => v.id));
        return {
          accounts: s.accounts.filter((a) => a.id !== id),
          connections: s.connections.filter((c) => c.account_id !== id),
          videos: s.videos.filter((v) => v.account_id !== id),
          jobs: s.jobs.filter((j) => !videoIds.has(j.video_id)),
        };
      });
    },
    send({ accountId, title, description, durationSec, previewUrl, targets, scheduledAt }) {
      const id = ++ids.current.video;
      const video: Video = {
        id,
        account_id: accountId,
        title,
        description: description || null,
        duration_sec: durationSec ? Math.round(durationSec) : null,
        preview_url: previewUrl,
        scheduled_at: scheduledAt,
        created_at: toDbDate(new Date()),
      };
      const jobs: Job[] = targets.map((c) => ({
        id: ++ids.current.job,
        video_id: id,
        target_connection_id: c,
        status: "pending",
        attempts: 0,
        error: null,
        remote_id: null,
      }));
      setState((s) => ({ ...s, videos: [...s.videos, video], jobs: [...s.jobs, ...jobs] }));
      return id;
    },
    retry(jobId) {
      setState((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === jobId ? { ...j, status: "pending", error: null } : j)) }));
    },
    sendNow(videoId) {
      setState((s) => ({ ...s, videos: s.videos.map((v) => (v.id === videoId ? { ...v, scheduled_at: null } : v)) }));
    },
  };

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const api = useContext(Ctx);
  if (!api) throw new Error("useStore outside StoreProvider");
  return api;
}

"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import NotFound from "@/app/not-found";
import { DEFAULT_SKY_VIEW, ThaneSkyChart } from "@/components/root/hero/ThaneSkyPanorama";
import { constellationLines } from "@/lib/constellationLines";
import { getThaneSky } from "@/lib/skyCatalog";
import axiosInstance from "@/services/axios";
import { getThaneDate } from "@/store/sky";
import { useUserStore } from "@/store/user";

const nightTime = "21:00";
const timeInThane = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const seasons = [{ name: "Spring", date: "03-21" }, { name: "Summer", date: "06-21" },
  { name: "Autumn", date: "09-22" }, { name: "Winter", date: "12-21" }];
const panel = "border border-sky-950/15 dark:border-sky-100/15 bg-white/60 dark:bg-[#070d20]/65";
const panelTitle = "font-display text-xs uppercase tracking-[.2em] text-slate-600 dark:text-slate-300";
const field = "mt-2 block w-full min-w-0 border border-slate-500/40 bg-transparent px-3 py-2 text-sm dark:[color-scheme:dark]";
const button = "cursor-target border border-slate-500/40 px-3 py-2 text-sm hover:border-sky-500 focus-visible:outline-2 focus-visible:outline-sky-500";

function FeaturedSkyForm() {
  const [editedDate, setEditedDate] = useState<string | null>(null);
  const [savedDate, setSavedDate] = useState<string | null>(null);
  const [view, setView] = useState(DEFAULT_SKY_VIEW);
  const [previewMode, setPreviewMode] = useState<"fixed" | "live">("fixed");
  const [clock, setClock] = useState<Date | null>(null);
  const [time, setTime] = useState(nightTime);
  const [showLines, setShowLines] = useState(true);
  const [showNames, setShowNames] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const updateClock = () => setClock(new Date());
    updateClock();
    const timer = window.setInterval(updateClock, 15_000);
    const request = new AbortController();
    axiosInstance.get<{ date: string | null }>("/hero-sky", { signal: request.signal, timeout: 10_000 })
      .then(({ data }) => {
        setSavedDate(data.date);
      })
      .catch(() => {
        if (request.signal.aborted) return;
        setFailedToLoad(true);
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, []);

  const today = clock ? getThaneDate(clock) : "";
  const date = editedDate ?? savedDate ?? today;
  const previewDate = previewMode === "live" ? today : date || today;
  const previewTime = previewMode === "live" && clock ? timeInThane.format(clock) : time || nightTime;
  const previewMinutes = Number(previewTime.slice(0, 2)) * 60 + Number(previewTime.slice(3));
  const visible = useMemo(() => {
    const points = new Map(getThaneSky(previewDate, previewTime).map((point) => [point.id, point]));
    return constellationLines.flatMap(({ name, chains }) => {
      const stars = [...new Set(chains.flat())].flatMap((hr) => {
        const point = points.get(`HR ${hr}`);
        return point && point.altitude >= 4 ? [point] : [];
      });
      if (stars.length < 2) return [];
      const highest = stars.reduce((a, b) => a.altitude > b.altitude ? a : b);
      return [{ name, altitude: Math.round(highest.altitude), direction: directions[Math.round(highest.azimuth / 45) % 8] }];
    }).sort((a, b) => b.altitude - a.altitude);
  }, [previewDate, previewTime]);

  async function save(nextDate: string | null) {
    setSaving(true);
    setMessage("");
    try {
      const { data } = await axiosInstance.put<{ date: string | null }>("/hero-sky", { date: nextDate }, { timeout: 10_000 });
      setSavedDate(data.date);
      setEditedDate(null);
      setFailedToLoad(false);
      setMessage(data.date ? "Featured date saved." : "Featured date removed.");
    } catch {
      setMessage(nextDate ? "Could not publish the featured date. Try again when the server is available." : "Could not remove the featured date. Try again when the server is available.");
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date || loading || saving) return;
    void save(date);
  }

  return (
    <main className="mx-auto w-full max-w-[1380px] px-4 pb-20 pt-28 sm:px-8 lg:pt-32">
      <header className="mb-8 border-b border-slate-500/25 pb-6">
        <h1 className="font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">Featured Night Sky</h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Preview the sky over Thane and choose the featured date for the homepage.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <section className="border border-slate-500/35 bg-[#040919] text-slate-100" aria-label="Sky preview">
            <div className="flex justify-between gap-3 border-b border-white/15 px-4 py-3">
              <h2 className="font-display text-xs uppercase tracking-widest">Thane sky preview</h2>
              <button type="button" onClick={() => setView(DEFAULT_SKY_VIEW)} className="cursor-target text-xs text-sky-300 hover:underline">Reset view</button>
            </div>
            <div className="relative h-[310px] bg-[radial-gradient(ellipse_at_top,#101d3b,transparent_70%),linear-gradient(to_right,#8fcaff12_1px,transparent_1px),linear-gradient(to_bottom,#8fcaff12_1px,transparent_1px)] bg-[size:auto,48px_48px,48px_48px] sm:h-[450px]">
              <ThaneSkyChart date={previewDate} time={previewTime} view={view} setView={setView}
                showLines={showLines} showNames={showNames} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-t border-white/15 px-4 py-3 font-mono text-xs text-slate-300">
              <span>{previewDate || "Thane"} · {previewTime} IST</span>
              <span>{directions[Math.round(view.heading / 45) % 8]} · {Math.round(view.heading) % 360}° az · {Math.round(view.elevation)}° alt</span>
            </div>
          </section>
          <section className={`${panel} p-4 sm:p-5`}>
            <h2 className={panelTitle}>Constellations above Thane ({visible.length})</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {visible.map(({ name, altitude, direction }) => (
                <li key={name} className="border border-slate-500/30 px-2 py-1 text-xs">
                  {name} <span className="text-slate-600 dark:text-slate-400">· {direction} {altitude}°</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="grid min-w-0 gap-5">
          <form className={`${panel} p-4 sm:p-5`} onSubmit={submit}>
            <h2 className={panelTitle}>Sky preview controls</h2>
            <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Preview sky mode">
              {(["fixed", "live"] as const).map((mode) => (
                <button key={mode} type="button" className={`${button} aria-pressed:border-sky-500 aria-pressed:bg-sky-400/15`}
                  aria-pressed={previewMode === mode} onClick={() => setPreviewMode(mode)}>
                  {mode === "fixed" ? "Fixed date & time" : "Live Thane sky"}
                </button>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <label className="min-w-0 text-xs" htmlFor="featured-sky-date">Featured date
                <input id="featured-sky-date" type="date" value={date} min="0001-01-01" max="9999-12-31"
                  required disabled={saving}
                  onChange={(event) => { setEditedDate(event.target.value); setPreviewMode("fixed"); }} className={field} />
              </label>
              <label className="min-w-0 text-xs">Preview time (IST)
                <input type="time" value={previewTime} disabled={previewMode === "live"}
                  onChange={(event) => setTime(event.target.value)} className={field} />
              </label>
            </div>
            <label className="mt-5 block text-xs">
              <span className="flex justify-between"><span>Scrub preview time</span><span>{previewTime}</span></span>
              <input type="range" min="0" max="1439" value={previewMinutes} disabled={previewMode === "live"}
                className="mt-2 w-full accent-sky-500"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setTime(`${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`);
                }} />
            </label>
            <div className="mt-2 flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
              <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:59</span>
            </div>
            <button type="button" className="cursor-target mt-3 text-xs underline underline-offset-4"
              onClick={() => { setTime(nightTime); setPreviewMode("fixed"); }}>Preview at 21:00 IST</button>
            <div className="mt-5 border-t border-slate-500/25 pt-4">
              <p className={panelTitle}>Homepage featured date</p>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                {loading ? "Checking the published date…" : failedToLoad ? "Could not load the published date. You can still preview any date." : savedDate ? `Published for ${savedDate} at 21:00 IST.` : "No featured date is published."} The preview time and overlays apply here only.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="submit" disabled={!date || loading || saving}
                  className={`${button} bg-sky-700 font-semibold text-white disabled:opacity-45`}>Save date</button>
                <button type="button" disabled={!savedDate || saving || loading}
                  onClick={() => void save(null)} className={`${button} disabled:opacity-45`}>Remove featured date</button>
              </div>
              {(loading || saving || message) && (
                <p className="mt-2 text-xs" role="status">{loading ? "Loading…" : saving ? "Saving…" : message}</p>
              )}
            </div>
          </form>
          <section className={`${panel} p-4 sm:p-5`}>
            <h2 className={panelTitle}>Constellation overlays</h2>
            <label className="mt-3 flex justify-between gap-3 text-sm">Show constellation lines
              <input type="checkbox" checked={showLines} onChange={(event) => setShowLines(event.target.checked)} className="accent-sky-500" />
            </label>
            <label className="mt-3 flex justify-between gap-3 text-sm">Show constellation names
              <input type="checkbox" checked={showNames} onChange={(event) => setShowNames(event.target.checked)} className="accent-sky-500" />
            </label>
          </section>
          <section className={`${panel} p-4 sm:p-5`}>
            <h2 className={panelTitle}>Seasonal presets</h2>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {seasons.map((season) => (
                <button key={season.name} type="button" className={button} disabled={!today || saving}
                  onClick={() => { setEditedDate(`${(date || today).slice(0, 4)}-${season.date}`); setTime(nightTime); setPreviewMode("fixed"); }}>
                  {season.name}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

export default function FeaturedSkyPage() {
  const isAdmin = useUserStore((state) => state.user?.role === "ADMIN");
  return isAdmin ? <FeaturedSkyForm /> : <NotFound />;
}

import type { Overview, OverviewItem, Trends } from "./types";

/** "Good evening." by the user's local time. The greeting is built locally and never sent to the model. */
export function greeting(now: Date) {
  const h = now.getHours();
  return h < 5 ? "Hi." : h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
}

export function verdictTone(verdict: Overview["verdict"]): "ok" | "warning" | "critical" {
  return verdict === "good" ? "ok" : verdict === "problem" ? "critical" : "warning";
}

/** Status chips: what is playing, then CPU, GPU and RAM. Missing readings are left out, never guessed. */
export function statusChips(o: Pick<Overview, "now" | "playing">): { text: string; playing?: boolean }[] {
  const chips: { text: string; playing?: boolean }[] = [];
  if (o.playing)
    chips.push({
      text: `Playing ${o.playing.application}${o.playing.fps !== null ? ` · ${Math.round(o.playing.fps)} FPS` : ""}`,
      playing: true,
    });
  const n = o.now;
  if (!n) return chips;
  const pair = (name: string, temp: number | null, load: number | null) => {
    const parts = [temp !== null ? `${Math.round(temp)} °C` : null, load !== null ? `${Math.round(load)}%` : null].filter(Boolean);
    if (parts.length) chips.push({ text: `${name} ${parts.join(" · ")}` });
  };
  pair("CPU", n.cpuTemp, n.cpuLoad);
  pair("GPU", n.gpuTemp, n.gpuLoad);
  if (n.memoryPercent !== null) chips.push({ text: `RAM ${Math.round(n.memoryPercent)}%` });
  return chips;
}

/** The small label above an item: "● LIVE NOW", "Health check", "Trend", with "· ended" when it stopped. */
export function sourceLabel(item: Pick<OverviewItem, "source" | "active">) {
  if (item.source === "live" && item.active) return { text: "● LIVE NOW", live: true };
  const base = item.source === "live" ? "Live" : item.source === "health" ? "Health check" : item.source === "trend" ? "Trend" : item.source;
  return { text: `${base}${item.active ? "" : " · ended"}`, live: false };
}

const TREND_LABELS: Record<string, string> = {
  gpu_temp_load: "GPU under load (°C)",
  cpu_temp_load: "CPU under load (°C)",
  gpu_temp_idle: "GPU idle (°C)",
  cpu_temp_idle: "CPU idle (°C)",
};

/** Series for the Trends card: temperatures under load and free space per drive, in day order. */
export function trendSeries(t: Trends): { key: string; label: string; values: (number | null)[]; last: number | null }[] {
  const days = [...t.history].sort((a, b) => a.day.localeCompare(b.day));
  const keys = Array.from(new Set(days.flatMap((h) => Object.keys(h.values))))
    .filter((k) => k.endsWith("_load") || k.startsWith("drive_free_gb:"))
    .sort();
  return keys.map((key) => {
    const values = days.map((h) => h.values[key] ?? null);
    const last = [...values].reverse().find((v) => v !== null) ?? null;
    const label = key.startsWith("drive_free_gb:") ? `Free space on ${key.slice("drive_free_gb:".length)} (GB)` : TREND_LABELS[key] ?? key;
    return { key, label, values, last };
  });
}

/** SVG polyline points for a sparkline of the given size; gaps (null) are skipped. */
export function sparklinePoints(values: (number | null)[], width: number, height: number): string {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return "";
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values
    .map((v, i) => (v === null ? null : `${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`))
    .filter(Boolean)
    .join(" ");
}

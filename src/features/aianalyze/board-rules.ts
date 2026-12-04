/** Pure helpers for the "inside your PC" board (design from Lovable). No React, no fetching. */
import type { Cooling, CoolingFan, Live, MemoryModule, OverviewItem } from "./types";

export type PartId = "cpu" | "gpu" | "ram" | "drives" | "cooling" | "windows";
export const PARTS: PartId[] = ["cpu", "cooling", "ram", "gpu", "drives", "windows"];
export const PART_NAMES: Record<PartId, string> = {
  cpu: "Processor",
  gpu: "Graphics card",
  ram: "Memory",
  drives: "Drives",
  cooling: "Cooling",
  windows: "Windows",
};
export const PART_QUESTIONS: Record<PartId, string> = {
  cpu: "Is my processor OK?",
  gpu: "Is my graphics card OK?",
  ram: "Is my memory set up well?",
  drives: "Are my drives OK, and do I have enough space?",
  cooling: "Is my PC cooling working well?",
  windows: "Is Windows running well on this PC?",
};

/** `#/part/gpu` → "gpu"; anything else → null. */
export function partFromHash(segment: string | undefined): PartId | null {
  return PARTS.includes(segment as PartId) ? (segment as PartId) : null;
}

const startsWithAny = (id: string, prefixes: string[]) => prefixes.some((p) => id === p || id.startsWith(`${p}-`));

/** Which part an overview item or health check belongs to. Matches by prefix; unknown ids go to Windows. */
export function partFor(item: { id: string }): PartId {
  const id = item.id.toLowerCase();
  if (startsWithAny(id, ["cpu-hot", "cpu-busy", "temp-rise-cpu", "cpu-hogs"])) return "cpu";
  if (startsWithAny(id, ["gpu-hot", "gpu-throttle", "gpu-busy", "temp-rise-gpu", "display-driver", "fps-drop", "fps-decline"])) return "gpu";
  if (startsWithAny(id, ["memory-full", "memory"])) return "ram";
  if (startsWithAny(id, ["disk-space", "disk-health", "drive-filling"])) return "drives";
  return "windows";
}

/** Drive letter for drive items such as "drive-filling-c" → "C:"; null means all drives. */
export function driveFor(item: { id: string }): string | null {
  if (partFor(item) !== "drives") return null;
  const m = /-([a-z])$/i.exec(item.id);
  return m?.[1] ? `${m[1].toUpperCase()}:` : null;
}

/** Items about the running game, shown first in game mode. */
export const isGameItem = (item: { id: string }) => startsWithAny(item.id.toLowerCase(), ["fps-drop", "fps-decline"]);

/** Parts a chat tool step is about. "*" = the whole board, "markers" = every part with a marker. */
export function partForTool(name: string | undefined): PartId[] | "*" | "markers" {
  switch (name) {
    case "get_sensor_history":
    case "get_live_status":
      return ["cpu", "gpu"];
    case "get_health_checks":
    case "search_event_log":
      return ["windows"];
    case "get_system_info":
      return "*";
    case "list_sessions":
    case "get_session_details":
      return ["gpu"];
    case "get_issues_and_trends":
      return "markers";
    default:
      return [];
  }
}

/** Markers on the board: active items only, grouped by part. Ended items live in the part panel. */
export function markersByPart(items: OverviewItem[]): Partial<Record<PartId, OverviewItem[]>> {
  const out: Partial<Record<PartId, OverviewItem[]>> = {};
  for (const i of items) if (i.active) (out[partFor(i)] ??= []).push(i);
  return out;
}

export type Tone = "ok" | "info" | "warning" | "critical";
export const toneOf = (severity: OverviewItem["severity"]): Tone =>
  severity === "Critical" ? "critical" : severity === "Warning" ? "warning" : severity === "Info" ? "info" : "ok";
const ORDER: Tone[] = ["ok", "info", "warning", "critical"];
export const worstTone = (tones: Tone[]): Tone => tones.reduce<Tone>((w, t) => (ORDER.indexOf(t) > ORDER.indexOf(w) ? t : w), "ok");
export const TONE_LABEL: Record<Tone, string> = { ok: "OK", info: "Tip", warning: "Warning", critical: "Critical" };

/**
 * Seconds per turn for a fan: 100 % = 2 turns per second, never faster. With no percent, RPM drives it
 * (3000 RPM or more = top speed). 0 RPM or 0 % stands still, and so does a fan with neither reading.
 */
export function fanSecondsPerTurn(fan: Pick<CoolingFan, "rpm" | "percent">): number | null {
  if (fan.rpm === 0 || fan.percent === 0) return null;
  const turnsPerSecond =
    fan.percent !== null ? Math.min(2, (2 * fan.percent) / 100) : fan.rpm !== null ? Math.min(2, (2 * fan.rpm) / 3000) : 0;
  if (turnsPerSecond <= 0) return null;
  return Math.round((1 / turnsPerSecond) * 100) / 100;
}

export type Heat = "none" | "cool" | "warm" | "hot" | "critical";
/** Temperature band: amber from `warnAt`, red from `critAt`; a missing reading is "none" (grey), never 0. */
export function heat(temp: number | null | undefined, warnAt: number, critAt: number): Heat {
  if (temp === null || temp === undefined) return "none";
  if (temp >= critAt) return "critical";
  if (temp >= warnAt) return "hot";
  if (temp >= warnAt - 20) return "warm";
  return "cool";
}
export const cpuHeat = (t: number | null | undefined) => heat(t, 85, 95);
export const gpuHeat = (t: number | null | undefined) => heat(t, 83, 93);

/** A laptop has a "battery" health check. Until the health report loads, guess from unknown cooling and no system fans. */
export function isLaptop(
  checks: { id: string }[] | undefined,
  cooling: Pick<Cooling, "coolingType" | "systemFans"> | null | undefined,
): boolean {
  if (checks) return checks.some((c) => c.id === "battery");
  return cooling?.coolingType === "Unknown" && cooling.systemFans.length === 0;
}

/** Drawn graphics card length: short for 1 fan, mid for 2, full for 3 or more (or unknown). */
export const gpuCardWidth = (fanCount: number | undefined) => (fanCount === 1 ? 360 : fanCount === 2 ? 480 : 610);

/** Case fans are the system fans that are not the CPU fan. */
export const caseFans = (fans: CoolingFan[]) => fans.filter((f) => !/cpu/i.test(f.name));
export const cpuFans = (fans: CoolingFan[]) => fans.filter((f) => /cpu/i.test(f.name));

/** Index of a stick's channel among the channels in use (for a shared edge color); null when unknown. */
export function channelIndex(module: MemoryModule, modules: MemoryModule[]): number | null {
  if (module.channel === null) return null;
  const channels = [...new Set(modules.map((m) => m.channel).filter((c): c is string => c !== null))];
  return channels.indexOf(module.channel);
}

/** Light-pulse period (s) along traces for a load %, slower when idle; null = no reading, no pulse. */
export function tracePulseSeconds(load: number | null | undefined): number | null {
  if (load === null || load === undefined) return null;
  const l = Math.max(0, Math.min(100, load));
  return Math.round((6 - (l / 100) * 4.8) * 10) / 10;
}

/** Liquid flow period (s) from pump RPM; null = no flow drawn. */
export function pumpFlowSeconds(rpm: number | null | undefined): number | null {
  if (rpm === null || rpm === undefined || rpm <= 0) return null;
  return Math.max(0.4, Math.round((3000 / rpm) * 10) / 10);
}

/** The newest non-null value of a /api/live metric such as "CPU °C". */
export function lastMetric(live: Live | null | undefined, key: string): number | null {
  const points = live?.points ?? [];
  for (let i = points.length - 1; i >= 0; i--) {
    const v = points[i]?.m[key];
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

/** Warnings and critical items still happening, for the verdict line. */
export function problemCount(items: OverviewItem[]) {
  return items.filter((i) => i.active && (i.severity === "Warning" || i.severity === "Critical")).length;
}

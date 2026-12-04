import { describe, expect, it } from "vitest";
import { greeting, sourceLabel, sparklinePoints, statusChips, trendSeries, verdictTone } from "./assistant-rules";
import { parseSseEvent } from "./rules";
import samples from "./ui-fixtures.json";
import type { Overview, Trends } from "./types";

describe("Assistant home", () => {
  it("greets by local time", () => {
    expect(greeting(new Date(2026, 11, 4, 9))).toBe("Good morning.");
    expect(greeting(new Date(2026, 11, 4, 14))).toBe("Good afternoon.");
    expect(greeting(new Date(2026, 11, 4, 21))).toBe("Good evening.");
    expect(greeting(new Date(2026, 11, 4, 2))).toBe("Hi.");
  });
  it("maps the verdict to a tone", () => {
    expect(verdictTone("good")).toBe("ok");
    expect(verdictTone("attention")).toBe("warning");
    expect(verdictTone("problem")).toBe("critical");
  });
  it("builds status chips from the sample overview and skips missing readings", () => {
    const o = samples["/api/assistant/overview"] as unknown as Overview;
    expect(statusChips(o).map((c) => c.text)).toEqual(["Playing cyberpunk2077.exe · 58 FPS", "CPU 71 °C · 64%", "GPU 79 °C · 98%", "RAM 72%"]);
    expect(statusChips({ playing: null, now: { cpuTemp: null, cpuLoad: 12, gpuTemp: null, gpuLoad: null, memoryPercent: null } }).map((c) => c.text)).toEqual(["CPU 12%"]);
    expect(statusChips({ playing: null, now: null })).toEqual([]);
  });
  it("labels live, ended, health and trend items", () => {
    expect(sourceLabel({ source: "live", active: true })).toEqual({ text: "● LIVE NOW", live: true });
    expect(sourceLabel({ source: "live", active: false }).text).toBe("Live · ended");
    expect(sourceLabel({ source: "health", active: true }).text).toBe("Health check");
    expect(sourceLabel({ source: "trend", active: true }).text).toBe("Trend");
  });
  it("turns trend history into load-temperature and free-space series in day order", () => {
    const t = samples["/api/trends"] as unknown as Trends;
    const series = trendSeries(t);
    expect(series.map((s) => s.label)).toEqual(["CPU under load (°C)", "Free space on C: (GB)", "GPU under load (°C)"]);
    const gpu = series.find((s) => s.key === "gpu_temp_load")!;
    expect(gpu.values.length).toBe(t.history.length);
    expect(gpu.last).toBe(gpu.values.at(-1));
  });
  it("draws sparklines only with two or more readings", () => {
    expect(sparklinePoints([5], 100, 20)).toBe("");
    expect(sparklinePoints([0, null, 10], 100, 20)).toBe("0.0,18.0 100.0,2.0");
  });
  it("parses tool steps from the chat stream", () => {
    expect(parseSseEvent('data: {"tool":{"name":"search_event_log","label":"Searching"}}')).toEqual({ tool: { name: "search_event_log", label: "Searching" } });
    expect(parseSseEvent("data: not json")).toBeNull();
  });
});

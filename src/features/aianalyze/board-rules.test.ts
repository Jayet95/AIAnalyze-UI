import { describe, expect, it } from "vitest";
import {
  channelIndex,
  cpuHeat,
  driveFor,
  fanSecondsPerTurn,
  gpuCardWidth,
  gpuHeat,
  isLaptop,
  lastMetric,
  markersByPart,
  partFor,
  partForTool,
  partFromHash,
  pumpFlowSeconds,
  toneOf,
  worstTone,
} from "./board-rules";
import samples from "./ui-fixtures.json";
import type { MemoryModule, Overview } from "./types";

describe("partFor", () => {
  it.each([
    ["cpu-hot", "cpu"],
    ["temp-rise-cpu", "cpu"],
    ["cpu-hogs", "cpu"],
    ["gpu-throttle", "gpu"],
    ["display-driver", "gpu"],
    ["fps-drop", "gpu"],
    ["fps-decline-cyberpunk2077.exe", "gpu"],
    ["memory-full", "ram"],
    ["memory-config", "ram"],
    ["disk-space", "drives"],
    ["drive-filling-c", "drives"],
    ["battery", "windows"],
    ["crashes-rising-app_crashes", "windows"],
    ["updates", "windows"],
    ["something-new", "windows"],
  ])("%s → %s", (id, part) => expect(partFor({ id })).toBe(part));
  it("matches by prefix, not by substring", () => expect(partFor({ id: "cpuhot" })).toBe("windows"));
  it("places every sample overview item", () => {
    const o = samples["/api/assistant/overview"] as unknown as Overview;
    expect(o.items.map((i) => partFor(i))).not.toContain(undefined);
  });
});

describe("routes and drives", () => {
  it("reads the part from the hash", () => {
    expect(partFromHash("gpu")).toBe("gpu");
    expect(partFromHash("toaster")).toBeNull();
    expect(partFromHash(undefined)).toBeNull();
  });
  it("takes the drive letter from the end of the id", () => expect(driveFor({ id: "drive-filling-c" })).toBe("C:"));
  it("is null for checks about all drives", () => expect(driveFor({ id: "disk-space" })).toBeNull());
});

describe("partForTool", () => {
  it("maps assistant tools to parts", () => {
    expect(partForTool("get_live_status")).toEqual(["cpu", "gpu"]);
    expect(partForTool("search_event_log")).toEqual(["windows"]);
    expect(partForTool("get_system_info")).toBe("*");
    expect(partForTool("get_session_details")).toEqual(["gpu"]);
    expect(partForTool("get_issues_and_trends")).toBe("markers");
    expect(partForTool(undefined)).toEqual([]);
  });
});

describe("markers and tones", () => {
  const base = { source: "live", severity: "Warning" as const, title: "", detail: "", sinceUtc: null, question: "" };
  it("puts only active items on the board", () => {
    const m = markersByPart([{ ...base, id: "fps-drop", active: true }, { ...base, id: "memory-full", active: false }]);
    expect(m.gpu?.length).toBe(1);
    expect(m.ram).toBeUndefined();
  });
  it("picks the worst tone", () => {
    expect(worstTone([toneOf("Info"), toneOf("Critical"), toneOf("Warning")])).toBe("critical");
    expect(worstTone([])).toBe("ok");
    expect(toneOf(null)).toBe("ok");
  });
});

describe("fans and pumps", () => {
  it("stands still at 0 % or 0 RPM and turns twice a second at 100 %", () => {
    expect(fanSecondsPerTurn({ rpm: 0, percent: 50 })).toBeNull();
    expect(fanSecondsPerTurn({ rpm: 900, percent: 0 })).toBeNull();
    expect(fanSecondsPerTurn({ rpm: 2700, percent: 100 })).toBe(0.5);
    expect(fanSecondsPerTurn({ rpm: 1400, percent: 50 })).toBe(1);
  });
  it("uses RPM when there is no percent, and stays still with neither", () => {
    expect(fanSecondsPerTurn({ rpm: 3000, percent: null })).toBe(0.5);
    expect(fanSecondsPerTurn({ rpm: 6000, percent: null })).toBe(0.5);
    expect(fanSecondsPerTurn({ rpm: 1500, percent: null })).toBe(1);
    expect(fanSecondsPerTurn({ rpm: null, percent: null })).toBeNull();
    expect(fanSecondsPerTurn({ rpm: null, percent: 50 })).toBe(1);
  });
  it("draws liquid flow only for a running pump", () => {
    expect(pumpFlowSeconds(2700)).toBe(1.1);
    expect(pumpFlowSeconds(0)).toBeNull();
    expect(pumpFlowSeconds(null)).toBeNull();
  });
});

describe("laptop", () => {
  const unknown = { coolingType: "Unknown" as const, systemFans: [] };
  it("comes from the battery check, and is guessed only before the health report", () => {
    expect(isLaptop([{ id: "battery" }], { coolingType: "Air", systemFans: [{ name: "SYS", rpm: 900, percent: 40 }] })).toBe(true);
    expect(isLaptop([{ id: "disk-space" }], unknown)).toBe(false);
    expect(isLaptop(undefined, unknown)).toBe(true);
    expect(isLaptop(undefined, null)).toBe(false);
  });
});

describe("temperature tint", () => {
  it("turns amber at 85 / 83 °C and red at 95 / 93 °C", () => {
    expect(cpuHeat(84)).toBe("warm");
    expect(cpuHeat(85)).toBe("hot");
    expect(cpuHeat(95)).toBe("critical");
    expect(gpuHeat(83)).toBe("hot");
    expect(gpuHeat(93)).toBe("critical");
  });
  it("shows a missing reading as grey, not 0", () => expect(cpuHeat(null)).toBe("none"));
});

describe("drawing helpers", () => {
  it("sizes the graphics card by its fan count", () => {
    expect(gpuCardWidth(1)).toBeLessThan(gpuCardWidth(2));
    expect(gpuCardWidth(2)).toBeLessThan(gpuCardWidth(3));
    expect(gpuCardWidth(undefined)).toBe(gpuCardWidth(3));
  });
  it("groups sticks by reported channel and leaves unknown channels alone", () => {
    const stick = (slot: string, channel: string | null): MemoryModule => ({
      slot, channel, bank: null, capacityGb: 16, type: "DDR5", ratedSpeedMts: 6000, configuredSpeedMts: 4800, manufacturer: null, partNumber: null,
    });
    const sticks = [stick("DIMM_A2", "A"), stick("DIMM_B2", "B"), stick("X", null)];
    expect(sticks.map((s) => channelIndex(s, sticks))).toEqual([0, 1, null]);
  });
  it("reads the newest non-null live value", () => {
    const live = { gpu: "", points: [{ t: 1, m: { "CPU °C": 60 } }, { t: 2, m: { "CPU °C": null } }] };
    expect(lastMetric(live, "CPU °C")).toBe(60);
    expect(lastMetric(live, "GPU °C")).toBeNull();
    expect(lastMetric(null, "CPU °C")).toBeNull();
  });
});

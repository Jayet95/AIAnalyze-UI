import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Check, Info, ShieldAlert, TriangleAlert } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { memorySlots } from "../memory-rules";
import type { Cooling, CoolingFan, Live, MemorySetup, Overview, OverviewItem, Report, Specs } from "../types";
import {
  PARTS,
  PART_NAMES,
  TONE_LABEL,
  caseFans,
  channelIndex,
  cpuFans,
  cpuHeat,
  fanSecondsPerTurn,
  gpuCardWidth,
  gpuHeat,
  isLaptop,
  lastMetric,
  markersByPart,
  partForTool,
  pumpFlowSeconds,
  toneOf,
  tracePulseSeconds,
  worstTone,
  type Heat,
  type PartId,
  type Tone,
} from "../board-rules";

/** Everything the board draws. Each piece may be missing; the board then shows that part without a reading. */
export interface BoardData {
  overview: Overview | null;
  cooling: Cooling | null;
  memory: MemorySetup | null;
  specs: Specs | null;
  drives: Report["drives"] | undefined;
  checks: { id: string }[] | undefined;
  live: Live | null;
}

const W = 1000;
const H = 620;
type Box = { x: number; y: number; w: number; h: number };
export const BOX: Record<PartId, Box> = {
  cpu: { x: 395, y: 125, w: 170, h: 170 },
  cooling: { x: 40, y: 30, w: 700, h: 300 },
  ram: { x: 600, y: 105, w: 150, h: 210 },
  gpu: { x: 190, y: 355, w: 610, h: 100 },
  drives: { x: 190, y: 480, w: 610, h: 100 },
  windows: { x: 830, y: 480, w: 130, h: 70 },
};
const CHIP: Box = { x: 830, y: 370, w: 130, h: 70 };
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const HEAT_FILL: Record<Heat, string> = {
  none: "var(--part)",
  cool: "var(--cool)",
  warm: "color-mix(in oklab, var(--cool), var(--warning))",
  hot: "var(--warning)",
  critical: "var(--critical)",
};
const SEVERITY_COLOR: Record<Tone, string> = { ok: "var(--ok)", info: "var(--info)", warning: "var(--warning)", critical: "var(--critical)" };
const CHANNEL_COLORS = ["var(--primary)", "var(--chart-secondary)", "var(--ok)", "var(--warning)"];

export function ToneIcon({ tone, size = 16 }: { tone: Tone; size?: number }) {
  const Icon = tone === "critical" ? ShieldAlert : tone === "warning" ? TriangleAlert : tone === "info" ? Info : Check;
  return <Icon size={size} className={`board-tone ${tone}`} aria-hidden="true" />;
}

function FanSvg({ cx, cy, r, fan, label }: { cx: number; cy: number; r: number; fan: CoolingFan | null; label?: boolean }) {
  const seconds = fan ? fanSecondsPerTurn(fan) : null;
  const blades = Array.from({ length: 7 }, (_, i) => (
    <path
      key={i}
      transform={`rotate(${(360 / 7) * i})`}
      d={`M0 0 C ${r * 0.25} ${-r * 0.35}, ${r * 0.55} ${-r * 0.55}, ${r * 0.82} ${-r * 0.2} C ${r * 0.5} ${-r * 0.05}, ${r * 0.2} 0, 0 0Z`}
      fill="var(--part-edge)"
      opacity={fan ? 0.95 : 0.4}
    />
  ));
  const rpm = fan?.rpm ?? null;
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <circle r={r} fill="var(--pcb-deep)" stroke="var(--part-edge)" strokeWidth="2" />
      <g className={seconds ? "board-fan" : undefined} style={seconds ? ({ "--spin": `${seconds}s` } as CSSProperties) : undefined}>
        {blades}
      </g>
      <circle r={r * 0.2} fill="var(--part)" stroke="var(--part-edge)" />
      {/* RPM as text when asked, when there is no percent, or always with reduced motion (board-rm). */}
      {rpm !== null && rpm > 0 && (
        <text y={r + 14} textAnchor="middle" fontSize="11" className={cn("fill-silk font-mono", !(label || fan?.percent === null) && "board-rm")}>
          {rpm.toLocaleString()} RPM
        </text>
      )}
    </g>
  );
}

function Silk({ x, y, children, size = 12, anchor = "start", muted }: { x: number; y: number; children: ReactNode; size?: number; anchor?: "start" | "middle" | "end"; muted?: boolean }) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={size} className={cn("font-mono", muted ? "fill-muted-foreground" : "fill-silk")}>
      {children}
    </text>
  );
}

export interface BoardProps {
  data: BoardData;
  focus: PartId | null;
  onOpen: (p: PartId) => void;
  onAssistant: () => void;
  ask: (q: string) => void;
  activeTools: string[];
  assistantReady: boolean | null;
  dimmed: boolean;
  off: boolean;
  loading: boolean;
  paused: boolean;
}

/** The motherboard: this PC's real parts, moving with real readings, with problems on the part they belong to. */
export function Board({ data, focus, onOpen, onAssistant, ask, activeTools, assistantReady, dimmed, off, loading, paused }: BoardProps) {
  const { overview: o, cooling: c, memory: m, specs: s, drives, checks, live } = data;
  const markers = markersByPart(o?.items ?? []);
  const cpuT = lastMetric(live, "CPU °C") ?? o?.now?.cpuTemp ?? null;
  const cpuL = lastMetric(live, "CPU %") ?? o?.now?.cpuLoad ?? null;
  const gpuT = lastMetric(live, "GPU °C") ?? o?.now?.gpuTemp ?? null;
  const gpuL = lastMetric(live, "GPU %") ?? o?.now?.gpuLoad ?? null;
  const gpu = c?.gpus[0];
  const sys = c?.systemFans ?? [];
  const laptop = isLaptop(checks, c);
  const gw = gpuCardWidth(gpu?.fanCount);
  const refs = useRef<Partial<Record<PartId, SVGGElement | null>>>({});

  const lit = new Set<PartId>();
  for (const t of activeTools) {
    const p = partForTool(t);
    if (p === "*") PARTS.forEach((x) => lit.add(x));
    else if (p === "markers") (Object.keys(markers) as PartId[]).forEach((x) => lit.add(x));
    else p.forEach((x) => lit.add(x));
  }

  const counts = (p: PartId) => {
    const items = markers[p] ?? [];
    const warnings = items.filter((i) => i.severity === "Warning").length;
    const critical = items.filter((i) => i.severity === "Critical").length;
    return [critical && `${critical} critical`, warnings && `${warnings} warning${warnings > 1 ? "s" : ""}`].filter(Boolean).join(", ");
  };
  const reading = (v: number | null, unit: string) => (v === null ? null : `${Math.round(v)} ${unit}`);
  const memoryPercent = o?.now?.memoryPercent ?? null;
  const ariaParts: Record<PartId, (string | null | undefined)[]> = {
    cpu: [PART_NAMES.cpu, s?.cpuName, reading(cpuT, "°C") ?? "no temperature reading", reading(cpuL, "% load"), counts("cpu")],
    gpu: [PART_NAMES.gpu, gpu?.name ?? s?.gpus[0]?.name, reading(gpuT, "°C"), reading(gpuL, "% load"), counts("gpu")],
    ram: [
      PART_NAMES.ram,
      m ? `${m.usedSlots} of ${m.totalSlots ?? "unknown"} slots used, ${m.totalGb} GB` : null,
      memoryPercent !== null ? `${Math.round(memoryPercent)}% in use` : null,
      counts("ram"),
    ],
    drives: [PART_NAMES.drives, drives?.map((d) => `${d.name} ${Math.round(d.freePercent)}% free`).join(", "), counts("drives")],
    cooling: [PART_NAMES.cooling, c?.coolingType, counts("cooling")],
    windows: [PART_NAMES.windows, s?.osName, counts("windows")],
  };
  const aria = (p: PartId) => ariaParts[p].filter(Boolean).join(", ");

  const onKey = (p: PartId) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen(p);
      return;
    }
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = PARTS[(PARTS.indexOf(p) + d + PARTS.length) % PARTS.length];
    if (next) refs.current[next]?.focus();
  };

  const part = (id: PartId, children: ReactNode) => {
    const b = BOX[id];
    const worst = worstTone((markers[id] ?? []).map((i) => toneOf(i.severity)));
    const alert = worst === "warning" || worst === "critical";
    return (
      <g
        key={id}
        ref={(el) => {
          refs.current[id] = el;
        }}
        role="button"
        tabIndex={0}
        aria-label={aria(id)}
        className="board-part group cursor-pointer outline-hidden"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(id);
        }}
        onKeyDown={onKey(id)}
      >
        {children}
        <rect x={b.x - 6} y={b.y - 6} width={b.w + 12} height={b.h + 12} rx="10" fill="transparent" stroke="var(--primary)" strokeWidth="2.5" className="opacity-0 transition-opacity group-hover:opacity-40 group-focus-visible:opacity-100" />
        {alert && (
          <rect x={b.x - 4} y={b.y - 4} width={b.w + 8} height={b.h + 8} rx="9" fill="none" stroke={SEVERITY_COLOR[worst]} strokeWidth={worst === "critical" ? 3 : 2} className={worst === "critical" ? "board-alert-strong" : "board-alert"} pointerEvents="none" />
        )}
        {lit.has(id) && <rect x={b.x - 8} y={b.y - 8} width={b.w + 16} height={b.h + 16} rx="12" fill="var(--primary)" opacity="0.12" stroke="var(--primary)" className="board-alert" pointerEvents="none" />}
      </g>
    );
  };

  // Camera: zoom into the focused part.
  const camera = (() => {
    if (!focus) return "translate(0px, 0px) scale(1)";
    const b = BOX[focus];
    const k = Math.min(2.4, Math.min(W / (b.w + 80), H / (b.h + 80)));
    const { x, y } = center(b);
    return `translate(${W / 2 - x * k}px, ${H / 2 - y * k}px) scale(${k})`;
  })();

  const cpuPulse = tracePulseSeconds(cpuL);
  const gpuPulse = tracePulseSeconds(gpuL);
  const pump = c?.pumps[0];
  const pumpFlow = pumpFlowSeconds(pump?.rpm);
  const slots = m ? memorySlots(m) : [];
  const chipCenter = center(CHIP);
  const cpuFan = cpuFans(sys)[0] ?? null;
  const coolerFans: (CoolingFan | null)[] = cpuFans(sys).length ? cpuFans(sys) : [null];
  const vram = s?.gpus[0]?.vramGb;

  return (
    <div className={cn("board-frame relative overflow-hidden rounded-2xl border bg-pcb-deep", paused && "board-paused")}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={cn("block h-auto w-full transition-opacity duration-300", (dimmed || off) && "opacity-30", off && "grayscale")}
        role="group"
        aria-label="Your PC's motherboard. Use the arrow keys to move between parts and Enter to open one."
      >
        <defs>
          <pattern id="pcb-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" stroke="var(--trace)" strokeWidth="0.4" opacity="0.4" />
          </pattern>
        </defs>
        <g className="board-camera" style={{ transform: camera, transformOrigin: "0 0" }}>
          <rect x="16" y="16" width={W - 32} height={H - 32} rx="18" fill="var(--pcb)" stroke="var(--trace)" strokeWidth="2" className={loading ? "board-draw" : undefined} />
          <rect x="16" y="16" width={W - 32} height={H - 32} rx="18" fill="url(#pcb-grid)" />
          {!loading && (
            <>
              {/* Copper traces */}
              <g fill="none" stroke="var(--trace)" strokeWidth="2" strokeLinecap="round">
                {[0, 1, 2, 3, 4].map((i) => <path key={`r${i}`} d={`M565 ${150 + i * 28} H600`} />)}
                {[0, 1, 2, 3, 4, 5].map((i) => <path key={`g${i}`} d={`M${420 + i * 24} 295 V330 H${300 + i * 80} V355`} />)}
                {[0, 1, 2].map((i) => <path key={`d${i}`} d={`M${300 + i * 200} 455 V480`} />)}
                <path d="M800 405 H830 M800 515 H830 M895 440 V480" />
              </g>
              {cpuPulse !== null && (
                <g fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" className="board-trace-glow" style={{ "--pulse": `${cpuPulse}s` } as CSSProperties}>
                  {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M565 ${150 + i * 28} H600`} />)}
                </g>
              )}
              {gpuPulse !== null && (
                <g fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" className="board-trace-glow" style={{ "--pulse": `${gpuPulse}s` } as CSSProperties}>
                  {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${420 + i * 24} 295 V330 H${300 + i * 80} V355`} />)}
                </g>
              )}

              {/* Case fans */}
              {!laptop && (
                <g aria-hidden="true">
                  {caseFans(sys).slice(0, 4).map((f, i) => (
                    <FanSvg key={`${f.name}-${i}`} cx={100} cy={120 + i * 118} r={44} fan={f} label />
                  ))}
                  {caseFans(sys).length > 4 && (
                    <Silk x={100} y={590} anchor="middle" size={11} muted>
                      +{caseFans(sys).length - 4} more fans
                    </Silk>
                  )}
                  {caseFans(sys).length === 0 && c && (
                    <Silk x={60} y={120} size={11} muted>
                      No case fans reported
                    </Silk>
                  )}
                </g>
              )}

              {part(
                "cooling",
                <g>
                  {c?.coolingType === "Liquid" ? (
                    <>
                      <rect x="300" y="34" width="400" height="58" rx="8" fill="var(--part)" stroke="var(--part-edge)" />
                      {coolerFans.slice(0, 3).map((f, i, arr) => (
                        <FanSvg key={i} cx={300 + (400 / (arr.length + 1)) * (i + 1)} cy={63} r={24} fan={f} />
                      ))}
                      <path d="M440 92 C 440 110, 450 130, 455 150" fill="none" stroke="var(--part-edge)" strokeWidth="9" strokeLinecap="round" />
                      <path d="M520 92 C 520 110, 510 130, 505 150" fill="none" stroke="var(--part-edge)" strokeWidth="9" strokeLinecap="round" />
                      {pumpFlow !== null && (
                        <g fill="none" stroke="var(--cool)" strokeWidth="3" strokeDasharray="6 6" className="board-flow" style={{ "--flow": `${pumpFlow}s` } as CSSProperties}>
                          <path d="M440 92 C 440 110, 450 130, 455 150" />
                          <path d="M505 150 C 510 130, 520 110, 520 92" />
                        </g>
                      )}
                      <Silk x={710} y={56} size={11}>
                        RADIATOR
                      </Silk>
                      {pump && pump.rpm !== null && (
                        <Silk x={710} y={72} size={11} muted>
                          pump {pump.rpm.toLocaleString()} RPM
                        </Silk>
                      )}
                    </>
                  ) : c?.coolingType === "Air" ? (
                    <Silk x={480} y={110} anchor="middle" size={11}>
                      AIR COOLER
                    </Silk>
                  ) : (
                    <Silk x={480} y={110} anchor="middle" size={11} muted>
                      {c ? "cooling not detected" : ""}
                    </Silk>
                  )}
                </g>,
              )}

              {part(
                "cpu",
                <>
                  <rect x="395" y="125" width="170" height="170" rx="10" fill="var(--part)" stroke="var(--part-edge)" strokeWidth="2" />
                  <rect x="412" y="142" width="136" height="136" rx="8" fill={HEAT_FILL[cpuHeat(cpuT)]} opacity={cpuT === null ? 0.5 : 0.28} />
                  {c?.coolingType === "Liquid" ? (
                    <circle cx="480" cy="210" r="44" fill="var(--pcb-deep)" stroke="var(--part-edge)" strokeWidth="2" />
                  ) : c?.coolingType === "Air" ? (
                    <FanSvg cx={480} cy={210} r={54} fan={cpuFan} label />
                  ) : null}
                  <Silk x={480} y={205} anchor="middle" size={13}>
                    CPU
                  </Silk>
                  <Silk x={480} y={224} anchor="middle" size={13}>
                    {cpuT !== null ? `${Math.round(cpuT)} °C` : cpuL !== null ? `${Math.round(cpuL)}%` : "–"}
                  </Silk>
                  {cpuT === null && (
                    <Silk x={480} y={318} anchor="middle" size={10} muted>
                      No temperature reading: needs the PawnIO driver
                    </Silk>
                  )}
                  {s && (
                    <Silk x={480} y={140} anchor="middle" size={9}>
                      {s.cpuName.replace(/ \d+-Core Processor/, "")}
                    </Silk>
                  )}
                </>,
              )}

              {part(
                "ram",
                <>
                  {slots.map((stick, i) => {
                    const x = 605 + i * (140 / Math.max(slots.length, 1));
                    const w = Math.min(24, 140 / Math.max(slots.length, 1) - 10);
                    const channel = stick && m ? channelIndex(stick, m.modules) : null;
                    return (
                      <g key={stick ? `${stick.slot}-${i}` : `empty-${i}`}>
                        <rect
                          x={x}
                          y="110"
                          width={w}
                          height="200"
                          rx="3"
                          fill={stick ? "var(--part)" : "none"}
                          stroke={stick && channel !== null ? CHANNEL_COLORS[channel % CHANNEL_COLORS.length] : "var(--part-edge)"}
                          strokeDasharray={stick ? undefined : "4 4"}
                          strokeWidth="2"
                        />
                        {stick && memoryPercent !== null && (
                          <rect x={x + 3} y={110 + 197 - (194 * memoryPercent) / 100} width={w - 6} height={(194 * memoryPercent) / 100} rx="2" fill="var(--primary)" opacity="0.25" />
                        )}
                        {stick && (
                          <text x={x + w / 2} y={210} transform={`rotate(-90 ${x + w / 2} 210)`} textAnchor="middle" dominantBaseline="middle" fontSize="11" className="fill-silk font-mono">
                            {stick.capacityGb ?? "–"} GB {stick.type ?? ""}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <Silk x={675} y={330} anchor="middle" size={11}>
                    {m ? `RAM ${m.usedSlots}/${m.totalSlots ?? "?"}` : "RAM"}
                  </Silk>
                </>,
              )}

              {part(
                "gpu",
                <>
                  <rect x="190" y="355" width={gw} height="100" rx="10" fill="var(--part)" stroke="var(--part-edge)" strokeWidth="2" />
                  {gw < 610 && <rect x={190 + gw} y="395" width={610 - gw} height="20" rx="4" fill="none" stroke="var(--part-edge)" strokeDasharray="4 4" opacity="0.5" />}
                  <rect x="190" y="355" width={gw} height="8" rx="3" fill={HEAT_FILL[gpuHeat(gpuT)]} opacity={gpuT === null ? 0.4 : 0.9} />
                  {gpu && gpu.fanCount > 0
                    ? Array.from({ length: gpu.fanCount }).map((_, i) => (
                        <FanSvg key={i} cx={190 + 40 + ((gw - 190) / gpu.fanCount) * (i + 0.5)} cy={407} r={36} fan={gpu.zeroRpm ? null : (gpu.fans[i] ?? null)} />
                      ))
                    : null}
                  <Silk x={180 + gw} y={392} anchor="end" size={12}>
                    {gpuT !== null ? `${Math.round(gpuT)} °C` : "–"}
                  </Silk>
                  <Silk x={180 + gw} y={410} anchor="end" size={11} muted>
                    {gpuL !== null ? `${Math.round(gpuL)}% load` : ""}
                  </Silk>
                  {gpu?.zeroRpm && (
                    <Silk x={495} y={444} anchor="middle" size={10} muted>
                      Fans resting (normal when cool)
                    </Silk>
                  )}
                  {c && !gpu && (
                    <Silk x={495} y={410} anchor="middle" size={11} muted>
                      This graphics card doesn’t report its fans
                    </Silk>
                  )}
                  <Silk x={210} y={380} size={11}>
                    {gpu?.name ?? s?.gpus[0]?.name ?? "GPU"}
                    {vram ? ` · ${vram} GB` : ""}
                  </Silk>
                </>,
              )}

              {part(
                "drives",
                <>
                  {(drives ?? []).slice(0, 6).map((d, i, arr) => {
                    const w = 610 / arr.length - 16;
                    const x = 190 + i * (610 / arr.length) + 8;
                    const used = 100 - d.freePercent;
                    return (
                      <g key={d.name}>
                        <rect x={x} y="490" width={w} height="44" rx="5" fill="var(--part)" stroke="var(--part-edge)" />
                        <Silk x={x + 12} y={517} size={13}>
                          {d.name}
                        </Silk>
                        <Silk x={x + 44} y={517} size={11} muted>
                          {arr.length > 3 ? `${Math.round(d.freePercent)}%` : `${d.label ? `${d.label} · ` : ""}${Math.round(d.freePercent)}% free`}
                        </Silk>
                        <rect x={x} y="540" width={w} height="6" rx="3" fill="var(--pcb-deep)" />
                        <rect x={x} y="540" width={(w * used) / 100} height="6" rx="3" fill={d.freePercent < 10 ? "var(--warning)" : "var(--ok)"} />
                      </g>
                    );
                  })}
                  {!drives && (
                    <Silk x={495} y={520} anchor="middle" size={11} muted>
                      Drives
                    </Silk>
                  )}
                </>,
              )}

              {part(
                "windows",
                <>
                  <rect x={BOX.windows.x} y={BOX.windows.y} width={BOX.windows.w} height={BOX.windows.h} rx="8" fill="var(--part)" stroke="var(--part-edge)" />
                  <Silk x={895} y={512} anchor="middle" size={13}>
                    Windows
                  </Silk>
                  <Silk x={895} y={530} anchor="middle" size={10} muted>
                    {laptop ? "crashes · battery" : "crashes · updates"}
                  </Silk>
                </>,
              )}

              {/* Assistant chip */}
              <g
                role="button"
                tabIndex={0}
                aria-label={assistantReady === false ? "Assistant, not set up yet" : "Assistant: ask about your PC"}
                className="group cursor-pointer outline-hidden"
                onClick={(e) => {
                  e.stopPropagation();
                  onAssistant();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onAssistant();
                  }
                }}
              >
                <rect x={CHIP.x} y={CHIP.y} width={CHIP.w} height={CHIP.h} rx="10" fill="var(--pcb-deep)" stroke={assistantReady === false ? "var(--part-edge)" : "var(--primary)"} strokeWidth="2" />
                {assistantReady !== false && <rect x={CHIP.x} y={CHIP.y} width={CHIP.w} height={CHIP.h} rx="10" fill="var(--primary)" opacity="0.15" className="board-alert" style={{ animationDuration: "5s" }} />}
                <text x={chipCenter.x} y={chipCenter.y + 5} textAnchor="middle" fontSize="14" className={cn("font-mono font-semibold", assistantReady === false ? "fill-muted-foreground" : "fill-primary")}>
                  AI ASSIST
                </text>
                <rect x={CHIP.x - 6} y={CHIP.y - 6} width={CHIP.w + 12} height={CHIP.h + 12} rx="12" fill="none" stroke="var(--primary)" strokeWidth="2.5" className="opacity-0 group-focus-visible:opacity-100" />
              </g>

              {/* Light travelling from the assistant to the parts a tool step is about */}
              {[...lit].map((p) => {
                const to = center(BOX[p]);
                return (
                  <path
                    key={p}
                    d={`M${chipCenter.x} ${chipCenter.y} C ${chipCenter.x - 80} ${chipCenter.y}, ${to.x + 60} ${to.y}, ${to.x} ${to.y}`}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    className="board-travel"
                    pointerEvents="none"
                  />
                );
              })}
            </>
          )}
        </g>
      </svg>

      {!focus && !dimmed && !off && !loading &&
        (Object.entries(markers) as [PartId, OverviewItem[]][]).map(([p, items]) => <Marker key={p} box={BOX[p]} items={items} ask={ask} />)}
      {loading && <p className="absolute inset-0 grid place-items-center font-mono text-sm text-muted-foreground">Looking over your PC…</p>}
    </div>
  );
}

/** A badge on a part. Hidden from screen readers: the list under the board carries the same items as text. */
function Marker({ box, items, ask }: { box: Box; items: OverviewItem[]; ask: (q: string) => void }) {
  const worst = worstTone(items.map((i) => toneOf(i.severity)));
  const liveNow = items.some((i) => i.source === "live" && i.active);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={cn(
            "absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border-2 border-pcb-deep px-2 py-0.5 text-xs font-semibold shadow-md",
            worst === "critical" ? "bg-critical text-background" : worst === "warning" ? "bg-warning text-background" : "bg-info text-background",
          )}
          style={{ left: `${((box.x + box.w) / W) * 100}%`, top: `${(box.y / H) * 100}%` }}
        >
          {liveNow && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
          {TONE_LABEL[worst]}
          {items.length > 1 ? ` · ${items.length}` : ""}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3">
        {items.map((i) => (
          <div key={`${i.source}-${i.id}`} className="flex gap-2.5">
            <ToneIcon tone={toneOf(i.severity)} />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">{i.title}</p>
              <p className="text-xs text-muted-foreground">{i.detail}</p>
              <Button size="sm" variant="outline" className="mt-1 h-7" onClick={() => ask(i.question)}>
                Ask
              </Button>
            </div>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

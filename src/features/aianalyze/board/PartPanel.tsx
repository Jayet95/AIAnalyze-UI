import type { ReactNode } from "react";
import { ArrowLeft, LoaderCircle, MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CheckCard } from "../health";
import { CoolingPanel } from "../cooling";
import { MemoryPanel } from "../memory";
import { ChartSection } from "../charts";
import { relativeTime } from "../rules";
import type { Check, Cooling, Health, Live, MemorySetup, Overview, OverviewItem, Specs } from "../types";
import { PART_NAMES, PART_QUESTIONS, partFor, toneOf, type PartId } from "../board-rules";
import { ToneIcon } from "./Board";

export interface PanelData {
  overview: Overview | null;
  cooling: Cooling | null;
  coolingError: string;
  memory: MemorySetup | null;
  memoryError: string;
  specs: Specs | null;
  health: Health | null;
  live: Live | null;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}
function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-1 text-sm">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 break-words">{v}</dd>
    </div>
  );
}
const gb = (bytes: number) => `${Math.round(bytes / 1073741824).toLocaleString()} GB`;

/** Live items for this part (including ended ones), then its failing health checks with the usual check cards. */
function Findings({ items, checks, ask, mock }: { items: OverviewItem[]; checks: Check[]; ask: (q: string) => void; mock: boolean }) {
  const ids = new Set(items.map((i) => i.id));
  const rest = checks.filter((c) => !ids.has(c.id));
  if (!items.length && !rest.length) return <p className="text-sm text-muted-foreground">Nothing to report on this part.</p>;
  return (
    <div className="space-y-3">
      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map((i) => (
            <li key={`${i.source}-${i.id}`} className={cn("flex gap-2.5", !i.active && "opacity-60")}>
              <ToneIcon tone={toneOf(i.severity)} />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {i.source === "live" && i.active ? <span className="text-critical">● Live now</span> : i.source}
                  {!i.active && " · ended"}
                  {i.sinceUtc && ` · since ${relativeTime(i.sinceUtc, mock)}`}
                </p>
                <p className="text-sm font-medium">{i.title}</p>
                <p className="text-xs text-muted-foreground">{i.detail}</p>
                <button type="button" className="mt-1 text-xs text-primary hover:underline" onClick={() => ask(i.question)}>
                  Ask
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rest.map((c) => (
        <CheckCard key={c.id} check={c} ask={ask} />
      ))}
    </div>
  );
}

/** The zoomed-in view of one part: its details, readings and findings, reusing the existing panels. */
export function PartPanel({
  part,
  data,
  ask,
  onClose,
  mock,
  checking,
  checkNow,
}: {
  part: PartId;
  data: PanelData;
  ask: (q: string) => void;
  onClose: () => void;
  mock: boolean;
  checking: boolean;
  checkNow: () => void;
}) {
  const { overview: o, cooling: c, memory: m, specs: s, health: h, live } = data;
  const r = h?.report ?? null;
  const items = (o?.items ?? []).filter((i) => partFor(i) === part);
  // Failing checks only: passing ones stay on the Health tab.
  const checks = (r?.checks ?? []).filter((ch) => ch.severity !== null && partFor(ch) === part);
  const findings = <Findings items={items} checks={checks} ask={ask} mock={mock} />;
  const points = live?.points ?? [];
  return (
    <aside aria-label={`${PART_NAMES[part]} details`} className="board-panel flex flex-col rounded-2xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b p-4">
        <Button variant="ghost" size="sm" onClick={onClose} className="-ms-2 gap-1.5">
          <ArrowLeft size={16} aria-hidden="true" /> Back to board
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => ask(PART_QUESTIONS[part])}>
          <MessageCircle size={16} aria-hidden="true" /> Ask about this part
        </Button>
      </div>
      <div className="space-y-5 p-5">
        <h2 className="text-lg font-semibold tracking-tight">{PART_NAMES[part]}</h2>

        {part === "cpu" && (
          <>
            {s && (
              <Section title="Processor">
                <dl>
                  <Row k="Name" v={s.cpuName} />
                  <Row k="Cores" v={`${s.cpuCores} cores, ${s.cpuLogicalProcessors} threads`} />
                  <Row k="Max clock" v={`${(s.cpuMaxClockMhz / 1000).toFixed(2)} GHz`} />
                </dl>
              </Section>
            )}
            <ChartSection title="Temperature and load · last 5 minutes" points={points} series={[{ key: "CPU °C", label: "°C" }, { key: "CPU %", label: "Load %" }]} />
            {r && r.topByCpu.length > 0 && (
              <Section title="Busiest programs">
                <ul className="space-y-1 text-sm">
                  {r.topByCpu.map((p) => (
                    <li key={p.processId} className="flex justify-between gap-3">
                      <span>{p.name}</span>
                      <span className="font-mono text-muted-foreground">{Math.round(p.cpuPercent)}%</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            <Section title="What I found">{findings}</Section>
          </>
        )}

        {part === "gpu" && (
          <>
            {s?.gpus.map((g) => (
              <Section key={g.name} title="Graphics card">
                <dl>
                  <Row k="Name" v={g.name} />
                  <Row k="Video memory" v={`${g.vramGb} GB`} />
                  <Row k="Driver" v={g.driverVersion} />
                </dl>
              </Section>
            ))}
            <ChartSection title="Temperature and load · last 5 minutes" points={points} series={[{ key: "GPU °C", label: "°C" }, { key: "GPU %", label: "Load %" }]} />
            <Section title="What I found">{findings}</Section>
          </>
        )}

        {part === "ram" && (
          <>
            <MemoryPanel memory={m} error={data.memoryError} ask={ask} />
            {r && (
              <Section title="In use">
                <p className="text-sm text-muted-foreground">
                  {r.memory.usedGb.toFixed(1)} of {r.memory.totalGb.toFixed(1)} GB ({Math.round(r.memory.usedPercent)}%)
                </p>
                <ul className="space-y-1 text-sm">
                  {r.topByMemory.map((p) => (
                    <li key={p.processId} className="flex justify-between gap-3">
                      <span>{p.name}</span>
                      <span className="font-mono text-muted-foreground">{Math.round(p.memoryMb).toLocaleString()} MB</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            <Section title="What I found">{findings}</Section>
          </>
        )}

        {part === "drives" && (
          <>
            <Section title="Free space">
              {!r ? (
                <p className="text-sm text-muted-foreground">Waiting for the first health check…</p>
              ) : (
                <ul className="space-y-4">
                  {r.drives.map((d) => (
                    <li key={d.name}>
                      <div className="mb-1.5 flex justify-between gap-2 text-sm">
                        <span>
                          {d.name} {d.label}
                        </span>
                        <span className="text-muted-foreground">
                          {gb(d.freeBytes)} free of {gb(d.totalBytes)}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
                        <div className={cn("h-full rounded-full", d.freePercent < 10 ? "bg-warning" : "bg-ok")} style={{ width: `${100 - d.freePercent}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="What I found">{findings}</Section>
          </>
        )}

        {part === "cooling" && <CoolingPanel cooling={c} error={data.coolingError} gpuNames={s?.gpus.map((g) => g.name) ?? []} />}

        {part === "windows" && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" onClick={checkNow} disabled={checking}>
                {checking ? <LoaderCircle className="spin" /> : <RefreshCw />}
                {checking ? "Checking…" : "Check now"}
              </Button>
              {r && (
                <span className="text-sm text-muted-foreground">
                  Health checked {relativeTime(r.atUtc, mock)}
                </span>
              )}
            </div>
            <Section title="What I found">{findings}</Section>
            {s && (
              <Section title="This PC">
                <dl>
                  <Row k="Windows" v={`${s.osName} (build ${s.osBuild})`} />
                  <Row k="Computer" v={`${s.computerManufacturer} ${s.computerModel}`} />
                  <Row k="Motherboard" v={`${s.motherboardManufacturer} ${s.motherboardProduct}`} />
                  <Row k="BIOS" v={s.biosVersion} />
                  <Row k="Memory" v={`${s.ramTotalGb} GB`} />
                </dl>
              </Section>
            )}
            <a href="#/health" className="inline-block text-sm text-primary hover:underline">
              All health checks →
            </a>
          </>
        )}
      </div>
    </aside>
  );
}

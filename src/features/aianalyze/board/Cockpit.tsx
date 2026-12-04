import { Button } from "@/components/ui/button";
import type { Overview } from "../types";
import { cpuHeat, gpuHeat, isGameItem, type Heat } from "../board-rules";

const HEAT_TEXT: Record<Heat, string> = {
  none: "text-muted-foreground",
  cool: "text-cool",
  warm: "text-foreground",
  hot: "text-warning",
  critical: "text-critical",
};

function Gauge({ name, temp, load, heat }: { name: string; temp: number | null; load: number | null; heat: Heat }) {
  const percent = load === null ? 0 : Math.max(0, Math.min(100, load));
  return (
    <div className="rounded-xl border bg-card/80 p-4">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{name}</p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${HEAT_TEXT[heat]}`}>{temp !== null ? `${Math.round(temp)} °C` : "–"}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1 font-mono text-xs text-muted-foreground">{load !== null ? `${Math.round(load)}% load` : "no load reading"}</p>
    </div>
  );
}

/** Game mode: a light overlay with the game, FPS and CPU/GPU only, over the dimmed board. */
export function Cockpit({ o, onHide }: { o: Overview; onHide: () => void }) {
  if (!o.playing) return null;
  const p = o.playing;
  const now = o.now;
  const live = o.items.filter((i) => i.active && i.source === "live" && (i.severity === "Warning" || i.severity === "Critical"));
  const ordered = [...live.filter(isGameItem), ...live.filter((i) => !isGameItem(i))];
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6" role="region" aria-label="Game mode">
      {ordered.length > 0 && (
        <div className="w-full max-w-lg rounded-lg bg-warning/15 px-3 py-2 text-center text-sm text-warning" role="status">
          {ordered.map((i) => i.title).join(" · ")}
        </div>
      )}
      <div className="text-center">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Playing {p.application}</p>
        <p className="font-mono text-6xl font-semibold tabular-nums">
          {p.fps !== null ? Math.round(p.fps) : "–"}
          <span className="ms-2 text-lg text-muted-foreground">FPS</span>
        </p>
      </div>
      <div className="grid w-full max-w-md grid-cols-2 gap-3">
        <Gauge name="GPU" temp={now?.gpuTemp ?? null} load={now?.gpuLoad ?? null} heat={gpuHeat(now?.gpuTemp)} />
        <Gauge name="CPU" temp={now?.cpuTemp ?? null} load={now?.cpuLoad ?? null} heat={cpuHeat(now?.cpuTemp)} />
      </div>
      <Button variant="outline" size="sm" onClick={onHide}>
        Show the board
      </Button>
    </div>
  );
}

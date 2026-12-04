import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatPanel, type Chat } from "../chat";
import { TrendsCard } from "../assistant";
import { statusChips, verdictTone } from "../assistant-rules";
import { relativeTime } from "../rules";
import type { Cooling, Health, Live, MemorySetup, Overview, OverviewItem, Specs, Trends } from "../types";
import { PART_NAMES, partFor, toneOf, type PartId } from "../board-rules";
import { Board } from "./Board";
import { Cockpit } from "./Cockpit";
import { PartPanel } from "./PartPanel";

export interface BoardPC {
  overview: Overview | null;
  trends: Trends | null;
  cooling: Cooling | null;
  coolingError: string;
  memory: MemorySetup | null;
  memoryError: string;
  specs: Specs | null;
  health: Health | null;
  live: Live | null;
  mock: boolean;
  checking: boolean;
  checkNow: () => void;
}

function usePageVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

/**
 * Home: the motherboard with this PC's real parts, the zoomed part panel, game mode, the list of what the assistant
 * is watching, and the conversation docked on the right.
 */
export function BoardScreen({
  pc,
  focus,
  chat,
  ask,
  askNow,
}: {
  pc: BoardPC;
  focus: PartId | null;
  chat: Chat;
  ask: (question: string) => void;
  askNow: (question: string) => void;
}) {
  const visible = usePageVisible();
  const o = pc.overview;
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const playing = o?.playing ?? null;
  const game = playing !== null && hiddenFor !== playing.application && !focus;
  const open = (p: PartId) => {
    window.location.hash = `#/part/${p}`;
  };
  const close = () => {
    window.location.hash = "#/";
  };
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLElement && e.target.closest("textarea,[role=dialog]"))) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  const tone = o ? verdictTone(o.verdict) : "ok";
  const Icon = tone === "ok" ? ShieldCheck : tone === "critical" ? ShieldAlert : TriangleAlert;
  const focusChat = () => document.querySelector<HTMLTextAreaElement>(".assistant-docked textarea")?.focus();
  const data = {
    overview: o,
    cooling: pc.cooling,
    memory: pc.memory,
    specs: pc.specs,
    drives: pc.health?.report?.drives,
    checks: pc.health?.report?.checks,
    live: pc.live,
  };

  return (
    <div className="assistant-layout board-layout">
      <div className="assistant-side min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {o ? (
            <h1 className="flex min-w-0 items-center gap-2 text-lg font-semibold leading-snug tracking-tight">
              <Icon size={20} className={cn("shrink-0", tone === "ok" ? "text-ok" : tone === "critical" ? "text-critical" : "text-warning")} aria-hidden="true" />
              <span className="min-w-0">{o.headline}</span>
            </h1>
          ) : (
            <h1 className="text-lg font-semibold text-muted-foreground">Looking over your PC…</h1>
          )}
          {o && (
            <div className="flex flex-wrap items-center gap-2">
              {statusChips(o).map((c) => (
                <span key={c.text} className="rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs text-muted-foreground">
                  {c.text}
                </span>
              ))}
              <span className="font-mono text-xs text-muted-foreground">{pc.mock ? "Sample data" : `Updated ${relativeTime(o.atUtc)}`}</span>
            </div>
          )}
        </div>

        <div className={cn("grid gap-4", focus && "min-[1400px]:grid-cols-[minmax(0,1fr)_380px]")}>
          <div className="relative min-w-0 self-start">
            <Board
              data={data}
              focus={focus}
              onOpen={open}
              onAssistant={focusChat}
              ask={askNow}
              activeTools={chat.activeTools}
              assistantReady={chat.configured}
              dimmed={game}
              off={false}
              loading={!o}
              paused={!visible}
            />
            {game && o && <Cockpit o={o} onHide={() => setHiddenFor(playing?.application ?? null)} />}
            {focus && (
              <p className="sr-only" aria-live="polite">
                {PART_NAMES[focus]} opened. Press Escape to go back to the board.
              </p>
            )}
          </div>
          {focus && (
            <PartPanel
              part={focus}
              ask={ask}
              onClose={close}
              mock={pc.mock}
              checking={pc.checking}
              checkNow={pc.checkNow}
              data={{
                overview: o,
                cooling: pc.cooling,
                coolingError: pc.coolingError,
                memory: pc.memory,
                memoryError: pc.memoryError,
                specs: pc.specs,
                health: pc.health,
                live: pc.live,
              }}
            />
          )}
        </div>

        {o && <WatchStrip items={o.items} ask={askNow} open={open} mock={pc.mock} />}
        {pc.trends && pc.trends.history.length > 1 && <TrendsCard t={pc.trends} />}
      </div>
      <section className="assistant-docked" aria-label="Chat with the assistant">
        <div className="assistant-title">
          <span className="assistant-mark">
            <Sparkles size={20} />
          </span>
          <h2>Ask AIAnalyze</h2>
        </div>
        <ChatPanel chat={chat} mock={pc.mock} headline={o?.headline ?? null} suggestions={o?.suggestedQuestions ?? []} />
      </section>
    </div>
  );
}

const DOT: Record<string, string> = { ok: "bg-ok", info: "bg-info", warning: "bg-warning", critical: "bg-critical" };

/** Every item as text: the accessible twin of the markers on the board. */
function WatchStrip({ items, ask, open, mock }: { items: OverviewItem[]; ask: (q: string) => void; open: (p: PartId) => void; mock: boolean }) {
  return (
    <section aria-label="What I'm watching" className="rounded-2xl border bg-card">
      <h2 className="border-b px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">What I’m watching</h2>
      {items.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">Nothing to report. I’ll tell you as soon as something comes up, also while you play.</p>
      ) : (
        <ul className="divide-y">
          {items.map((i) => (
            <li key={`${i.source}-${i.id}`} className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3", !i.active && "opacity-60")}>
              <span className={cn("mt-1.5 size-2.5 rounded-full", DOT[toneOf(i.severity)])} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm">
                  <span className="sr-only">{i.severity ?? "OK"}: </span>
                  {i.source === "live" && i.active && <span className="me-1.5 font-mono text-[10px] font-semibold text-critical">● LIVE NOW</span>}
                  <span className="font-medium">{i.title}</span>
                  <button type="button" className="ms-2 font-mono text-[11px] text-muted-foreground hover:text-foreground" onClick={() => open(partFor(i))}>
                    on {PART_NAMES[partFor(i)].toLowerCase()}
                  </button>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {i.detail}
                  {!i.active && " · ended"}
                  {i.sinceUtc && ` · since ${relativeTime(i.sinceUtc, mock)}`}
                </p>
              </div>
              <Button variant="outline" size="sm" className="h-7" onClick={() => ask(i.question)}>
                Ask
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

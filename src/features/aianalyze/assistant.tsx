import { ArrowUpRight, Clock3, ShieldAlert, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatPanel, type Chat } from "./chat";
import { relativeTime } from "./rules";
import { sourceLabel, sparklinePoints, statusChips, trendSeries, verdictTone } from "./assistant-rules";
import type { Overview, OverviewItem, Trends } from "./types";

/**
 * The home screen: what the assistant sees on this PC (verdict, live issues, failing checks, potential problems)
 * on the left, and the conversation docked on the right.
 */
export function AssistantScreen({
  overview,
  trends,
  chat,
  mock,
  ask,
}: {
  overview: Overview | null;
  trends: Trends | null;
  chat: Chat;
  mock: boolean;
  ask: (question: string) => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR PC ASSISTANT</span>
          <h1>Assistant</h1>
          <p>Watching your PC, also while you play.</p>
        </div>
        {overview && (
          <span className="heading-date">
            <Clock3 size={15} />
            {mock ? "Sample data" : `Updated ${relativeTime(overview.atUtc)}`}
          </span>
        )}
      </div>
      <div className="assistant-layout">
        <div className="assistant-side">
          {overview ? (
            <>
              <StatusCard o={overview} mock={mock} />
              <Watching items={overview.items} ask={ask} mock={mock} />
            </>
          ) : (
            <section className="verdict ok">
              <p>Looking over your PC…</p>
            </section>
          )}
          {trends && trends.history.length > 1 && <TrendsCard t={trends} />}
        </div>
        <section className="assistant-docked" aria-label="Chat with the assistant">
          <div className="assistant-title">
            <span className="assistant-mark">
              <Sparkles size={20} />
            </span>
            <h2>Ask AIAnalyze</h2>
          </div>
          <ChatPanel chat={chat} mock={mock} headline={overview?.headline} suggestions={overview?.suggestedQuestions} />
        </section>
      </div>
    </>
  );
}

function StatusCard({ o, mock }: { o: Overview; mock: boolean }) {
  const tone = verdictTone(o.verdict);
  const Icon = tone === "ok" ? ShieldCheck : tone === "critical" ? ShieldAlert : TriangleAlert;
  return (
    <section className={`verdict ${tone}`}>
      <div className="verdict-top">
        <span className="verdict-icon">
          <Icon size={32} strokeWidth={1.6} />
        </span>
        <div>
          <span className="verdict-label">RIGHT NOW</span>
          <h2>{o.headline}</h2>
          <p>
            {o.healthCheckedUtc ? `Health checked ${relativeTime(o.healthCheckedUtc, mock)}` : "First health check running"}
            <span>·</span>
            watching live
          </p>
        </div>
      </div>
      <div className="assistant-chips">
        {statusChips(o).map((c) => (
          <span key={c.text} className={`assistant-chip${c.playing ? " playing" : ""}`}>
            {c.text}
          </span>
        ))}
      </div>
    </section>
  );
}

function Watching({ items, ask, mock }: { items: OverviewItem[]; ask: (q: string) => void; mock: boolean }) {
  const open = items.filter((i) => i.active && i.severity !== "Info" && i.severity !== null).length;
  return (
    <section className="check-section">
      <div className="section-heading">
        <h2>
          What I’m watching {open > 0 && <span className="count">{open}</span>}
        </h2>
        <span>{open > 0 ? "Most important first" : "All clear"}</span>
      </div>
      {items.length === 0 ? (
        <p className="assistant-empty">Nothing to report. I’ll tell you as soon as something comes up, also while you play.</p>
      ) : (
        <div className="assistant-items">
          {items.map((i) => {
            const label = sourceLabel(i);
            return (
              <article key={`${i.source}-${i.id}`} className={`assistant-item ${i.severity?.toLowerCase() || "ok"}${i.active ? "" : " ended"}`}>
                <span className="alert-dot" />
                <div>
                  <span className={`assistant-item-source${label.live ? " live" : ""}`}>
                    {label.text}
                    {i.sinceUtc ? ` · since ${relativeTime(i.sinceUtc, mock)}` : ""}
                  </span>
                  <h3>{i.title}</h3>
                  <p>{i.detail}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => ask(i.question)}>
                  Ask
                  <ArrowUpRight size={14} />
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function TrendsCard({ t }: { t: Trends }) {
  const series = trendSeries(t);
  if (series.length === 0) return null;
  return (
    <section className="check-section">
      <div className="section-heading">
        <h2>Trends</h2>
        <span>Last {t.history.length} days</span>
      </div>
      <div className="assistant-trends">
        {series.map((s) => (
          <div key={s.key} className="assistant-trend">
            <div>
              <span>{s.label}</span>
              <strong>{s.last ?? "–"}</strong>
            </div>
            <svg viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={sparklinePoints(s.values, 120, 28)} />
            </svg>
          </div>
        ))}
      </div>
    </section>
  );
}

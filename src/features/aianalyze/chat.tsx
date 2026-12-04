import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, Send, Plus, Square, ShieldCheck, ArrowUpRight, Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Markdown } from "./markdown";
import type { LocalApi } from "./api";
import type { ChatStatus, Message } from "./types";
import { FeedbackButtons, SignInLink } from "./service-preferences";
import { greeting } from "./assistant-rules";
export type ChatContext = { sessionId: number | null; question: string };
const defaultSuggestions = [
  "Is anything wrong with my PC right now?",
  "Why is my PC slow?",
  "Has my PC crashed recently, and why?",
  "Are my temperatures OK?",
  "Why did my FPS drop in the last game?",
];

/**
 * The conversation, shared by the slide-in drawer and the chat docked on the Assistant tab, so switching tabs
 * keeps the conversation and an answer that is still streaming.
 */
export function useChat(api: LocalApi, ready: boolean, refreshAccount: () => void) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [signInAvailable, setSignInAvailable] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("aianalyze-chat");
      if (raw) {
        const list: unknown = JSON.parse(raw);
        if (Array.isArray(list))
          setMessages(
            list
              .filter(
                (m): m is Message =>
                  typeof m === "object" &&
                  m !== null &&
                  "role" in m &&
                  "content" in m &&
                  (m.role === "user" || m.role === "assistant") &&
                  typeof m.content === "string",
              )
              .slice(-20),
          );
      }
    } catch {}
    setLoaded(true);
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (loaded)
      try {
        sessionStorage.setItem("aianalyze-chat", JSON.stringify(messages));
      } catch {}
  }, [messages, loaded]);
  const refreshStatus = useCallback(() => {
    if (!ready) return;
    api
      .get<ChatStatus>("/api/chat/status")
      .then((s) => {
        setConfigured(s.configured);
        setSignInAvailable(s.signInAvailable === true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Assistant unavailable"));
  }, [api, ready]);
  useEffect(() => refreshStatus(), [refreshStatus]);
  const send = useCallback(
    async (question = draft) => {
      if (!configured || streaming || !question.trim()) return;
      const next: Message[] = [
        ...messages.filter((m) => m.content.trim()).slice(-19).map(({ role, content }) => ({ role, content })),
        { role: "user", content: question.trim() },
      ];
      if (next.length > 20 || question.trim().length > 4000) {
        setError("Questions must be 1–4,000 characters.");
        return;
      }
      setMessages([...next, { role: "assistant", content: "", tools: [] }]);
      setDraft("");
      setError("");
      setStreaming(true);
      const abort = new AbortController();
      controller.current = abort;
      const patchLast = (change: (m: Message) => Message) => {
        if (!abort.signal.aborted && controller.current === abort)
          setMessages((old) => old.map((m, i) => (i === old.length - 1 ? change(m) : m)));
      };
      const finishSteps = (m: Message): Message => ({ ...m, tools: m.tools?.map((t) => ({ ...t, done: true })) });
      try {
        await api.chat(
          next,
          sessionId,
          abort.signal,
          (text) => patchLast((m) => ({ ...finishSteps(m), content: m.content + text })),
          (label, name) => patchLast((m) => ({ ...m, tools: [...(finishSteps(m).tools ?? []), { label, name, done: false }] })),
        );
        if (!abort.signal.aborted && controller.current === abort) {
          patchLast((m) => ({ ...finishSteps(m), completed: true }));
          refreshAccount();
        }
      } catch (e) {
        if (!abort.signal.aborted)
          setError(e instanceof Error ? e.message : "The answer was interrupted.");
      } finally {
        if (controller.current === abort) {
          setStreaming(false);
          controller.current = null;
        }
      }
    },
    [api, configured, draft, messages, refreshAccount, sessionId, streaming],
  );
  const stop = () => {
    controller.current?.abort();
    controller.current = null;
    setStreaming(false);
  };
  const newChat = () => {
    stop();
    setMessages([]);
    setError("");
    setDraft("");
  };
  /** Prepares a question from elsewhere in the app ("Ask about this"); the user can edit it before sending. */
  const prepare = (context: ChatContext) => {
    setSessionId(context.sessionId);
    setDraft(context.question);
    setError("");
  };
  // Tools the assistant is running right now, so the board can light up the parts they're about.
  const last = messages.at(-1);
  const activeTools = streaming && last?.role === "assistant" ? (last.tools ?? []).filter((t) => !t.done && t.name).map((t) => t.name!) : [];
  return { messages, draft, setDraft, sessionId, configured, signInAvailable, streaming, error, refreshStatus, send, stop, newChat, prepare, activeTools };
}
export type Chat = ReturnType<typeof useChat>;

/** The conversation itself: used inside the drawer and docked on the Assistant tab. */
export function ChatPanel({
  chat,
  mock,
  headline,
  suggestions,
}: {
  chat: Chat;
  mock: boolean;
  headline?: string | null;
  suggestions?: string[];
}) {
  const bottom = useRef<HTMLDivElement | null>(null);
  const { messages, configured, signInAvailable, streaming, error, draft } = chat;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);
  const questions = suggestions?.length ? suggestions : defaultSuggestions;
  return (
    <>
      <div className="chat-tools">
        <span>
          <ShieldCheck size={14} />{" "}
          {mock ? "Sample conversation" : "Measurements stay on this PC"}
        </span>
        <Button variant="ghost" size="sm" onClick={chat.newChat}>
          <Plus />
          New
        </Button>
      </div>
      <div className="chat-scroll">
        {configured === false ? (
          <div className="setup-message">
            <Sparkles />
            <h3>{signInAvailable ? "Sign in to use the assistant" : "Your assistant is almost ready"}</h3>
            {signInAvailable ? <><p>It's free during the beta.</p><SignInLink mock={mock} /><p>Advanced: use your own Anthropic API key with the installer's <code>-SetApiKey</code> option.</p></> : <p>
              The assistant needs your own Anthropic API key. Rerun the installer as Administrator
              with <code>-SetApiKey</code> and paste your key when asked. The key stays on this PC
              in a file only Windows administrators can read.
            </p>}
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <div className="assistant-mark large">
              <Sparkles />
            </div>
            {headline ? (
              <div className="chat-greeting" dir="auto">
                <strong>{greeting(new Date())}</strong> {headline} Ask me anything about this PC, or pick a question below.
              </div>
            ) : (
              <>
                <h3>A little clarity for your PC.</h3>
                <p>Ask about your PC’s health, temperatures, or a recent game.</p>
              </>
            )}
            <div className="chat-suggestions">
              {questions.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  onClick={() => void chat.send(q)}
                  disabled={!configured}
                >
                  {q}
                  <ArrowUpRight />
                </Button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => {
            const live = streaming && i === messages.length - 1;
            return (
              <div key={i} className={`chat-message ${m.role}`} dir="auto">
                <span className="message-author">{m.role === "user" ? "You" : "AIAnalyze"}</span>
                {m.tools && m.tools.length > 0 && (
                  <ul className="tool-steps" aria-label="What the assistant checked">
                    {m.tools.map((t, j) => (
                      <li key={j} className={t.done ? "done" : "running"}>
                        {t.done ? <Check size={13} aria-label="Done" /> : <LoaderCircle size={13} className="spin" aria-label="Checking" />}
                        <span dir="auto">{t.label}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Markdown text={m.content} />
                {live && <span className="stream-caret" />}
                {m.role === "assistant" && m.completed === true && <FeedbackButtons target="answer" kind="chat" />}
              </div>
            );
          })
        )}
        {error && (
          <div className="chat-error" role="alert">
            {error}
          </div>
        )}
        <div ref={bottom} />
      </div>
      <form
        className="chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void chat.send();
        }}
      >
        <textarea
          aria-label="Your question"
          dir="auto"
          placeholder={
            configured === false ? "Set up the assistant to ask a question" : "Ask about your PC…"
          }
          value={draft}
          maxLength={4000}
          disabled={!configured}
          onChange={(e) => chat.setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void chat.send();
            }
          }}
        />
        {streaming ? (
          <Button type="button" size="icon" title="Stop answer" aria-label="Stop answer" onClick={chat.stop}>
            <Square />
          </Button>
        ) : (
          <Button size="icon" aria-label="Send question" disabled={!configured || !draft.trim()}>
            <Send />
          </Button>
        )}
      </form>
      <p className="chat-disclaimer">
        AI can make mistakes. Back up important files before making changes.
      </p>
    </>
  );
}

export function ChatDrawer({
  open,
  onOpenChange,
  chat,
  mock,
  suggestions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: Chat;
  mock: boolean;
  suggestions?: string[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="assistant-drawer">
        <SheetHeader>
          <div className="assistant-title">
            <span className="assistant-mark">
              <Sparkles size={20} />
            </span>
            <SheetTitle>Ask AIAnalyze</SheetTitle>
          </div>
          <SheetDescription>
            {chat.sessionId !== null
              ? `Includes session ${chat.sessionId} in detail`
              : "Uses this PC’s measurements"}
          </SheetDescription>
        </SheetHeader>
        <ChatPanel chat={chat} mock={mock} suggestions={suggestions} />
      </SheetContent>
    </Sheet>
  );
}

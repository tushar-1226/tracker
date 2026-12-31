"use client";

import { ArrowUpRight, Bot, LoaderCircle, Mic, Send, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/mobile";
import { cn } from "@/lib/utils";
import type { ChatCard, ChatbotMode, ChatbotResponse } from "@/server/chatbot/engine";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: ChatbotMode;
  cards?: ChatCard[];
  suggestions?: string[];
  at: number;
};

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const STORAGE_PREFIX = "track:chatbot:v1:";
const CHAT_EVENT = "track:chatbot-change";
const DEFAULT_SUGGESTIONS = [
  "How is my day going?",
  "What habits are left?",
  "Spent today & budget",
  "Today's sky",
  "spent 150 coffee",
  "mood good",
];

const cache = new Map<string, { raw: string | null; list: Message[] }>();
const EMPTY: Message[] = [];

function readChat(key: string): Message[] {
  try {
    const raw = localStorage.getItem(key);
    const prev = cache.get(key);
    if (prev && prev.raw === raw) return prev.list;
    const list = raw ? (JSON.parse(raw) as Message[]) : EMPTY;
    cache.set(key, { raw, list });
    return list;
  } catch {
    return EMPTY;
  }
}

function writeChat(key: string, items: Message[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(-50)));
  } catch {}
  window.dispatchEvent(new Event(CHAT_EVENT));
}

function subscribeChat(cb: () => void) {
  window.addEventListener(CHAT_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CHAT_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function createMsg(
  role: "user" | "assistant",
  content: string,
  extra?: Pick<Message, "mode" | "cards" | "suggestions">,
): Message {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    ...extra,
    at: Date.now(),
  };
}

export function ChatbotView({
  userId,
  userName,
  provider,
  compact = false,
  onMutated,
}: {
  userId: string;
  userName: string;
  provider: ChatbotMode;
  compact?: boolean;
  onMutated?: () => void;
}) {
  const storageKey = `${STORAGE_PREFIX}${userId}`;
  const stored = useSyncExternalStore(subscribeChat, () => readChat(storageKey), () => EMPTY);
  const speechSupported = useSyncExternalStore(
    () => () => {},
    () => getSpeechCtor() !== null,
    () => false,
  );

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const welcomeMessage: Message = {
    id: "welcome",
    role: "assistant",
    mode: provider,
    content: `Hey ${userName}! Ask about your day, search your data, or tap/type a quick log like "spent 250 chai", "done reading", "weight 71.5", or "read 20 pages".`,
    suggestions: DEFAULT_SUGGESTIONS,
    at: 0,
  };

  const messages = stored.length ? stored : [welcomeMessage];
  const lastSuggestions = [...messages].reverse().find((m) => m.suggestions?.length)?.suggestions ?? DEFAULT_SUGGESTIONS;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? input).trim();
    if (!clean || sending) return;

    haptic(10);
    if (!textOverride) setInput("");

    const userMsg = createMsg("user", clean);
    const nextHistory = [...stored, userMsg];
    writeChat(storageKey, nextHistory);

    if (!navigator.onLine) {
      writeChat(storageKey, [
        ...nextHistory,
        createMsg("assistant", "You're offline right now. Reconnect to ask questions or log items through the chatbot.", { mode: "built-in" }),
      ]);
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          history: stored.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as ChatbotResponse;
      haptic(12);
      if (data.cards?.length) onMutated?.();
      writeChat(storageKey, [
        ...nextHistory,
        createMsg("assistant", data.reply, {
          mode: data.mode,
          cards: data.cards,
          suggestions: data.suggestions,
        }),
      ]);
    } catch {
      writeChat(storageKey, [
        ...nextHistory,
        createMsg("assistant", "Couldn't reach the assistant right now. Try again in a moment.", { mode: "built-in" }),
      ]);
    } finally {
      setSending(false);
    }
  };

  const startVoice = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor || listening) return;
    haptic(10);
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden bg-surface",
        compact
          ? "h-full w-full"
          : "mx-auto h-[calc(100dvh-9.5rem)] max-w-3xl rounded-2xl border-2 border-border shadow-[4px_4px_0_0_var(--shadow-color)] md:h-[calc(100dvh-3.5rem)]",
      )}
    >
      {/* Header */}
      {!compact && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-border bg-tint-soft px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="icon-chip size-10">
              <Bot className="size-5" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-black tracking-tight">Track Chatbot</h1>
                <span className="inline-flex items-center gap-1 rounded-md border-2 border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase">
                  <Sparkles className="size-2.5 text-tint" />
                  {provider}
                </span>
              </div>
              <p className="truncate text-xs font-medium text-muted">Ask stats or type commands to log fast</p>
            </div>
          </div>
          {stored.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                haptic(8);
                writeChat(storageKey, []);
              }}
              aria-label="Clear chat history"
            >
              <Trash2 className="size-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          )}
        </div>
      )}

      {/* Transcript */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" data-lenis-prevent>
        {messages.map((m) => (
          <div key={m.id} className={cn("flex flex-col gap-2", m.role === "user" ? "items-end" : "items-start")}>
            <div
              className={cn(
                "max-w-[88%] rounded-2xl border-2 border-border px-4 py-3 text-sm leading-relaxed whitespace-pre-line sm:max-w-[78%]",
                m.role === "user"
                  ? "bg-tint font-semibold text-on-tint shadow-[3px_3px_0_0_var(--shadow-color)]"
                  : "bg-subtle font-medium text-foreground shadow-[3px_3px_0_0_var(--shadow-color)]",
              )}
            >
              {m.content}
            </div>
            {m.cards && m.cards.length > 0 && (
              <div className="grid w-full max-w-[88%] grid-cols-1 gap-2 sm:max-w-[78%] sm:grid-cols-2">
                {m.cards.map((card, idx) => (
                  <Link
                    key={`${m.id}-c-${idx}`}
                    href={card.href}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-xl border-2 border-border bg-surface px-3 py-2 text-xs shadow-[2px_2px_0_0_var(--shadow-color)] active:translate-y-0.5"
                  >
                    <span className="min-w-0">
                      <span className="block text-[10px] font-extrabold tracking-wider text-muted uppercase">{card.label}</span>
                      <span className="block truncate font-bold text-foreground">{card.value}</span>
                    </span>
                    <ArrowUpRight className="size-4 shrink-0 text-tint" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="flex items-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border-2 border-border bg-subtle px-4 py-2.5 text-xs font-bold shadow-[3px_3px_0_0_var(--shadow-color)]">
              <LoaderCircle className="size-3.5 animate-spin" />
              Thinking…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Tap Chips */}
      <div className="flex shrink-0 gap-2 overflow-x-auto border-t-2 border-border/20 bg-subtle/40 px-3 py-2" data-lenis-prevent>
        {lastSuggestions.map((s) => (
          <button
            key={s}
            type="button"
            disabled={sending}
            onClick={() => void sendMessage(s)}
            className="min-h-9 shrink-0 rounded-full border-2 border-border bg-surface px-3 py-1 text-xs font-bold shadow-[2px_2px_0_0_var(--shadow-color)] active:translate-y-0.5 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="flex shrink-0 items-center gap-2 border-t-2 border-border bg-surface p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask anything or log: "spent 250 chai"'
          aria-label="Message Track Chatbot"
          maxLength={2000}
          className="h-11 min-w-0 flex-1 rounded-xl border-2 border-border bg-subtle px-3.5 text-sm font-medium outline-none placeholder:text-muted focus:bg-surface"
        />
        {speechSupported && (
          <button
            type="button"
            onClick={startVoice}
            aria-label={listening ? "Listening" : "Voice input"}
            className={cn(
              "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border-2 border-border transition-transform active:translate-y-0.5",
              listening ? "animate-pulse bg-tint text-on-tint" : "bg-subtle text-foreground",
            )}
          >
            <Mic className="size-4" />
          </button>
        )}
        <Button type="submit" size="icon" className="size-11 shrink-0 rounded-xl" disabled={sending || !input.trim()} aria-label="Send message">
          {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
        </Button>
      </form>
    </div>
  );
}

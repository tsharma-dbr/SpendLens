import { useEffect, useRef, useState } from "react";
import RichText from "@/components/RichText";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Loader2, Send, Trash2, User } from "lucide-react";
import { EmptyState, ErrorState, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiGet, apiStream } from "@/lib/api";
import { useActiveId, useIsAdmin } from "@/lib/hooks";
import ProUpsell from "@/components/ProUpsell";
import { errorMessage } from "@/lib/format";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const PROMPTS = [
  "Where are we leaking the most money right now?",
  "Explain our SaaS licence waste and what to do first",
  "Which 5 vendors drive the most carbon?",
  "Draft a 3-bullet board update on cost and emissions",
  "Why did spend change last month?",
];

type StreamEvent = { delta?: string; done?: boolean; message?: ChatMessage; error?: string };

export default function Advisor() {
  const activeId = useActiveId();
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const history = useQuery({ queryKey: ["chat"], queryFn: () => apiGet<ChatMessage[]>("/advisor/history") });

  const send = useMutation({
    mutationFn: async (message: string) => {
      setPendingQuestion(message);
      setStreaming("");
      let failed: string | null = null;
      await apiStream<StreamEvent>("/advisor/chat", { message }, (ev) => {
        if (ev.delta) setStreaming((s) => (s ?? "") + ev.delta);
        if (ev.error) failed = ev.error;
      });
      if (failed) throw new Error(failed);
    },
    onError: (e) => toast.error(e instanceof Error && e.message && !e.message.startsWith("request failed") ? e.message : errorMessage(e)),
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: ["chat"] });
      setStreaming(null);
      setPendingQuestion(null);
    },
  });
  const isAdmin = useIsAdmin();
  const clear = useMutation({
    mutationFn: () => apiDelete<ChatMessage[]>("/advisor/history"),
    onSuccess: (res) => { qc.setQueryData(["chat"], res); toast.success("Conversation cleared"); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const messages = history.data ?? [];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.length, streaming]);

  const submit = (text: string) => {
    const m = text.trim();
    if (!m || send.isPending) return;
    if (!activeId) { toast.error("Data is still loading — try again in a moment."); return; }
    setInput("");
    send.mutate(m);
  };

  return (
    <div className="flex min-h-[calc(100vh-9rem)] flex-col">
      <PageHeader eyebrow="Advisor chat · Claude Sonnet 4.5" title="Ask your spend data anything"
        description="Answers use only the figures SpendLens has calculated, and list the numbers they rely on. AI explains — it never changes your data."
        actions={isAdmin && messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => clear.mutate()} disabled={clear.isPending || send.isPending} data-testid="advisor-clear-btn">
            <Trash2 className="size-3.5" /> Clear chat
          </Button>
        )} />

      <ProUpsell feature="The AI advisor" />
      <div className="panel flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 md:p-6" data-testid="advisor-response-container">
          {history.isError && <ErrorState message={errorMessage(history.error)} onRetry={() => history.refetch()} testId="advisor-error" />}
          {!history.isError && messages.length === 0 && !pendingQuestion && (
            <EmptyState title="Start with a question" body="Try one of the suggested prompts below, or ask about any vendor, category, department or anomaly." testId="advisor-empty" />
          )}
          {messages.map((m) => <Bubble key={m.id} role={m.role} text={m.content} />)}
          {pendingQuestion && <Bubble role="user" text={pendingQuestion} />}
          {streaming !== null && (
            streaming ? <Bubble role="assistant" text={streaming} live /> : (
              <div className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="advisor-thinking">
                <Loader2 className="size-3.5 animate-spin" /> Reading the computed figures…
              </div>
            )
          )}
          <div ref={endRef} />
        </div>
        <div className="border-t border-line p-3 md:p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {PROMPTS.map((p, i) => (
              <button key={p} type="button" onClick={() => submit(p)} disabled={send.isPending}
                className="rounded-full border border-line bg-panel-2 px-3 py-1 text-xs text-muted-foreground transition-[color,border-color] hover:border-emerald-500/40 hover:text-foreground disabled:opacity-50"
                data-testid={`advisor-prompt-chip-${i}`}>{p}</button>
            ))}
          </div>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
            <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={2000}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(input); } }}
              placeholder="e.g. How much could we save by fixing duplicate payments?" className="min-h-[52px] resize-none border-line bg-panel-2"
              data-testid="advisor-chat-input" />
            <Button type="submit" disabled={!input.trim() || send.isPending} className="h-[52px] px-4" data-testid="advisor-chat-send-btn" aria-label="Send">
              {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function Bubble({ role, text, live }: { role: "user" | "assistant"; text: string; live?: boolean }) {
  const ai = role === "assistant";
  return (
    <div className={cn("flex gap-3 animate-rise", !ai && "flex-row-reverse")} data-testid={ai ? "advisor-message-assistant" : "advisor-message-user"}>
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", ai ? "bg-[#1E1B4B] text-indigo-200" : "bg-emerald-500/15 text-emerald-300")}>
        {ai ? <Bot className="size-4" /> : <User className="size-4" />}
      </span>
      <div className={cn("max-w-[760px] rounded-lg border px-4 py-3", ai ? "border-indigo-500/20 bg-[#13122B]/60" : "border-emerald-500/20 bg-emerald-500/5")}>
        {ai && <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-indigo-200/80">AI-generated · grounded in computed figures</p>}
        {ai ? <RichText text={text} /> : <p className="text-[13.5px]">{text}</p>}
        {live && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-indigo-300 align-middle" />}
      </div>
    </div>
  );
}

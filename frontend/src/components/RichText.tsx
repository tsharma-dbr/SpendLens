import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong> : part);
}

/** Minimal, safe renderer for AI text: headings, bullets, **bold**, and a highlighted "Figures used" line. */
export default function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed">
      {text.split("\n").map((line, i) => {
        const t = line.trim();
        if (!t || t === "---") return <div key={i} className="h-1" />;
        if (/^#{1,4}\s/.test(t)) return <p key={i} className="pt-1 font-semibold text-foreground">{inline(t.replace(/^#+\s/, ""))}</p>;
        if (/^[-*•]\s/.test(t)) return <p key={i} className="pl-4 -indent-3">• {inline(t.slice(2))}</p>;
        if (/^(\*\*)?Figures used:/i.test(t)) {
          return <p key={i} className="num mt-2 rounded border border-line bg-[#0B0F12] p-2 text-[11px] text-sky-200">{t.replaceAll("**", "")}</p>;
        }
        return <p key={i}>{inline(t)}</p>;
      })}
    </div>
  );
}

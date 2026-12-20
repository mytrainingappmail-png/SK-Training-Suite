// The printable look of a trainee's OWN answer paper after a Live Quiz: every question with the right answer, what they
// chose (right or wrong) and the explanation. Plain white page with inline styles, one "block" (data-pdf-block) per question
// so the PDF maker never cuts a question in half. Same look as the test download (QuizPrintView).

import type { HotspotZone } from "../../types/quiz";
import { PRINT_WIDTH } from "./QuizPrintView";

export interface MyPaperQuestion {
  text: string;
  explanation: string;
  type: string;
  options: { text: string; is_correct: boolean; was_chosen: boolean }[];
  hotspot: { image_url: string | null; zones: HotspotZone[]; click_x: number | null; click_y: number | null; is_correct: boolean | null } | null;
}

export interface MyPaper {
  title: string;
  name: string;
  dateText: string;
  /** e.g. "8 / 10 marks · 80% · Passed" — empty when unknown. */
  summary: string;
  questions: MyPaperQuestion[];
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Devanagari', 'Nirmala UI', sans-serif";

type Status = "right" | "wrong" | "none";
export function statusOf(q: MyPaperQuestion): Status {
  if (q.type === "hotspot") return q.hotspot?.is_correct === true ? "right" : q.hotspot?.click_x == null ? "none" : "wrong";
  if (q.options.some((o) => o.was_chosen && o.is_correct)) return "right";
  return q.options.some((o) => o.was_chosen) ? "wrong" : "none";
}

const BADGE: Record<Status, { label: string; fg: string; bg: string }> = {
  right: { label: "✓ Correct", fg: "#166534", bg: "#dcfce7" },
  wrong: { label: "✗ Wrong", fg: "#991b1b", bg: "#fee2e2" },
  none: { label: "Not answered", fg: "#4b5563", bg: "#f3f4f6" },
};

function Zones({ zones }: { zones: HotspotZone[] }) {
  const common = { fill: "rgba(22,163,74,0.25)", stroke: "#16a34a", strokeWidth: 3, vectorEffect: "non-scaling-stroke" as const };
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}>
      {zones.map((z, i) => (
        <g key={i}>
          {z.shape === "circle" && <ellipse cx={z.x} cy={z.y} rx={z.r + 1} ry={z.r + 1} {...common} />}
          {z.shape === "rect" && <rect x={z.x} y={z.y} width={z.w} height={z.h} {...common} />}
          {z.shape === "poly" && <polygon points={z.points.map((p) => p.join(",")).join(" ")} {...common} />}
        </g>
      ))}
    </svg>
  );
}

export default function QuizMyPaperView({ paper }: { paper: MyPaper }) {
  return (
    <div style={{ width: PRINT_WIDTH, background: "#ffffff", color: "#111827", fontFamily: FONT, fontSize: 13, lineHeight: 1.5 }}>
      <div data-pdf-block style={{ paddingBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25 }}>{paper.title}</div>
          <div style={{ flex: "none", fontSize: 11, fontWeight: 700, letterSpacing: 0.5, color: "#1e3a8a", background: "#dbeafe", borderRadius: 6, padding: "4px 10px" }}>MY ANSWER PAPER</div>
        </div>
        <div style={{ marginTop: 6, fontSize: 12, color: "#4b5563" }}>{paper.name}{paper.name && paper.dateText ? " · " : ""}{paper.dateText}</div>
        {paper.summary && <div style={{ marginTop: 6, fontSize: 14, fontWeight: 700 }}>{paper.summary}</div>}
        <div style={{ marginTop: 12, borderBottom: "2px solid #111827" }} />
      </div>

      {paper.questions.map((q, i) => {
        const st = statusOf(q);
        const b = BADGE[st];
        return (
          <div key={i} data-pdf-block style={{ paddingBottom: 16 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ flex: "none", minWidth: 34, textAlign: "center", fontSize: 12, fontWeight: 800, background: "#111827", color: "#fff", borderRadius: 6, padding: "3px 6px" }}>Q{i + 1}</div>
              <div style={{ flex: 1, fontSize: 14, fontWeight: 600, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{q.text}</div>
              <div style={{ flex: "none", fontSize: 11, fontWeight: 700, color: b.fg, background: b.bg, borderRadius: 6, padding: "3px 8px", whiteSpace: "nowrap" }}>{b.label}</div>
            </div>

            {q.type === "hotspot" && q.hotspot?.image_url && (
              <div style={{ marginTop: 8, marginLeft: 44 }}>
                <div style={{ position: "relative", display: "inline-block", maxWidth: 440, border: "1px solid #d1d5db" }}>
                  <img src={q.hotspot.image_url} crossOrigin="anonymous" alt="" style={{ display: "block", maxWidth: 440, maxHeight: 300 }} />
                  {q.hotspot.zones.length > 0 && <Zones zones={q.hotspot.zones} />}
                  {q.hotspot.click_x != null && q.hotspot.click_y != null && (
                    <div style={{ position: "absolute", left: `${q.hotspot.click_x}%`, top: `${q.hotspot.click_y}%`, transform: "translate(-50%,-50%)", width: 22, height: 22, borderRadius: 11, background: q.hotspot.is_correct ? "#16a34a" : "#dc2626", color: "#fff", fontSize: 14, fontWeight: 800, lineHeight: "22px", textAlign: "center", border: "2px solid #fff" }}>{q.hotspot.is_correct ? "✓" : "✗"}</div>
                  )}
                </div>
                <div style={{ marginTop: 4, fontSize: 12, color: "#4b5563" }}>Green area = the right place. {q.hotspot.click_x != null ? "The round mark shows where you tapped." : "You did not tap."}</div>
              </div>
            )}

            {q.type !== "hotspot" && q.options.length > 0 && (
              <div style={{ marginTop: 8, marginLeft: 44, display: "grid", gap: 5 }}>
                {q.options.map((o, oi) => {
                  const wrongPick = o.was_chosen && !o.is_correct;
                  const border = o.is_correct ? "#16a34a" : wrongPick ? "#dc2626" : "#e5e7eb";
                  const bg = o.is_correct ? "#dcfce7" : wrongPick ? "#fee2e2" : "#ffffff";
                  return (
                    <div key={oi} style={{ display: "flex", gap: 8, alignItems: "flex-start", border: `1px solid ${border}`, background: bg, borderRadius: 6, padding: "5px 9px", fontWeight: o.is_correct || o.was_chosen ? 700 : 400 }}>
                      <span style={{ flex: "none", width: 18, fontWeight: 700, color: o.is_correct ? "#166534" : wrongPick ? "#991b1b" : "#6b7280" }}>{LETTERS[oi] ?? oi + 1}</span>
                      <span style={{ flex: 1, overflowWrap: "anywhere" }}>{o.text}</span>
                      {o.was_chosen && <span style={{ flex: "none", fontSize: 11, fontWeight: 800, color: o.is_correct ? "#166534" : "#991b1b" }}>YOUR ANSWER</span>}
                      {o.is_correct && <span style={{ flex: "none", color: "#166534", fontWeight: 800 }}>✓</span>}
                    </div>
                  );
                })}
              </div>
            )}

            {q.explanation && (
              <div style={{ marginTop: 8, marginLeft: 44, fontSize: 12, color: "#374151", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 6, padding: "6px 9px", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
                <b>Explanation:</b> {q.explanation}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

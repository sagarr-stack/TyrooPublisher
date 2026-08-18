import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

interface KeyMetric { label: string; value: string; trend: "up" | "down" | "neutral"; note: string; }
interface TodoItem { priority: "high" | "medium" | "low"; action: string; }
interface Analysis {
  executive_summary: string;
  key_metrics: KeyMetric[];
  key_findings: string[];
  performance_insights: string[];
  opportunities: string[];
  risks: string[];
  recommendations: string[];
  todos: TodoItem[];
}

const PRIORITY_COLOR: Record<string, string> = {
  high: "#dc2626", medium: "#d97706", low: "#16a34a",
};
const TREND_ICON: Record<string, string> = { up: "▲", down: "▼", neutral: "→" };
const TREND_COLOR: Record<string, string> = { up: "#16a34a", down: "#dc2626", neutral: "#6b7280" };

function buildEmailHtml(filename: string, selectedSheets: string[], analysis: Analysis, recipientName?: string): string {
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  const metricsHtml = analysis.key_metrics?.map(m => `
    <td style="padding:12px 16px; text-align:center; border-right:1px solid #e5e7eb;">
      <p style="margin:0; font-size:18px; font-weight:700; color:#111827;">${m.value} <span style="font-size:12px; color:${TREND_COLOR[m.trend] || '#6b7280'};">${TREND_ICON[m.trend] || ""}</span></p>
      <p style="margin:4px 0 0; font-size:11px; color:#6b7280;">${m.label}</p>
      ${m.note ? `<p style="margin:3px 0 0; font-size:10px; color:#9ca3af;">${m.note}</p>` : ""}
    </td>`).join("") ?? "";

  const listHtml = (items: string[], color = "#4f46e5") =>
    items.map(item => `<li style="margin:6px 0; color:#374151; font-size:13px; line-height:1.5;">${item}</li>`).join("");

  const todosHtml = analysis.todos?.map(t => `
    <div style="display:flex; align-items:flex-start; gap:10px; padding:8px 0; border-bottom:1px solid #f3f4f6;">
      <span style="background:${PRIORITY_COLOR[t.priority]}20; color:${PRIORITY_COLOR[t.priority]}; font-size:10px; font-weight:700; padding:2px 7px; border-radius:10px; text-transform:uppercase; white-space:nowrap; margin-top:2px;">${t.priority}</span>
      <span style="font-size:13px; color:#374151; line-height:1.5;">${t.action}</span>
    </div>`).join("") ?? "";

  const recsHtml = analysis.recommendations?.map((r, i) => `
    <tr>
      <td style="padding:8px 12px; vertical-align:top;">
        <span style="background:#eef2ff; color:#4f46e5; font-weight:700; width:22px; height:22px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:11px;">${i + 1}</span>
      </td>
      <td style="padding:8px 12px; font-size:13px; color:#374151; line-height:1.5;">${r}</td>
    </tr>`).join("") ?? "";

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0; padding:0; background:#f9fafb; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
<div style="max-width:680px; margin:24px auto; background:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #e5e7eb;">

  <!-- Header -->
  <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed); padding:28px 32px;">
    <p style="margin:0; font-size:11px; font-weight:600; color:#c7d2fe; text-transform:uppercase; letter-spacing:1px;">Report Analysis &amp; Insights</p>
    <h1 style="margin:6px 0 0; font-size:22px; font-weight:700; color:#ffffff;">${filename}</h1>
    <p style="margin:6px 0 0; font-size:13px; color:#e0e7ff;">Sheets: ${selectedSheets.join(", ")} &nbsp;·&nbsp; ${date}</p>
    ${recipientName ? `<p style="margin:12px 0 0; font-size:13px; color:#e0e7ff;">Prepared for: <strong>${recipientName}</strong></p>` : ""}
  </div>

  <div style="padding:28px 32px;">

    <!-- Executive Summary -->
    <h2 style="margin:0 0 10px; font-size:14px; font-weight:700; color:#111827; text-transform:uppercase; letter-spacing:0.5px;">Executive Summary</h2>
    <p style="margin:0 0 24px; font-size:14px; color:#374151; line-height:1.7;">${analysis.executive_summary}</p>

    <!-- Key Metrics -->
    ${analysis.key_metrics?.length ? `
    <h2 style="margin:0 0 12px; font-size:14px; font-weight:700; color:#111827; text-transform:uppercase; letter-spacing:0.5px;">Key Metrics</h2>
    <table style="width:100%; border-collapse:collapse; border:1px solid #e5e7eb; border-radius:8px; overflow:hidden; margin-bottom:24px;">
      <tr style="background:#f9fafb;">${metricsHtml}</tr>
    </table>` : ""}

    <!-- Key Findings -->
    ${analysis.key_findings?.length ? `
    <h2 style="margin:0 0 10px; font-size:14px; font-weight:700; color:#111827; text-transform:uppercase; letter-spacing:0.5px;">Key Findings</h2>
    <ul style="margin:0 0 24px; padding-left:20px;">${listHtml(analysis.key_findings)}</ul>` : ""}

    <!-- Insights + Opportunities (2-col) -->
    <table style="width:100%; border-collapse:collapse; margin-bottom:24px;">
      <tr>
        ${analysis.performance_insights?.length ? `
        <td style="width:50%; vertical-align:top; padding-right:12px;">
          <div style="background:#eff6ff; border-radius:8px; padding:16px;">
            <p style="margin:0 0 10px; font-size:12px; font-weight:700; color:#1d4ed8; text-transform:uppercase;">Performance Insights</p>
            <ul style="margin:0; padding-left:16px;">${listHtml(analysis.performance_insights, "#1d4ed8")}</ul>
          </div>
        </td>` : ""}
        ${analysis.opportunities?.length ? `
        <td style="width:50%; vertical-align:top; padding-left:12px;">
          <div style="background:#f0fdf4; border-radius:8px; padding:16px;">
            <p style="margin:0 0 10px; font-size:12px; font-weight:700; color:#15803d; text-transform:uppercase;">Opportunities</p>
            <ul style="margin:0; padding-left:16px;">${listHtml(analysis.opportunities, "#15803d")}</ul>
          </div>
        </td>` : ""}
      </tr>
    </table>

    <!-- Risks -->
    ${analysis.risks?.length ? `
    <div style="background:#fef2f2; border-left:4px solid #ef4444; border-radius:6px; padding:14px 16px; margin-bottom:24px;">
      <p style="margin:0 0 8px; font-size:12px; font-weight:700; color:#b91c1c; text-transform:uppercase;">Risks &amp; Concerns</p>
      <ul style="margin:0; padding-left:16px;">${listHtml(analysis.risks, "#b91c1c")}</ul>
    </div>` : ""}

    <!-- Recommendations -->
    ${analysis.recommendations?.length ? `
    <h2 style="margin:0 0 12px; font-size:14px; font-weight:700; color:#111827; text-transform:uppercase; letter-spacing:0.5px;">Recommendations</h2>
    <table style="width:100%; border-collapse:collapse; background:#f9fafb; border-radius:8px; overflow:hidden; margin-bottom:24px;">
      ${recsHtml}
    </table>` : ""}

    <!-- Todos -->
    ${analysis.todos?.length ? `
    <h2 style="margin:0 0 12px; font-size:14px; font-weight:700; color:#111827; text-transform:uppercase; letter-spacing:0.5px;">Action Items</h2>
    <div style="border:1px solid #e5e7eb; border-radius:8px; overflow:hidden; margin-bottom:24px; padding:4px 12px;">
      ${todosHtml}
    </div>` : ""}

  </div>

  <!-- Footer -->
  <div style="background:#f9fafb; border-top:1px solid #e5e7eb; padding:16px 32px; text-align:center;">
    <p style="margin:0; font-size:11px; color:#9ca3af;">Generated by Tyroo Publisher Tracker · Report Analysis &amp; Insights</p>
  </div>
</div>
</body>
</html>`;
}

// POST /api/client-reports/analyze/email
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { to, cc, filename, selectedSheets, analysis, recipientName } = await req.json();

  if (!to || !analysis) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });

  const html = buildEmailHtml(filename, selectedSheets || [], analysis, recipientName);

  try {
    await sendEmail({
      to,
      cc: cc || undefined,
      subject: `📊 Report Analysis: ${filename}`,
      html,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

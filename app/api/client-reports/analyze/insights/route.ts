import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const GROQ_MODEL = "llama-3.3-70b-versatile";
const MAX_ROWS_PER_SHEET = 120;

interface SheetPayload {
  name: string;
  columns: string[];
  rows: (string | number | null)[][];
  totalRows: number;
}

function formatSheet(sheet: SheetPayload): string {
  const cols = sheet.columns.join(" | ");
  const sample = sheet.rows.slice(0, MAX_ROWS_PER_SHEET)
    .map(row => sheet.columns.map((_, i) => String(row[i] ?? "")).join(" | "))
    .join("\n");
  return `Sheet: "${sheet.name}" (${sheet.totalRows} total rows, showing ${Math.min(sheet.rows.length, MAX_ROWS_PER_SHEET)})\nColumns: ${cols}\n${sample}`;
}

// POST /api/client-reports/analyze/insights
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "GROQ_API_KEY not configured" }, { status: 503 });

  const { filename, sheets, userNote } = await req.json() as {
    filename: string;
    sheets: SheetPayload[];
    userNote?: string;
  };

  if (!sheets?.length) return NextResponse.json({ error: "No sheets provided" }, { status: 400 });

  const dataBlock = sheets.map(formatSheet).join("\n\n---\n\n");

  const prompt = `You are a senior performance-marketing analyst embedded in a publisher partnerships team. Deeply analyse the data from "${filename}" and return a thorough, numbers-driven JSON report covering the full click→lead→acquisition funnel, every publisher and sub-ID, every brand/client, and a concrete current-vs-achievable performance comparison.
${userNote ? `\nUser focus: ${userNote}` : ""}

DATA:
${dataBlock}

Return ONLY valid JSON — no markdown, no backticks, no explanation. Use this exact schema:
{
  "executive_summary": "3-4 paragraph overview: data description, funnel health, revenue/cost summary, top vs bottom performers, biggest opportunity",
  "key_metrics": [
    { "label": "metric name", "value": "formatted value — full numbers only e.g. 1,50,000 or ₹15,00,000 or 3.6%", "trend": "up|down|neutral", "note": "benchmark or context" }
  ],
  "performance_comparison": [
    { "metric": "Clicks", "current": 0, "achievable": 0, "unit": "count" },
    { "metric": "Leads", "current": 0, "achievable": 0, "unit": "count" },
    { "metric": "CTL%", "current": 0.0, "achievable": 0.0, "unit": "pct" },
    { "metric": "Acquisitions", "current": 0, "achievable": 0, "unit": "count" },
    { "metric": "L2A%", "current": 0.0, "achievable": 0.0, "unit": "pct" },
    { "metric": "Revenue", "current": 0, "achievable": 0, "unit": "currency" },
    { "metric": "Cost", "current": 0, "achievable": 0, "unit": "currency" },
    { "metric": "Gross Margin", "current": 0, "achievable": 0, "unit": "currency" },
    { "metric": "Margin%", "current": 0.0, "achievable": 0.0, "unit": "pct" }
  ],
  "key_findings": ["finding with exact numbers", "..."],
  "performance_insights": ["insight with numbers and funnel context", "..."],
  "publisher_analysis": ["per-publisher insight with full numbers", "..."],
  "brand_performance": ["per-brand insight with full numbers", "..."],
  "revenue_potential": ["quantified scaling scenario with full numbers", "..."],
  "improvement_plans": ["named improvement plan with current metric, target, timeline, full-number impact", "..."],
  "opportunities": ["growth opportunity tied to specific data", "..."],
  "risks": ["risk with names and estimated impact", "..."],
  "recommendations": ["prioritised actionable recommendation", "..."],
  "todos": [
    { "priority": "high|medium|low", "action": "specific action with clear owner hint" }
  ],
  "charts": [
    {
      "type": "bar|line|pie",
      "title": "Chart title",
      "sheet": "exact sheet name",
      "x_key": "EXACT column name for labels",
      "y_key": "EXACT column name for values",
      "description": "what this reveals and why it matters",
      "is_monetary": false
    }
  ]
}

STRICT RULES — every single rule is mandatory:

NUMBER FORMAT — CRITICAL:
- NEVER use K, L, Lakh, Cr, Crore, M, Mn, or any other suffix/abbreviation for numbers anywhere in the response.
- ALL numbers in string fields (executive_summary, key_metrics values, key_findings, etc.) must be written in full with Indian comma notation: 1,50,000 — not 1.5L or 150K.
- All rupee amounts: ₹15,00,000 — not ₹15L. ₹75,000 — not ₹75K. ₹1,50,00,000 — not ₹1.5Cr.
- NEVER use $ USD INR as currency symbols — use ₹ only.
- Percentages: always 1-2 decimal places, e.g. 3.6% or 12.50%.
- performance_comparison values must be raw numbers (integers or floats), NOT strings.

PERFORMANCE COMPARISON:
- current = actual totals/rates computed from the data.
- achievable = realistic projection if all improvement_plans are implemented.
- Use only: unit "count" (integers), "currency" (rupees as integers), "pct" (float 0-100).
- Compute achievable from real data: e.g. if avg CTL is 3.6% and you recommend raising bottom publishers to avg, recalculate total leads, revenue, margin accordingly.

KEY METRICS (8-10 items): Must include every available metric: Total Clicks, Total Leads, CTL%, Acquisitions, L2A%, Total Revenue ₹, Total Cost ₹, Gross Margin ₹, Margin%. All values as full formatted strings.

KEY FINDINGS (6-8): Name every publisher and brand with actual numbers. E.g. "Of 50,000 clicks, only 1,800 converted to leads (CTL 3.60%); Publisher X alone drove 900 leads at CTL 5.10% while Publisher Y managed only 80 leads at CTL 0.90%."

PUBLISHER ANALYSIS (6-10): For EVERY publisher AND sub_id/pub_id in the data — full breakdown: clicks, leads, CTL%, acquisitions, L2A%, revenue ₹, cost ₹, margin ₹ and %. Rank all: top-3 to scale, bottom-3 to fix or pause.

BRAND PERFORMANCE (5-8): For EVERY brand/campaign/client — clicks, leads, CTL%, acquisitions, revenue ₹, cost ₹, margin ₹ and %. Rank by ROI. Flag loss-making and thin-margin brands explicitly.

REVENUE POTENTIAL (4-5): Full-number scenarios. E.g. "Publisher C: current CTL 0.80% on 8,000 clicks = 64 leads. Raising to network avg 3.10% = 248 leads, delta = 184 additional leads. At avg CPL ₹800 that is ₹1,47,200 extra revenue monthly."

IMPROVEMENT PLANS (5-7): Named, measured plans with timelines. E.g. "Publisher D sub_id XYZ: current CTL 1.10% → target 2.50% via landing page A/B test. Expected uplift: +140 leads/month × ₹800 CPL = ₹1,12,000 additional revenue per month. Timeline: 30 days." Include both publisher-level and brand-level plans.

CHARTS (5-6): Always include publisher-wise bar chart and brand-wise bar chart. x_key and y_key must be EXACT column names from the data. is_monetary: true for revenue/cost/margin/payout columns.`;

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.5,
      max_tokens: 8000,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return NextResponse.json({ error: `Groq error ${res.status}: ${err.slice(0, 200)}` }, { status: 502 });
  }

  const groqData = await res.json();
  const text: string = groqData.choices?.[0]?.message?.content ?? "";

  try {
    const clean = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const analysis = JSON.parse(clean);

    // Ensure monetary values use ₹ instead of $ everywhere
    const toRupee = (s: string) => String(s ?? "").replace(/\$/g, "₹").replace(/USD\s*/gi, "₹").replace(/\bINR\s*/gi, "₹");
    const sanitiseStrings = (arr: unknown) =>
      Array.isArray(arr) ? arr.map((s: unknown) => (typeof s === "string" ? toRupee(s) : s)) : arr;

    if (Array.isArray(analysis.key_metrics)) {
      analysis.key_metrics = analysis.key_metrics.map((m: { label: string; value: string; trend: string; note: string }) => ({
        ...m,
        value: toRupee(m.value),
        note: toRupee(m.note),
      }));
    }
    for (const field of ["key_findings","performance_insights","publisher_analysis","brand_performance","revenue_potential","improvement_plans","opportunities","risks","recommendations"]) {
      analysis[field] = sanitiseStrings(analysis[field]);
    }

    return NextResponse.json(analysis);
  } catch {
    return NextResponse.json({ error: "Failed to parse AI response", raw: text.slice(0, 500) }, { status: 500 });
  }
}

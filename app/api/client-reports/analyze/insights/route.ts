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

  const prompt = `You are a senior data analyst and performance marketing consultant. Analyze the following data from the file "${filename}" and return a comprehensive, insight-rich analysis specifically for a publisher partnerships team.
${userNote ? `\nUser focus note: ${userNote}` : ""}

DATA:
${dataBlock}

Return ONLY a JSON object (no markdown, no explanation) matching this exact schema:
{
  "executive_summary": "2-3 paragraph executive overview of what this data represents and the overall performance picture",
  "key_metrics": [
    { "label": "metric name", "value": "formatted value", "trend": "up|down|neutral", "note": "brief context" }
  ],
  "key_findings": ["specific finding with numbers from the data", "..."],
  "performance_insights": ["actionable insight based on data patterns", "..."],
  "publisher_analysis": ["publisher/pubid/subid specific insight with numbers", "..."],
  "brand_performance": ["brand or campaign specific performance insight with numbers", "..."],
  "revenue_potential": ["quantified revenue upside opportunity with specific numbers and scaling scenario", "..."],
  "opportunities": ["specific growth or improvement opportunity", "..."],
  "risks": ["specific risk or concern identified in the data", "..."],
  "recommendations": ["specific, actionable recommendation", "..."],
  "todos": [
    { "priority": "high|medium|low", "action": "specific action item" }
  ],
  "charts": [
    {
      "type": "bar|line|pie",
      "title": "Chart title",
      "sheet": "sheet name to use",
      "x_key": "exact column name for labels/categories",
      "y_key": "exact column name for values (must be numeric)",
      "description": "what this chart reveals",
      "is_monetary": false
    }
  ]
}

Rules:
- All monetary values are in Indian Rupees (₹). NEVER use $, USD, or any other currency. Format with Indian numbering: ₹50L, ₹1.2Cr, ₹75K etc.
- Use REAL numbers from the data, not placeholders
- key_metrics: ALWAYS include Total Clicks, Total Leads, CTL% (Click-to-Lead rate = leads/clicks×100), and L2A% (Lead-to-Acquisition rate) if those columns exist; also include top revenue/payout KPIs; 6-8 metrics total
- key_findings: 5-7 specific findings with actual numbers; always cover click→lead→acquisition funnel if data exists
- performance_insights: 4-6 insights about patterns, trends, and funnel drop-offs
- publisher_analysis: ALWAYS analyse performance broken down by publisher name, pub_id, sub_id, or affiliate ID (whichever columns exist); include CTL%, L2A%, revenue contribution, and rank top 3 vs bottom 3 performers with actual numbers; 4-6 items
- brand_performance: ALWAYS analyse each brand, campaign, or client in the data; include their click/lead/conversion volumes, rates, and revenue; identify top performers vs underperformers; 3-5 items
- revenue_potential: ALWAYS quantify upside — e.g. "If the bottom 5 publishers reach the median CTL of 3.2%, estimated additional leads = 450, revenue uplift = ₹9L"; base these on actual data averages; 3-4 concrete scenarios
- opportunities: 3-5 opportunities tied to specific publishers, brands, or funnel gaps seen in the data
- risks: 2-4 risks with specific publisher/brand names where possible
- recommendations: 5-7 actionable recommendations tied to publishers, brands, or funnel gaps
- todos: 5-7 priority-tagged action items with owner-ready language
- charts: suggest 4-5 charts; ALWAYS include a publisher-wise chart and a brand/campaign-wise chart; x_key and y_key must be EXACT column names from the data; set is_monetary:true when y_key contains revenue/amount/value/sales/spend/budget/cost/earnings/commission/payout

ADDITIONAL REQUIRED SECTIONS — add these fields to the JSON (same level as the others above):
"improvement_plans": ["specific named action plan per publisher or client with current metric, target metric, timeline, and expected ₹ or % impact", "..."]

DEEPER ANALYSIS RULES:
- key_metrics (8-10): MUST include Clicks, Leads, CTL% (leads/clicks×100), Acquisitions, L2A% (acquisitions/leads×100), Revenue ₹, Cost ₹, Margin ₹, Margin%. Do not omit any that have matching data.
- key_findings (6-8): Name every publisher and brand with actual numbers. Cover the full funnel: click → lead → acquisition. E.g. "Of 50K clicks, only 1,800 became leads (CTL 3.6%); Publisher X drove 900 of those at CTL 5.1% while Publisher Y drove only 80 at CTL 0.9%".
- publisher_analysis (6-10): For EACH publisher AND sub_id where data exists — state clicks, leads, CTL%, acquisitions, L2A%, revenue ₹, cost ₹, margin %. Rank them and flag outliers: top-3 (scale these) and bottom-3 (fix or pause).
- brand_performance (5-8): For EACH brand/campaign/client — clicks, leads, CTL%, revenue ₹, cost ₹, margin %. Rank by ROI. Flag loss-making or thin-margin brands.
- revenue_potential (4-5): Quantified scenarios. E.g. "Publisher C has CTL 0.8% vs network avg 3.1% on 8,000 clicks. Lifting to avg = +184 leads; at CPL ₹800 that's ₹1.47L extra monthly". Use real averages from the data.
- improvement_plans (5-7): Named, measurable plans. E.g. "Publisher D sub_id XYZ: CTL 1.1% → target 2.5% via landing page fix. Expected: +140 leads/month = ₹1.1L revenue uplift within 30 days". Include brand-level plans too (margin improvement, budget reallocation).`;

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
      max_tokens: 4000,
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

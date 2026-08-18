import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const WORK_MINUTES_PER_DAY = 450;
const NON_WORKING = ["Leave", "Holiday", "Weekend"];
const GROQ_MODEL = "llama-3.3-70b-versatile";

function fmtH(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

async function callGroq(prompt: string): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
      max_tokens: 2500,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Groq API error ${res.status}: ${err.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? "";
}

function buildSummary(days: Array<{ status: string; workDate: Date; entries: Array<{ timeMinutes: number; activity: string | null; accountName: string | null; publisher: string | null }> }>, startDate: Date, endDate: Date) {
  // All weekdays in the month range regardless of whether user has records
  const allWeekdays = new Set<string>();
  const cur = new Date(startDate);
  while (cur < endDate) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) allWeekdays.add(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  const nonWorkingWeekdays = days.filter((d) => {
    const dow = new Date(d.workDate).getUTCDay();
    return NON_WORKING.includes(d.status) && dow !== 0 && dow !== 6;
  }).length;

  const workingDays = days.filter((d) => !NON_WORKING.includes(d.status));
  const totalTarget = (allWeekdays.size - nonWorkingWeekdays) * WORK_MINUTES_PER_DAY;
  const totalLogged = workingDays.reduce((s, d) => s + d.entries.reduce((e, en) => e + en.timeMinutes, 0), 0);

  const activityMap: Record<string, number> = {};
  const accountMap: Record<string, number> = {};
  const publisherMap: Record<string, number> = {};
  const dowMap: Record<number, { total: number; count: number }> = {};

  for (const d of workingDays) {
    const dow = (new Date(d.workDate).getUTCDay() + 6) % 7;
    if (!dowMap[dow]) dowMap[dow] = { total: 0, count: 0 };
    dowMap[dow].total += d.entries.reduce((s, e) => s + e.timeMinutes, 0);
    dowMap[dow].count++;
    for (const e of d.entries) {
      const act = e.activity || "Unspecified";
      activityMap[act] = (activityMap[act] || 0) + e.timeMinutes;
      if (e.accountName) accountMap[e.accountName] = (accountMap[e.accountName] || 0) + e.timeMinutes;
      if (e.publisher) publisherMap[e.publisher] = (publisherMap[e.publisher] || 0) + e.timeMinutes;
    }
  }

  const sortDesc = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]);
  const buildList = (items: [string, number][]) =>
    items.slice(0, 8).map(([name, min]) =>
      `  • ${name}: ${fmtH(min)} (${totalLogged > 0 ? ((min / totalLogged) * 100).toFixed(0) : 0}%)`
    ).join("\n");

  const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const dowSummary = [0, 1, 2, 3, 4].filter((d) => dowMap[d])
    .map((d) => `${DOW[d]}: avg ${fmtH(Math.round(dowMap[d].total / dowMap[d].count))}`)
    .join(", ");

  return { totalTarget, totalLogged, workingDayCount: workingDays.length,
    effPct: totalTarget > 0 ? (totalLogged / totalTarget) * 100 : 0,
    topActivities: sortDesc(activityMap), topAccounts: sortDesc(accountMap),
    topPublishers: sortDesc(publisherMap), dowSummary, buildList };
}

const INDIVIDUAL_SCHEMA = `{
  "headline": "One crisp sentence summarising this month's performance posture",
  "efficiency_insight": "2-3 sentences on overall time vs target efficiency and what it means for output",
  "daily_insight": "2-3 sentences on the daily pattern — best/worst days and what drives it",
  "activity_insights": [{"name":"<activity>","minutes":<n>,"pct":<n>,"insight":"1-2 sentences on revenue/strategic impact","revenue_alignment":"high|medium|low","flag":"none|over-invested|under-invested"}],
  "account_insights": [{"name":"<account>","minutes":<n>,"pct":<n>,"insight":"1-2 sentences on client attention and revenue potential","tier":"strategic|growth|maintenance"}],
  "publisher_insights": [{"name":"<publisher>","minutes":<n>,"pct":<n>,"insight":"1-2 sentences on time allocation and revenue potential","flag":"none|over-serviced|under-serviced|high-potential"}],
  "revenue_potential": "2-3 sentences evaluating overall revenue potential based on time allocation",
  "key_concerns": ["concern 1","concern 2"],
  "recommendations": ["action 1","action 2","action 3"]
}`;

const TEAM_SCHEMA = `{
  "headline": "One crisp sentence on overall team performance this month",
  "team_insight": "2-3 sentences on team-level efficiency, collaboration, and output",
  "activity_insights": [{"name":"<activity>","minutes":<n>,"pct":<n>,"insight":"team-level insight on this activity","revenue_alignment":"high|medium|low","flag":"none|over-invested|under-invested"}],
  "account_insights": [{"name":"<account>","minutes":<n>,"pct":<n>,"insight":"team-level client coverage insight","tier":"strategic|growth|maintenance"}],
  "publisher_insights": [{"name":"<publisher>","minutes":<n>,"pct":<n>,"insight":"team-level publisher portfolio insight","flag":"none|over-serviced|under-serviced|high-potential"}],
  "member_insights": [{"name":"<member name>","efficiency_pct":<n>,"insight":"1-2 sentences on this member's contribution","flag":"on-track|needs-attention|top-performer"}],
  "revenue_potential": "2-3 sentences on team's collective revenue potential based on time allocation",
  "key_concerns": ["concern 1","concern 2"],
  "recommendations": ["action 1","action 2","action 3"]
}`;

// GET /api/timesheets/insights?userId=&month=YYYY-MM&mode=single|team
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "GROQ_API_KEY not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month");
  const mode = searchParams.get("mode") || "single";
  const userId = searchParams.get("userId") || session.user.id;

  if (!month) return NextResponse.json({ error: "month required" }, { status: 400 });

  const [year, mon] = month.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, mon - 1, 1));
  const endDate = new Date(Date.UTC(year, mon, 1));
  const monthLabel = new Date(year, mon - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  let prompt = "";

  if (mode === "team") {
    const users = await prisma.user.findMany({
      where: { status: 1 },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });

    const memberLines: string[] = [];
    const aggActivity: Record<string, number> = {};
    const aggAccount: Record<string, number> = {};
    const aggPublisher: Record<string, number> = {};

    for (const u of users) {
      const days = await prisma.timesheetDay.findMany({
        where: { userId: u.id, workDate: { gte: startDate, lt: endDate } },
        include: { entries: true },
      });
      const s = buildSummary(days, startDate, endDate);
      memberLines.push(`  • ${u.name}: ${fmtH(s.totalLogged)} / ${fmtH(s.totalTarget)} (${s.effPct.toFixed(0)}% efficiency, ${s.workingDayCount} days)`);
      for (const [k, v] of s.topActivities) aggActivity[k] = (aggActivity[k] || 0) + v;
      for (const [k, v] of s.topAccounts) aggAccount[k] = (aggAccount[k] || 0) + v;
      for (const [k, v] of s.topPublishers) aggPublisher[k] = (aggPublisher[k] || 0) + v;
    }

    const totalTeamLogged = Object.values(aggActivity).reduce((a, b) => a + b, 0);
    const sortDesc = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]);
    const buildList = (items: [string, number][]) =>
      items.slice(0, 8).map(([name, min]) =>
        `  • ${name}: ${fmtH(min)} (${totalTeamLogged > 0 ? ((min / totalTeamLogged) * 100).toFixed(0) : 0}%)`
      ).join("\n");

    prompt = `You are a senior business analyst at Tyroo Digital, a digital publisher partnerships company.

Analyze this team's collective monthly performance and return strategic insights.

PERIOD: ${monthLabel}
TEAM SIZE: ${users.length} members

MEMBER PERFORMANCE:
${memberLines.join("\n")}

TEAM ACTIVITY BREAKDOWN (combined):
${buildList(sortDesc(aggActivity))}

TEAM ACCOUNT / CLIENT COVERAGE:
${buildList(sortDesc(aggAccount))}

TEAM PUBLISHER COVERAGE:
${buildList(sortDesc(aggPublisher))}

Return ONLY valid JSON (no markdown) matching this exact schema:
${TEAM_SCHEMA}`;

  } else {
    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true },
    });
    const days = await prisma.timesheetDay.findMany({
      where: { userId, workDate: { gte: startDate, lt: endDate } },
      include: { entries: true },
      orderBy: { workDate: "asc" },
    });
    const s = buildSummary(days, startDate, endDate);

    prompt = `You are a senior business analyst at Tyroo Digital, a digital publisher partnerships company that drives advertising revenue through strategic partnerships, campaign management, and publisher outreach.

Analyze this team member's monthly timesheet and return strategic, revenue-focused insights.

TEAM MEMBER: ${userRecord?.name || "Unknown"}
PERIOD: ${monthLabel}
WORKING DAYS: ${s.workingDayCount} | TARGET: ${fmtH(s.totalTarget)} | LOGGED: ${fmtH(s.totalLogged)} | EFFICIENCY: ${s.effPct.toFixed(0)}%

TOP ACTIVITIES:
${s.topActivities.length > 0 ? s.buildList(s.topActivities) : "  No activity data"}

ACCOUNTS / CLIENTS:
${s.topAccounts.length > 0 ? s.buildList(s.topAccounts) : "  No account data"}

PUBLISHERS:
${s.topPublishers.length > 0 ? s.buildList(s.topPublishers) : "  No publisher data"}

DAY-OF-WEEK PATTERN: ${s.dowSummary || "No pattern data"}

Return ONLY valid JSON (no markdown) matching this exact schema:
${INDIVIDUAL_SCHEMA}`;
  }

  try {
    const text = await callGroq(prompt);
    const clean = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const insights = JSON.parse(clean);
    return NextResponse.json(insights);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

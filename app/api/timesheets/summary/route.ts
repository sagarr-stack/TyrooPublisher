import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const WORK_MINUTES_PER_DAY = 450; // 7.5 hours (8.5h total - 1h lunch)
const NON_WORKING = ["Leave", "Holiday", "Weekend"];

// GET /api/timesheets/summary?userId=&month=YYYY-MM&mode=single|team
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month"); // YYYY-MM
  const mode = searchParams.get("mode") || "single";
  const userId = searchParams.get("userId") || session.user.id;

  if (!month) return NextResponse.json({ error: "month required" }, { status: 400 });

  const [year, mon] = month.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, mon - 1, 1));
  const endDate = new Date(Date.UTC(year, mon, 1));

  if (mode === "team") {
    // All users summary
    const users = await prisma.user.findMany({
      where: { status: 1 },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    });

    const results = await Promise.all(
      users.map(async (u) => {
        const days = await prisma.timesheetDay.findMany({
          where: { userId: u.id, workDate: { gte: startDate, lt: endDate } },
          include: { entries: true },
          orderBy: { workDate: "asc" },
        });
        return buildUserSummary(u, days);
      })
    );

    return NextResponse.json(results);
  }

  // Single user
  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });

  const days = await prisma.timesheetDay.findMany({
    where: { userId, workDate: { gte: startDate, lt: endDate } },
    include: { entries: true },
    orderBy: { workDate: "asc" },
  });

  return NextResponse.json(buildUserSummary(userRecord || { id: userId, name: "Unknown", email: "" }, days));
}

function buildUserSummary(
  user: { id: string; name: string; email: string },
  days: Array<{
    id: string;
    workDate: Date;
    status: string;
    entries: Array<{ timeMinutes: number; accountName: string | null; activity: string | null }>;
  }>
) {
  const workingDays = days.filter((d) => !NON_WORKING.includes(d.status));
  const totalTargetMinutes = workingDays.length * WORK_MINUTES_PER_DAY;
  const totalLoggedMinutes = workingDays.reduce(
    (sum, d) => sum + d.entries.reduce((s, e) => s + e.timeMinutes, 0),
    0
  );

  const dailyBreakdown = days.map((d) => {
    const isWorking = !NON_WORKING.includes(d.status);
    const logged = d.entries.reduce((s, e) => s + e.timeMinutes, 0);
    return {
      date: d.workDate,
      status: d.status,
      isWorking,
      targetMinutes: isWorking ? WORK_MINUTES_PER_DAY : null,
      loggedMinutes: isWorking ? logged : null,
      balanceMinutes: isWorking ? logged - WORK_MINUTES_PER_DAY : null,
    };
  });

  // Activity breakdown
  const activityMap: Record<string, number> = {};
  for (const d of workingDays) {
    for (const e of d.entries) {
      const key = e.activity || "Unspecified";
      activityMap[key] = (activityMap[key] || 0) + e.timeMinutes;
    }
  }
  const topActivities = Object.entries(activityMap)
    .map(([activity, minutes]) => ({ activity, minutes }))
    .sort((a, b) => b.minutes - a.minutes);

  return {
    user,
    workingDayCount: workingDays.length,
    totalTargetMinutes,
    totalLoggedMinutes,
    balanceMinutes: totalLoggedMinutes - totalTargetMinutes,
    dailyBreakdown,
    topActivities,
  };
}

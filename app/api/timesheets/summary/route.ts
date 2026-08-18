import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const WORK_MINUTES_PER_DAY = 450;
const NON_WORKING = ["Leave", "Holiday", "Weekend"];

// GET /api/timesheets/summary?userId=&month=YYYY-MM&mode=single|team
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const month = searchParams.get("month");
  const mode = searchParams.get("mode") || "single";
  const userId = searchParams.get("userId") || session.user.id;

  if (!month) return NextResponse.json({ error: "month required" }, { status: 400 });

  const [year, mon] = month.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, mon - 1, 1));
  const endDate = new Date(Date.UTC(year, mon, 1));

  if (mode === "team") {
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
        return buildUserSummary(u, days, startDate, endDate);
      })
    );

    return NextResponse.json(results);
  }

  const userRecord = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });

  const days = await prisma.timesheetDay.findMany({
    where: { userId, workDate: { gte: startDate, lt: endDate } },
    include: { entries: true },
    orderBy: { workDate: "asc" },
  });

  return NextResponse.json(buildUserSummary(userRecord || { id: userId, name: "Unknown", email: "" }, days, startDate, endDate));
}

function buildUserSummary(
  user: { id: string; name: string; email: string },
  days: Array<{
    id: string;
    workDate: Date;
    status: string;
    entries: Array<{
      timeMinutes: number;
      accountName: string | null;
      activity: string | null;
      publisher: string | null;
    }>;
  }>,
  startDate: Date,
  endDate: Date
) {
  // All weekdays (Mon–Fri) in the month regardless of whether user has records
  const allWeekdays = new Set<string>();
  const cur = new Date(startDate);
  while (cur < endDate) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) allWeekdays.add(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  // Weekdays the user has explicitly marked as non-working (Leave / Holiday)
  const nonWorkingWeekdays = days.filter((d) => {
    const dow = new Date(d.workDate).getUTCDay();
    return NON_WORKING.includes(d.status) && dow !== 0 && dow !== 6;
  }).length;

  const workingDayCount = allWeekdays.size - nonWorkingWeekdays;
  const totalTargetMinutes = workingDayCount * WORK_MINUTES_PER_DAY;

  const workingDays = days.filter((d) => !NON_WORKING.includes(d.status));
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

  const activityMap: Record<string, number> = {};
  const accountMap: Record<string, number> = {};
  const publisherMap: Record<string, number> = {};

  for (const d of workingDays) {
    for (const e of d.entries) {
      const act = e.activity || "Unspecified";
      activityMap[act] = (activityMap[act] || 0) + e.timeMinutes;
      if (e.accountName) accountMap[e.accountName] = (accountMap[e.accountName] || 0) + e.timeMinutes;
      if (e.publisher) publisherMap[e.publisher] = (publisherMap[e.publisher] || 0) + e.timeMinutes;
    }
  }

  const sort = (m: Record<string, number>, key: string) =>
    Object.entries(m).map(([k, minutes]) => ({ [key]: k, minutes })).sort((a, b) => (b.minutes as number) - (a.minutes as number));

  return {
    user,
    workingDayCount,
    totalTargetMinutes,
    totalLoggedMinutes,
    balanceMinutes: totalLoggedMinutes - totalTargetMinutes,
    dailyBreakdown,
    topActivities: sort(activityMap, "activity") as { activity: string; minutes: number }[],
    topAccounts: sort(accountMap, "accountName") as { accountName: string; minutes: number }[],
    topPublishers: sort(publisherMap, "publisher") as { publisher: string; minutes: number }[],
  };
}

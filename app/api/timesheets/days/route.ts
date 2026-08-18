import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

// GET /api/timesheets/days?userId=&month=YYYY-MM
// Every calendar day in the month, for the "Copy from a previous day" modal's
// destination picker. Days with no TimesheetDay row are synthesized as
// "Not started" — always writable-by-upsert, so the client never disables them.
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || session.user.id;
  const month = searchParams.get("month");
  if (!month) return NextResponse.json({ error: "month required" }, { status: 400 });

  const [year, mon] = month.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, mon - 1, 1));
  const endDate = new Date(Date.UTC(year, mon, 1));
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();

  const rows = await prisma.timesheetDay.findMany({
    where: { userId, workDate: { gte: startDate, lt: endDate } },
    include: { entries: { select: { timeMinutes: true } } },
  });

  const byDate = new Map(rows.map((r) => [r.workDate.toISOString().slice(0, 10), r]));

  const result = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const row = byDate.get(date);
    result.push(row
      ? { date, status: row.status, entryCount: row.entries.length, totalMinutes: row.entries.reduce((s, e) => s + e.timeMinutes, 0) }
      : { date, status: "Not started", entryCount: 0, totalMinutes: 0 });
  }

  return NextResponse.json(result);
}

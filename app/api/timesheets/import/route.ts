import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { userId, rows } = body;

  if (!Array.isArray(rows) || rows.length === 0)
    return NextResponse.json({ error: "rows required" }, { status: 400 });

  const targetUserId = userId || session.user.id;
  let created = 0;
  let skipped = 0;
  const errors: string[] = [];

  // Group rows by workDate
  const byDate: Record<string, typeof rows> = {};
  for (const row of rows) {
    if (!row.workDate) { skipped++; continue; }
    const key = String(row.workDate).slice(0, 10);
    if (!byDate[key]) byDate[key] = [];
    byDate[key].push(row);
  }

  for (const [dateStr, dateRows] of Object.entries(byDate)) {
    try {
      const workDate = new Date(dateStr);
      workDate.setUTCHours(0, 0, 0, 0);
      const month = workDate.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace(" ", "-");
      const status = dateRows[0]?.status || "Working";

      const day = await prisma.timesheetDay.upsert({
        where: { userId_workDate: { userId: targetUserId, workDate } },
        create: { userId: targetUserId, workDate, month, status },
        update: { status },
      });

      for (const row of dateRows) {
        const timeMinutes = Number(row.timeMinutes) || 0;
        if (!row.accountName && !row.activity && timeMinutes === 0) { skipped++; continue; }

        const count = await prisma.timesheetEntry.count({ where: { dayId: day.id } });
        await prisma.timesheetEntry.create({
          data: {
            dayId: day.id,
            accountName: row.accountName?.trim() || null,
            activity: row.activity?.trim() || null,
            timeMinutes,
            publisher: row.publisher?.trim() || null,
            publisherNames: row.publisherNames?.trim() || null,
            notes: row.notes?.trim() || null,
            sortOrder: count,
          },
        });
        created++;
      }
    } catch (e) {
      errors.push(`${dateStr}: ${(e as Error).message}`);
    }
  }

  return NextResponse.json({ created, skipped, errors });
}

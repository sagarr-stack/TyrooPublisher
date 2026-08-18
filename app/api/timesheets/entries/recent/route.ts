import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

// GET /api/timesheets/entries/recent?userId=&before=YYYY-MM-DD&limit=
// Source-day list for the "Copy from a previous day" modal. Only days that
// actually have entries are returned — an empty option is a dead end.
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || session.user.id;
  const before = searchParams.get("before");
  if (!before) return NextResponse.json({ error: "before required" }, { status: 400 });

  const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 30, 1), 90);

  const beforeDate = new Date(before);
  beforeDate.setUTCHours(0, 0, 0, 0);

  const days = await prisma.timesheetDay.findMany({
    where: { userId, workDate: { lt: beforeDate }, entries: { some: {} } },
    include: { entries: { orderBy: { sortOrder: "asc" } } },
    orderBy: { workDate: "desc" },
    take: limit,
  });

  return NextResponse.json(
    days.map((d) => ({
      date: d.workDate.toISOString().slice(0, 10),
      status: d.status,
      entries: d.entries,
    }))
  );
}

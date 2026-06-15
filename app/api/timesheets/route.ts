import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

// GET /api/timesheets?userId=&date=YYYY-MM-DD
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || session.user.id;
  const date = searchParams.get("date");

  if (!date) return NextResponse.json({ error: "date required" }, { status: 400 });

  const workDate = new Date(date);
  workDate.setUTCHours(0, 0, 0, 0);

  const day = await prisma.timesheetDay.findUnique({
    where: { userId_workDate: { userId, workDate } },
    include: { entries: { orderBy: { sortOrder: "asc" } } },
  });

  return NextResponse.json(day || null);
}

// POST /api/timesheets — upsert day record
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { userId, date, status } = body;

  if (!date || !status) return NextResponse.json({ error: "date and status required" }, { status: 400 });

  const targetUserId = userId || session.user.id;
  const workDate = new Date(date);
  workDate.setUTCHours(0, 0, 0, 0);

  const month = workDate.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace(" ", "-");

  const day = await prisma.timesheetDay.upsert({
    where: { userId_workDate: { userId: targetUserId, workDate } },
    create: { userId: targetUserId, workDate, month, status },
    update: { status, month },
    include: { entries: { orderBy: { sortOrder: "asc" } } },
  });

  return NextResponse.json(day);
}

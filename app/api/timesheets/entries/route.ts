import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

// POST /api/timesheets/entries — add entry to a day
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { dayId, accountName, activity, timeMinutes, publisher, publisherNames, notes } = body;

  if (!dayId) return NextResponse.json({ error: "dayId required" }, { status: 400 });

  const count = await prisma.timesheetEntry.count({ where: { dayId } });

  const entry = await prisma.timesheetEntry.create({
    data: {
      dayId,
      accountName: accountName?.trim() || null,
      activity: activity?.trim() || null,
      timeMinutes: Number(timeMinutes) || 0,
      publisher: publisher?.trim() || null,
      publisherNames: publisherNames?.trim() || null,
      notes: notes?.trim() || null,
      sortOrder: count,
    },
  });

  return NextResponse.json(entry, { status: 201 });
}

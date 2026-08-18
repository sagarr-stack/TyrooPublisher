import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getValidAccessToken, listDayEvents } from "@/lib/googleCalendar";

export const maxDuration = 60;

// Only ever imports the logged-in user's own calendar into their own
// timesheet — there's no way to import on behalf of another user, since the
// OAuth token belongs to whoever is signed in.
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { date } = await req.json();
  if (!date) return NextResponse.json({ error: "date required" }, { status: 400 });

  const userId = session.user.id;

  const accessToken = await getValidAccessToken(userId);
  if (!accessToken) return NextResponse.json({ error: "not_connected" }, { status: 400 });

  const events = await listDayEvents(accessToken, date);

  const workDate = new Date(date);
  workDate.setUTCHours(0, 0, 0, 0);
  const month = workDate.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }).replace(" ", "-");

  const day = await prisma.timesheetDay.upsert({
    where: { userId_workDate: { userId, workDate } },
    create: { userId, workDate, month, status: "Working" },
    update: {},
  });

  let created = 0, updated = 0, totalMinutes = 0;

  for (const event of events) {
    totalMinutes += event.timeMinutes;
    const existing = await prisma.timesheetEntry.findUnique({
      where: { dayId_googleEventId: { dayId: day.id, googleEventId: event.id } },
    });

    if (existing) {
      await prisma.timesheetEntry.update({
        where: { id: existing.id },
        data: { notes: event.title, timeMinutes: event.timeMinutes },
      });
      updated++;
    } else {
      const count = await prisma.timesheetEntry.count({ where: { dayId: day.id } });
      await prisma.timesheetEntry.create({
        data: {
          dayId: day.id,
          notes: event.title,
          timeMinutes: event.timeMinutes,
          googleEventId: event.id,
          sortOrder: count,
        },
      });
      created++;
    }
  }

  return NextResponse.json({ created, updated, totalMinutes });
}

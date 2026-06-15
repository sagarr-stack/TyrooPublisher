import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.title?.trim()) return NextResponse.json({ error: "Title is required" }, { status: 400 });
  if (!body.meetingDate) return NextResponse.json({ error: "Meeting date is required" }, { status: 400 });

  const attendeeIds: string[] = Array.isArray(body.attendeeIds) ? body.attendeeIds : [];

  const meeting = await prisma.meetingMinutes.update({
    where: { id: params.id },
    data: {
      title: body.title.trim(),
      meetingDate: new Date(body.meetingDate),
      venue: body.venue?.trim() || null,
      agenda: body.agenda?.trim() || null,
      notes: body.notes?.trim() || null,
      actionItems: body.actionItems?.trim() || null,
      nextSteps: body.nextSteps?.trim() || null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      followupDate: body.followupDate ? new Date(body.followupDate) : null,
      finalStatus: body.finalStatus?.trim() || null,
      gridData: body.gridData || null,
      attendees: {
        deleteMany: {},
        create: attendeeIds.map((userId) => ({ userId })),
      },
    },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      attendees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  return NextResponse.json(meeting);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.meetingMinutes.update({ where: { id: params.id }, data: { deleted: true } });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const meetings = await prisma.meetingMinutes.findMany({
    where: { deleted: false },
    orderBy: { meetingDate: "desc" },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      attendees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  return NextResponse.json(meetings);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.title?.trim()) return NextResponse.json({ error: "Title is required" }, { status: 400 });
  if (!body.meetingDate) return NextResponse.json({ error: "Meeting date is required" }, { status: 400 });

  const attendeeIds: string[] = Array.isArray(body.attendeeIds) ? body.attendeeIds : [];

  const meeting = await prisma.meetingMinutes.create({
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
      createdById: session.user.id,
      attendees: attendeeIds.length
        ? { create: attendeeIds.map((userId) => ({ userId })) }
        : undefined,
    },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      attendees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });

  if (body.sendEmail && attendeeIds.length) {
    const attendees = meeting.attendees.map((a) => a.user);
    const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const section = (label: string, content?: string | null) =>
      content
        ? `<div style="margin:12px 0;"><p style="font-weight:600;color:#1e293b;margin:0 0 4px;">${label}</p><p style="margin:0;white-space:pre-line;font-size:13px;color:#475569;">${content}</p></div>`
        : "";

    const emailBody = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#333;">
        <div style="background:#0f172a;padding:20px 24px;border-radius:8px 8px 0 0;">
          <h2 style="color:#fff;margin:0;font-size:18px;">Minutes of Meeting</h2>
          <p style="color:#94a3b8;margin:4px 0 0;font-size:13px;">Tyroo Digital</p>
        </div>
        <div style="background:#f8fafc;padding:28px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;">
          <h3 style="margin:0 0 4px;color:#1e293b;">${meeting.title}</h3>
          <p style="margin:0 0 16px;font-size:13px;color:#64748b;">${fmt(meeting.meetingDate)}${meeting.venue ? ` · ${meeting.venue}` : ""}</p>
          <p style="font-size:13px;color:#475569;"><strong>Attendees:</strong> ${attendees.map((u) => u.name).join(", ")}</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
          ${section("Agenda", meeting.agenda)}
          ${section("Discussion / Notes", meeting.notes)}
          ${section("Action Items", meeting.actionItems)}
          ${section("Next Steps", meeting.nextSteps)}
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="margin:0;font-size:12px;color:#94a3b8;">Recorded by ${session.user.name} · Tyroo Digital</p>
        </div>
      </div>`;

    const toEmails = attendees.map((u) => u.email).join(", ");
    try {
      await sendEmail({ to: toEmails, subject: `[MOM] ${meeting.title} — ${fmt(meeting.meetingDate)}`, html: emailBody });
    } catch {}
  }

  return NextResponse.json(meeting, { status: 201 });
}

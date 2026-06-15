import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const todos = await prisma.todo.findMany({
    where: { deleted: false },
    orderBy: { createdAt: "desc" },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      assignees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  return NextResponse.json(todos);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.title?.trim()) return NextResponse.json({ error: "Title is required" }, { status: 400 });

  const assigneeIds: string[] = Array.isArray(body.assigneeIds) ? body.assigneeIds : [];

  const todo = await prisma.todo.create({
    data: {
      title: body.title.trim(),
      description: body.description?.trim() || null,
      priority: body.priority || "Medium",
      status: body.status || "Open",
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      createdById: session.user.id,
      assignees: assigneeIds.length
        ? { create: assigneeIds.map((userId) => ({ userId })) }
        : undefined,
    },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      assignees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });

  if (body.sendEmail && assigneeIds.length) {
    const assignedUsers = todo.assignees.map((a) => a.user);
    const dueLine = todo.dueDate
      ? `<p><strong>Due:</strong> ${new Date(todo.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>`
      : "";
    const priorityColors: Record<string, string> = { Urgent: "#dc2626", High: "#ea580c", Medium: "#2563eb", Low: "#16a34a" };
    const pColor = priorityColors[todo.priority] || "#2563eb";

    for (const user of assignedUsers) {
      try {
        await sendEmail({
          to: user.email,
          subject: `[Todo Assigned] ${todo.title}`,
          html: `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#333;">
              <div style="background:#0f172a;padding:20px 24px;border-radius:8px 8px 0 0;">
                <h2 style="color:#fff;margin:0;font-size:18px;">Tyroo Digital — Task Assigned</h2>
              </div>
              <div style="background:#f8fafc;padding:28px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;">
                <p>Hi <strong>${user.name}</strong>,</p>
                <p>A new task has been assigned to you by <strong>${session.user.name}</strong>.</p>
                <div style="background:#fff;border:1px solid #e2e8f0;border-left:4px solid ${pColor};border-radius:6px;padding:16px 20px;margin:16px 0;">
                  <h3 style="margin:0 0 8px;color:#1e293b;">${todo.title}</h3>
                  <p style="margin:0 0 4px;font-size:13px;"><strong>Priority:</strong> <span style="color:${pColor};">${todo.priority}</span></p>
                  <p style="margin:0 0 4px;font-size:13px;"><strong>Status:</strong> ${todo.status}</p>
                  ${dueLine}
                  ${todo.description ? `<p style="margin:12px 0 0;font-size:13px;color:#475569;">${todo.description}</p>` : ""}
                </div>
                <p style="font-size:13px;color:#64748b;">Log in to the Tyroo Publisher Tracker to view and update this task.</p>
                <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
                <p style="margin:0;font-size:12px;color:#94a3b8;">Tyroo Digital · Publisher Partnerships Team</p>
              </div>
            </div>`,
        });
      } catch {}
    }
  }

  return NextResponse.json(todo, { status: 201 });
}

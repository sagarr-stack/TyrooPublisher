import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.title?.trim()) return NextResponse.json({ error: "Title is required" }, { status: 400 });

  const assigneeIds: string[] = Array.isArray(body.assigneeIds) ? body.assigneeIds : [];

  const todo = await prisma.todo.update({
    where: { id: params.id },
    data: {
      title: body.title.trim(),
      description: body.description?.trim() || null,
      priority: body.priority || "Medium",
      status: body.status || "Open",
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      assignees: {
        deleteMany: {},
        create: assigneeIds.map((userId) => ({ userId })),
      },
    },
    include: {
      createdBy: { select: { id: true, name: true, email: true } },
      assignees: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  return NextResponse.json(todo);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.todo.update({ where: { id: params.id }, data: { deleted: true } });
  return NextResponse.json({ ok: true });
}

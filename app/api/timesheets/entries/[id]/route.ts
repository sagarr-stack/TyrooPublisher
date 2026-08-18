import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();

  const data: Record<string, unknown> = {};
  if (body.accountName !== undefined) data.accountName = body.accountName?.trim() || null;
  if (body.activity !== undefined) data.activity = body.activity?.trim() || null;
  if (body.timeMinutes !== undefined) data.timeMinutes = Number(body.timeMinutes) || 0;
  if (body.publisher !== undefined) data.publisher = body.publisher?.trim() || null;
  if (body.publisherNames !== undefined) data.publisherNames = body.publisherNames?.trim() || null;
  if (body.notes !== undefined) data.notes = body.notes?.trim() || null;
  if (body.sortOrder !== undefined) data.sortOrder = Number(body.sortOrder);

  const entry = await prisma.timesheetEntry.update({
    where: { id: params.id },
    data,
  });

  return NextResponse.json(entry);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.timesheetEntry.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}

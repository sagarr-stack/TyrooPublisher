import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();

  const entry = await prisma.timesheetEntry.update({
    where: { id: params.id },
    data: {
      accountName: body.accountName?.trim() || null,
      activity: body.activity?.trim() || null,
      timeMinutes: Number(body.timeMinutes) || 0,
      publisher: body.publisher?.trim() || null,
      publisherNames: body.publisherNames?.trim() || null,
      notes: body.notes?.trim() || null,
    },
  });

  return NextResponse.json(entry);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.timesheetEntry.delete({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}

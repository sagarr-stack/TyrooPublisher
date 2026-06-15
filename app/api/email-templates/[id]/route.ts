import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.name?.trim()) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (!body.subject?.trim()) return NextResponse.json({ error: "Subject is required" }, { status: 400 });
  if (!body.body?.trim()) return NextResponse.json({ error: "Body is required" }, { status: 400 });

  if (body.isDefault) {
    await prisma.emailTemplate.updateMany({ where: { status: 1, NOT: { id: params.id } }, data: { isDefault: false } });
  }

  const template = await prisma.emailTemplate.update({
    where: { id: params.id },
    data: {
      name: body.name.trim(),
      category: body.category?.trim() || null,
      subject: body.subject.trim(),
      body: body.body.trim(),
      isDefault: Boolean(body.isDefault),
    },
  });
  return NextResponse.json(template);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.emailTemplate.update({ where: { id: params.id }, data: { status: 0 } });
  return NextResponse.json({ ok: true });
}

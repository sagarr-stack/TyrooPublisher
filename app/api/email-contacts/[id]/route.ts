import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.fullName?.trim()) {
    return NextResponse.json({ error: "Full name is required" }, { status: 400 });
  }

  if (body.isDefault) {
    await prisma.emailContact.updateMany({ where: { status: 1, NOT: { id: params.id } }, data: { isDefault: false } });
  }

  const contact = await prisma.emailContact.update({
    where: { id: params.id },
    data: {
      fullName: body.fullName.trim(),
      email: body.email?.trim() || "",
      phone: body.phone?.trim() || null,
      designation: body.designation?.trim() || null,
      department: body.department?.trim() || null,
      linkedin: body.linkedin?.trim() || null,
      isDefault: Boolean(body.isDefault),
    },
  });
  return NextResponse.json(contact);
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prisma.emailContact.update({ where: { id: params.id }, data: { status: 0 } });
  return NextResponse.json({ ok: true });
}

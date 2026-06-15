import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const contacts = await prisma.emailContact.findMany({
    where: { status: 1 },
    orderBy: [{ isDefault: "desc" }, { fullName: "asc" }],
  });
  return NextResponse.json(contacts);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  if (!body.fullName?.trim()) {
    return NextResponse.json({ error: "Full name is required" }, { status: 400 });
  }

  if (body.isDefault) {
    await prisma.emailContact.updateMany({ where: { status: 1 }, data: { isDefault: false } });
  }

  const contact = await prisma.emailContact.create({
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
  return NextResponse.json(contact, { status: 201 });
}

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const records = await prisma.publisherOutreach.findMany({
    where: { status: 1 },
    include: { createdBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(records);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = await req.json();
  const record = await prisma.publisherOutreach.create({
    data: {
      companyName: data.companyName,
      contactName: data.contactName || null,
      emailId: data.emailId || null,
      phoneNumber: data.phoneNumber || null,
      website: data.website || null,
      vertical: data.vertical || null,
      trafficType: data.trafficType || null,
      stage: data.stage || null,
      priority: data.priority || null,
      notes: data.notes || null,
      followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
      lastContact: data.lastContact ? new Date(data.lastContact) : null,
      createdById: session.user.id,
    },
  });
  return NextResponse.json(record);
}

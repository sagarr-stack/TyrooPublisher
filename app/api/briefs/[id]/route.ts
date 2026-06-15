import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await req.json();
  const brief = await prisma.brief.update({
    where: { id: params.id },
    data: {
      ...data,
      briefDate: data.briefDate ? new Date(data.briefDate) : undefined,
      briefRevertDate: data.briefRevertDate ? new Date(data.briefRevertDate) : undefined,
      planSharedDate: data.planSharedDate ? new Date(data.planSharedDate) : undefined,
      campaignStartedDate: data.campaignStartedDate ? new Date(data.campaignStartedDate) : undefined,
    },
  });
  return NextResponse.json(brief);
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await prisma.brief.update({ where: { id: params.id }, data: { status: 0 } });
  return NextResponse.json({ ok: true });
}

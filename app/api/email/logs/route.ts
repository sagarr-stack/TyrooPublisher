import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const logs = await prisma.emailLog.findMany({
    include: { sentBy: { select: { name: true, email: true } } },
    orderBy: { sentAt: "desc" },
    take: 200,
  });
  return NextResponse.json(logs);
}

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const reports = await prisma.clientReport.findMany({
    where: { status: 1 },
    orderBy: { uploadedAt: "desc" },
  });
  return NextResponse.json(reports);
}

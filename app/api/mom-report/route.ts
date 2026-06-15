import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const reports = await prisma.mOMReport.findMany({
    where: { status: 1 },
    include: {
      publisher: { select: { id: true, companyName: true, trackierId: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(reports);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await req.json();
  const report = await prisma.mOMReport.create({
    data: {
      campaign: data.campaign,
      publisherId: data.publisherId,
      model: data.model,
      gwp: data.gwp ?? null,
      percentage: data.percentage ?? null,
      budget: data.budget ?? null,
      units: data.units ?? null,
      rpa: data.rpa ?? null,
      cpa: data.cpa ?? null,
      cost: data.cost ?? null,
      margin: data.margin ?? null,
      marginPct: data.marginPct ?? null,
      ioStatus: data.ioStatus || null,
      poStatus: data.poStatus || null,
      budgetSent: data.budgetSent ?? false,
      liveStatus: data.liveStatus ?? false,
      dailyDiscussion: data.dailyDiscussion ?? false,
      remarks: data.remarks || null,
      createdById: session.user.id,
    },
  });
  return NextResponse.json(report);
}

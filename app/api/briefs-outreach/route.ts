import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const briefId = new URL(req.url).searchParams.get("briefId");
  const outreach = await prisma.briefOutreach.findMany({
    where: { status: 1, ...(briefId ? { briefId } : {}) },
    include: {
      brief: { select: { id: true, campaign: true, emailSubject: true } },
      publisher: { select: { id: true, companyName: true, emailId: true, phoneNumber: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(outreach);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await req.json();
  const record = await prisma.briefOutreach.create({
    data: {
      briefId: data.briefId,
      publisherId: data.publisherId,
      campaignBriefEmails: data.campaignBriefEmails || null,
      briefStage: data.briefStage || "Check",
      date: data.date ? new Date(data.date) : null,
      emailReachout: data.emailReachout ?? true,
      emailStatus: data.emailStatus || null,
      emailSuccess: data.emailSuccess ?? null,
      callReachout: data.callReachout ?? null,
      callStatus: data.callStatus || null,
      callSuccess: data.callSuccess ?? null,
      comments: data.comments || null,
      notConnectedReason: data.notConnectedReason || null,
      rejectedReason: data.rejectedReason || null,
    },
  });
  return NextResponse.json(record);
}

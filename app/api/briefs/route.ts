import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const briefs = await prisma.brief.findMany({
    where: { status: 1 },
    include: { createdBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(briefs);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const data = await req.json();
  const brief = await prisma.brief.create({
    data: {
      client: data.client,
      salesPOC: data.salesPOC,
      campaign: data.campaign,
      agency: data.agency || null,
      briefDate: data.briefDate ? new Date(data.briefDate) : null,
      emailSubject: data.emailSubject || null,
      model: data.model || null,
      kpi: data.kpi || null,
      monthlyBudget: data.monthlyBudget || null,
      duration: data.duration || null,
      channels: data.channels || null,
      targeting: data.targeting || null,
      clientBrief: data.clientBrief || null,
      publisherBrief: data.publisherBrief || null,
      publisherBriefSent: data.publisherBriefSent || null,
      feasibilityCheck: data.feasibilityCheck || null,
      briefRevertDate: data.briefRevertDate ? new Date(data.briefRevertDate) : null,
      planSharedDate: data.planSharedDate ? new Date(data.planSharedDate) : null,
      commentsPubTeam: data.commentsPubTeam || null,
      campaignStartedDate: data.campaignStartedDate ? new Date(data.campaignStartedDate) : null,
      commentsSalesTeam: data.commentsSalesTeam || null,
      briefStatus: data.briefStatus || null,
      trackierIdIfLive: data.trackierIdIfLive || null,
      trackerId: data.trackerId || null,
      createdById: session.user.id,
    },
  });

  // Auto-create outreach records for all publishers if Doable or In-Process
  if (data.feasibilityCheck === "Doable" || data.feasibilityCheck === "In-Process") {
    const publishers = await prisma.publisher.findMany({ where: { status: 1 } });
    for (const pub of publishers) {
      await prisma.briefOutreach.create({
        data: {
          briefId: brief.id,
          publisherId: pub.id,
          campaignBriefEmails: data.emailSubject || "",
          briefStage: "Check",
          emailReachout: true,
        },
      });
    }
  }

  return NextResponse.json(brief);
}

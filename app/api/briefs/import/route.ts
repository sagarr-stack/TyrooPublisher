import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const maxDuration = 60;

function isRealId(id: unknown): boolean {
  const s = String(id ?? "").trim();
  return s !== "" && s !== "AUTO" && !s.startsWith("(paste");
}

function str(v: unknown): string { return String(v ?? "").trim(); }
function strOrNull(v: unknown): string | null { const s = str(v); return s || null; }

function toDate(v: unknown): Date | null {
  if (!v || v === "") return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows, mode } = await req.json();
  let updated = 0, created = 0, skipped = 0;
  const errors: string[] = [];

  type Row = {
    client: string; salesPOC: string; campaign: string;
    agency: string | null; briefDate: Date | null; emailSubject: string | null;
    model: string | null; kpi: string | null; monthlyBudget: string | null;
    duration: string | null; channels: string | null; targeting: string | null;
    clientBrief: string | null; publisherBrief: string | null; publisherBriefSent: string | null;
    feasibilityCheck: string | null; briefRevertDate: Date | null; planSharedDate: Date | null;
    commentsPubTeam: string | null; campaignStartedDate: Date | null;
    commentsSalesTeam: string | null; briefStatus: string | null;
    trackierIdIfLive: string | null; trackerId: string | null;
  };
  const createData: (Row & { createdById: string })[] = [];
  const updateItems: { id: string; data: Row }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const client = str(row.client);
    const campaign = str(row.campaign);
    if (!client || !campaign) {
      errors.push(`Row ${i + 1}: "Client" and "Campaign" are required`);
      skipped++;
      continue;
    }

    const data: Row = {
      client,
      salesPOC: str(row.salesPOC),
      campaign,
      agency: strOrNull(row.agency),
      briefDate: toDate(row.briefDate),
      emailSubject: strOrNull(row.emailSubject),
      model: strOrNull(row.model),
      kpi: strOrNull(row.kpi),
      monthlyBudget: strOrNull(row.monthlyBudget),
      duration: strOrNull(row.duration),
      channels: strOrNull(row.channels),
      targeting: strOrNull(row.targeting),
      clientBrief: strOrNull(row.clientBrief),
      publisherBrief: strOrNull(row.publisherBrief),
      publisherBriefSent: strOrNull(row.publisherBriefSent),
      feasibilityCheck: strOrNull(row.feasibilityCheck),
      briefRevertDate: toDate(row.briefRevertDate),
      planSharedDate: toDate(row.planSharedDate),
      commentsPubTeam: strOrNull(row.commentsPubTeam),
      campaignStartedDate: toDate(row.campaignStartedDate),
      commentsSalesTeam: strOrNull(row.commentsSalesTeam),
      briefStatus: strOrNull(row.briefStatus),
      trackierIdIfLive: strOrNull(row.trackierIdIfLive),
      trackerId: strOrNull(row.trackerId),
    };

    if (mode === "update" && isRealId(row.id)) {
      updateItems.push({ id: str(row.id), data });
    } else {
      if (mode === "update" && !isRealId(row.id)) {
        errors.push(`Row ${i + 1} (${client}): no valid ID — inserted as new`);
      }
      createData.push({ ...data, createdById: session.user.id });
    }
  }

  if (createData.length > 0) {
    try {
      await prisma.brief.createMany({ data: createData, skipDuplicates: true });
      created = createData.length;
    } catch (e) {
      errors.push(`Bulk create failed: ${(e as Error).message}`);
      skipped += createData.length;
    }
  }

  if (updateItems.length > 0) {
    try {
      await prisma.$transaction(
        updateItems.map(({ id, data }) => prisma.brief.update({ where: { id }, data })),
      );
      updated = updateItems.length;
    } catch {
      for (const { id, data } of updateItems) {
        try {
          await prisma.brief.update({ where: { id }, data });
          updated++;
        } catch {
          errors.push(`ID ${id.slice(0, 8)}…: record not found`);
          skipped++;
        }
      }
    }
  }

  return NextResponse.json({ updated, created, skipped, errors });
}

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

function toFloat(v: unknown): number | null {
  if (v === "" || v == null) return null;
  const n = parseFloat(String(v));
  return isNaN(n) ? null : n;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows, mode } = await req.json();
  let updated = 0, created = 0, skipped = 0;
  const errors: string[] = [];

  // Pre-fetch all active publishers once to avoid N lookups
  const allPublishers = await prisma.publisher.findMany({
    where: { status: 1 },
    select: { id: true, companyName: true },
  });

  function resolvePublisher(name: string): string | null {
    if (!name) return null;
    const norm = name.toLowerCase();
    const match = allPublishers.find((p) => p.companyName.toLowerCase().includes(norm));
    return match?.id ?? null;
  }

  type UpdateItem = { id: string; data: Record<string, unknown> };
  type CreateItem = { campaign: string; publisherId: string; model: string; budget: number | null; units: number | null; rpa: number | null; cpa: number | null; cost: number | null; margin: number | null; marginPct: number | null; ioStatus: string | null; poStatus: string | null; remarks: string | null; createdById: string };

  const createData: CreateItem[] = [];
  const updateItems: UpdateItem[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    if (mode === "update" && isRealId(row.id)) {
      const updateData: Record<string, unknown> = {};
      if (row.campaign != null) updateData.campaign = str(row.campaign);
      if (row.model != null) updateData.model = str(row.model);
      if (row.budget != null) updateData.budget = toFloat(row.budget);
      if (row.units != null) updateData.units = toFloat(row.units);
      if (row.rpa != null) updateData.rpa = toFloat(row.rpa);
      if (row.cpa != null) updateData.cpa = toFloat(row.cpa);
      if (row.cost != null) updateData.cost = toFloat(row.cost);
      if (row.margin != null) updateData.margin = toFloat(row.margin);
      if (row.marginPct != null) updateData.marginPct = toFloat(row.marginPct);
      if (row.ioStatus != null) updateData.ioStatus = strOrNull(row.ioStatus);
      if (row.poStatus != null) updateData.poStatus = strOrNull(row.poStatus);
      if (row.remarks != null) updateData.remarks = strOrNull(row.remarks);

      const pubName = str(row.publisher);
      if (pubName) {
        const pubId = resolvePublisher(pubName);
        if (pubId) updateData.publisherId = pubId;
        else errors.push(`Row ${i + 1}: publisher "${pubName}" not found — publisher field not updated`);
      }

      if (Object.keys(updateData).length === 0) {
        errors.push(`Row ${i + 1}: no fields to update`);
        skipped++;
        continue;
      }
      updateItems.push({ id: str(row.id), data: updateData });
    } else {
      const pubName = str(row.publisher);
      const pubId = resolvePublisher(pubName);
      if (!pubId) {
        errors.push(`Row ${i + 1}: publisher "${pubName || "(blank)"}" not found — row skipped`);
        skipped++;
        continue;
      }
      const campaign = str(row.campaign);
      if (!campaign) {
        errors.push(`Row ${i + 1}: "Campaign" is required`);
        skipped++;
        continue;
      }
      if (mode === "update" && !isRealId(row.id)) {
        errors.push(`Row ${i + 1} (${campaign}): no valid ID — inserted as new`);
      }
      createData.push({
        campaign,
        publisherId: pubId,
        model: str(row.model) || "Leads",
        budget: toFloat(row.budget),
        units: toFloat(row.units),
        rpa: toFloat(row.rpa),
        cpa: toFloat(row.cpa),
        cost: toFloat(row.cost),
        margin: toFloat(row.margin),
        marginPct: toFloat(row.marginPct),
        ioStatus: strOrNull(row.ioStatus),
        poStatus: strOrNull(row.poStatus),
        remarks: strOrNull(row.remarks),
        createdById: session.user.id,
      });
    }
  }

  if (createData.length > 0) {
    try {
      await prisma.mOMReport.createMany({ data: createData, skipDuplicates: true });
      created = createData.length;
    } catch (e) {
      errors.push(`Bulk create failed: ${(e as Error).message}`);
      skipped += createData.length;
    }
  }

  if (updateItems.length > 0) {
    try {
      await prisma.$transaction(
        updateItems.map(({ id, data }) => prisma.mOMReport.update({ where: { id }, data })),
      );
      updated = updateItems.length;
    } catch {
      for (const { id, data } of updateItems) {
        try {
          await prisma.mOMReport.update({ where: { id }, data });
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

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
    companyName: string; contactName: string | null; emailId: string | null;
    phoneNumber: string | null; website: string | null; vertical: string | null;
    trafficType: string | null; category: string | null; city: string | null;
    preferredModel: string | null; fitScore: number | null;
    stage: string | null; priority: string | null; notes: string | null;
    followUpDate: Date | null; lastContact: Date | null;
  };
  const createData: (Row & { createdById: string })[] = [];
  const updateItems: { id: string; data: Row }[] = [];

  function numOrNull(v: unknown): number | null {
    const n = Number(v);
    return (v !== null && v !== "" && !isNaN(n)) ? n : null;
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const companyName = str(row.companyName);
    if (!companyName) {
      errors.push(`Row ${i + 1}: "Company Name" is required`);
      skipped++;
      continue;
    }

    const data: Row = {
      companyName,
      contactName: strOrNull(row.contactName),
      emailId: strOrNull(row.emailId),
      phoneNumber: strOrNull(row.phoneNumber),
      website: strOrNull(row.website),
      vertical: strOrNull(row.vertical),
      trafficType: strOrNull(row.trafficType),
      category: strOrNull(row.category),
      city: strOrNull(row.city),
      preferredModel: strOrNull(row.preferredModel),
      fitScore: numOrNull(row.fitScore),
      stage: strOrNull(row.stage),
      priority: strOrNull(row.priority),
      notes: strOrNull(row.notes),
      followUpDate: toDate(row.followUpDate),
      lastContact: toDate(row.lastContact),
    };

    if (mode === "update" && isRealId(row.id)) {
      updateItems.push({ id: str(row.id), data });
    } else {
      if (mode === "update" && !isRealId(row.id)) {
        errors.push(`Row ${i + 1} (${companyName}): no valid ID — inserted as new`);
      }
      createData.push({ ...data, createdById: session.user.id });
    }
  }

  if (createData.length > 0) {
    try {
      await prisma.publisherOutreach.createMany({ data: createData, skipDuplicates: true });
      created = createData.length;
    } catch (e) {
      errors.push(`Bulk create failed: ${(e as Error).message}`);
      skipped += createData.length;
    }
  }

  if (updateItems.length > 0) {
    try {
      await prisma.$transaction(
        updateItems.map(({ id, data }) => prisma.publisherOutreach.update({ where: { id }, data })),
      );
      updated = updateItems.length;
    } catch {
      for (const { id, data } of updateItems) {
        try {
          await prisma.publisherOutreach.update({ where: { id }, data });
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

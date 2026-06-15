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

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { rows, mode } = await req.json();
  let updated = 0, created = 0, skipped = 0;
  const errors: string[] = [];

  type Row = { companyName: string; publisherContactName: string | null; emailId: string; phoneNumber: string | null; trackierName: string | null; trackierId: string | null; publisherNomenclature: string | null; };
  const createData: (Row & { createdById: string })[] = [];
  const updateItems: { id: string; data: Row }[] = [];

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
      publisherContactName: strOrNull(row.publisherContactName),
      emailId: str(row.emailId),
      phoneNumber: strOrNull(row.phoneNumber),
      trackierName: strOrNull(row.trackierName),
      trackierId: strOrNull(row.trackierId),
      publisherNomenclature: strOrNull(row.publisherNomenclature),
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
      await prisma.publisher.createMany({ data: createData, skipDuplicates: true });
      created = createData.length;
    } catch (e) {
      errors.push(`Bulk create failed: ${(e as Error).message}`);
      skipped += createData.length;
    }
  }

  if (updateItems.length > 0) {
    try {
      await prisma.$transaction(
        updateItems.map(({ id, data }) => prisma.publisher.update({ where: { id }, data })),
      );
      updated = updateItems.length;
    } catch {
      for (const { id, data } of updateItems) {
        try {
          await prisma.publisher.update({ where: { id }, data });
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

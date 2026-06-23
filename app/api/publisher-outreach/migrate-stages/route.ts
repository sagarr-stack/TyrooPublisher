import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

// One-time migration: maps old stage values to the new BD Pipeline stage names.
// Safe to call multiple times — only updates records with old stage values.
const STAGE_MAP: Record<string, string> = {
  "Lead":        "To Contact",
  "Interested":  "Meeting Scheduled",
  "Negotiating": "Negotiation",
};

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let migrated = 0;
  for (const [oldStage, newStage] of Object.entries(STAGE_MAP)) {
    const result = await prisma.publisherOutreach.updateMany({
      where: { stage: oldStage, status: 1 },
      data: { stage: newStage },
    });
    migrated += result.count;
  }

  return NextResponse.json({ migrated });
}

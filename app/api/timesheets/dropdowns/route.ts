import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const DEFAULTS: Record<string, string[]> = {
  status: ["Working", "Leave", "Holiday", "Weekend"],
  accountName: [
    "Publisher BD",
    "IDFC CC",
    "New Client Call",
    "Internal meetings",
    "Non Client Work",
    "Other Campaigns",
    "Tetr CPL",
    "New Client",
    "Acko Car",
    "Poonawala Fincorp",
  ],
  activity: [
    "Tracker Updation",
    "Publisher Analysis",
    "Budget & Optimisation",
    "Pub communication",
    "New Client Discussion",
    "Internal Sales Collaboration",
    "Report Updation",
    "Others",
    "Purchase Report",
    "Internal Discussion",
    "Client Communication (WA/Mail)",
    "Internal - PPT / Marketing",
    "Client Call",
    "Attending Townhall",
  ],
  publisher: [
    "Multiple",
    "Specific",
    "Not Applicable",
    "TOI",
    "Affalliances",
    "MagicBid.ai",
    "CouponZania",
    "NW18",
    "Couponzguru",
    "Coupondunia",
    "Vantage Circle",
    "Parity Cube",
    "OLA Electric",
    "upGrad",
    "MyUnidays",
    "Wishlink",
    "PopBrain",
    "Digit",
    "Grynow",
    "Slash Voyager",
    "TCB",
    "GrabOn",
    "Starbuzz.AI",
    "Symbaloo",
    "Talky Media",
    "App-up",
    "xoxoday",
  ],
};

// GET /api/timesheets/dropdowns — returns all types with values
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Check if dropdowns are seeded; if not, seed them
  const existingCount = await prisma.timesheetDropdown.count();
  if (existingCount === 0) {
    const rows: { type: string; value: string; sortOrder: number }[] = [];
    for (const [type, values] of Object.entries(DEFAULTS)) {
      values.forEach((v, i) => rows.push({ type, value: v, sortOrder: i }));
    }
    if (rows.length > 0) {
      await prisma.timesheetDropdown.createMany({ data: rows, skipDuplicates: true });
    }
  }

  const all = await prisma.timesheetDropdown.findMany({
    where: { status: 1 },
    orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
  });

  const grouped: Record<string, { id: string; value: string }[]> = {
    status: [],
    accountName: [],
    activity: [],
    publisher: [],
  };

  for (const row of all) {
    if (!grouped[row.type]) grouped[row.type] = [];
    grouped[row.type].push({ id: row.id, value: row.value });
  }

  return NextResponse.json(grouped);
}

// POST /api/timesheets/dropdowns — add new option
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { type, value } = body;

  if (!type || !value?.trim()) return NextResponse.json({ error: "type and value required" }, { status: 400 });

  const existing = await prisma.timesheetDropdown.findUnique({
    where: { type_value: { type, value: value.trim() } },
  });

  if (existing) {
    if (existing.status === 0) {
      const updated = await prisma.timesheetDropdown.update({
        where: { id: existing.id },
        data: { status: 1 },
      });
      return NextResponse.json(updated);
    }
    return NextResponse.json({ error: "Already exists" }, { status: 409 });
  }

  const count = await prisma.timesheetDropdown.count({ where: { type } });
  const dropdown = await prisma.timesheetDropdown.create({
    data: { type, value: value.trim(), sortOrder: count },
  });

  return NextResponse.json(dropdown, { status: 201 });
}

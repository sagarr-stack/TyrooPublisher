import { NextRequest, NextResponse } from "next/server";
import {
  publisherTemplate,
  campaignTemplate,
  briefTemplate,
  momReportTemplate,
  pubOutreachTemplate,
  briefOutreachTemplate,
} from "@/lib/templates";
import { prisma } from "@/lib/db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GENERATORS: Record<string, () => Promise<any>> = {
  publishers:           publisherTemplate,
  campaigns:            campaignTemplate,
  "mom-report":         momReportTemplate,
  "publisher-outreach": pubOutreachTemplate,
  "briefs-outreach":    briefOutreachTemplate,
};

const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(_: NextRequest, { params }: { params: { entity: string } }) {
  const { entity } = params;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any;

  if (entity === "briefs") {
    // Fetch dynamic dropdown values from DB
    const [pocs, models] = await Promise.all([
      prisma.salesPOC.findMany({ where: { status: 1 }, select: { name: true }, orderBy: { name: "asc" } }),
      prisma.briefModel.findMany({ where: { status: 1 }, select: { name: true }, orderBy: { name: "asc" } }),
    ]);
    raw = await briefTemplate(pocs.map((p) => p.name), models.map((m) => m.name));
  } else {
    const gen = GENERATORS[entity];
    if (!gen) return NextResponse.json({ error: "Unknown template" }, { status: 404 });
    raw = await gen();
  }

  const blob = new Blob([raw], { type: MIME });

  return new NextResponse(blob, {
    headers: {
      "Content-Type": MIME,
      "Content-Disposition": `attachment; filename="${entity}_import_template.xlsx"`,
      "Cache-Control": "no-cache",
    },
  });
}

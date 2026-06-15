import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const by = searchParams.get("by");          // "campaign" | "publisher"
  const id = searchParams.get("id") || "";

  if (!by || !id) {
    // Return meta: last sync info
    const count = await prisma.trackierStat.count();
    const latest = count > 0 ? await prisma.trackierStat.findFirst({ orderBy: { syncedAt: "desc" } }) : null;
    return NextResponse.json({ count, syncedAt: latest?.syncedAt ?? null, dateStart: latest?.dateStart, dateEnd: latest?.dateEnd });
  }

  if (by === "campaign") {
    // Publishers for a given campaign
    const rows = await prisma.trackierStat.groupBy({
      by: ["publisherId", "publisherName"],
      where: { campaignId: id },
      _sum: { clicks: true, conversions: true, revenue: true, payout: true },
      orderBy: { _sum: { clicks: "desc" } },
    });
    return NextResponse.json(rows.map((r) => ({
      id: r.publisherId,
      name: r.publisherName,
      clicks: r._sum.clicks ?? 0,
      conversions: r._sum.conversions ?? 0,
      revenue: r._sum.revenue ?? 0,
      payout: r._sum.payout ?? 0,
    })));
  }

  if (by === "publisher") {
    // Campaigns for a given publisher
    const rows = await prisma.trackierStat.groupBy({
      by: ["campaignId", "campaignName"],
      where: { publisherId: id },
      _sum: { clicks: true, conversions: true, revenue: true, payout: true },
      orderBy: { _sum: { clicks: "desc" } },
    });
    return NextResponse.json(rows.map((r) => ({
      id: r.campaignId,
      name: r.campaignName,
      clicks: r._sum.clicks ?? 0,
      conversions: r._sum.conversions ?? 0,
      revenue: r._sum.revenue ?? 0,
      payout: r._sum.payout ?? 0,
    })));
  }

  return NextResponse.json({ error: "Invalid by param" }, { status: 400 });
}

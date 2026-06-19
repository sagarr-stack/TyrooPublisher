import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const by   = searchParams.get("by");
  const id   = searchParams.get("id") || "";

  // ── Meta / sync info ──────────────────────────────────────────────────────
  if (!type && !by) {
    const [statCount, campCount, pubCount, latest] = await Promise.all([
      prisma.trackierStat.count(),
      prisma.trackierCampaign.count(),
      prisma.trackierPublisher.count(),
      prisma.trackierStat.findFirst({ orderBy: { syncedAt: "desc" } }),
    ]);
    return NextResponse.json({
      statCount, campCount, pubCount,
      syncedAt:  latest?.syncedAt ?? null,
      dateStart: latest?.dateStart ?? null,
      dateEnd:   latest?.dateEnd   ?? null,
      hasData:   statCount > 0 || campCount > 0 || pubCount > 0,
    });
  }

  // ── Campaigns list ────────────────────────────────────────────────────────
  if (type === "campaigns") {
    const rows = await prisma.trackierCampaign.findMany({ orderBy: { title: "asc" } });
    return NextResponse.json(rows);
  }

  // ── Publishers list ───────────────────────────────────────────────────────
  if (type === "publishers") {
    const rows = await prisma.trackierPublisher.findMany({ orderBy: { company: "asc" } });
    return NextResponse.json(rows);
  }

  // ── Aggregate stats (by publisher + by campaign) ──────────────────────────
  if (type === "stats") {
    const [byPub, byCamp, meta] = await Promise.all([
      prisma.trackierStat.groupBy({
        by: ["publisherId", "publisherName"],
        _sum: { clicks: true, conversions: true, revenue: true, payout: true },
        orderBy: { _sum: { clicks: "desc" } },
      }),
      prisma.trackierStat.groupBy({
        by: ["campaignId", "campaignName"],
        _sum: { clicks: true, conversions: true, revenue: true, payout: true },
        orderBy: { _sum: { clicks: "desc" } },
      }),
      prisma.trackierStat.findFirst({ orderBy: { syncedAt: "desc" } }),
    ]);
    return NextResponse.json({
      byPublisher: byPub.map(r => ({
        id: r.publisherId, name: r.publisherName,
        clicks: r._sum.clicks ?? 0, conversions: r._sum.conversions ?? 0,
        revenue: r._sum.revenue ?? 0, payout: r._sum.payout ?? 0,
      })),
      byCampaign: byCamp.map(r => ({
        id: r.campaignId, name: r.campaignName,
        clicks: r._sum.clicks ?? 0, conversions: r._sum.conversions ?? 0,
        revenue: r._sum.revenue ?? 0, payout: r._sum.payout ?? 0,
      })),
      dateStart: meta?.dateStart ?? null,
      dateEnd:   meta?.dateEnd   ?? null,
    });
  }

  // ── Tree drill-down: publishers for a campaign ────────────────────────────
  if (by === "campaign" && id) {
    const rows = await prisma.trackierStat.groupBy({
      by: ["publisherId", "publisherName"],
      where: { campaignId: id },
      _sum: { clicks: true, conversions: true, revenue: true, payout: true },
      orderBy: { _sum: { clicks: "desc" } },
    });
    return NextResponse.json(rows.map(r => ({
      id: r.publisherId, name: r.publisherName,
      clicks: r._sum.clicks ?? 0, conversions: r._sum.conversions ?? 0,
      revenue: r._sum.revenue ?? 0, payout: r._sum.payout ?? 0,
    })));
  }

  // ── Tree drill-down: campaigns for a publisher ────────────────────────────
  if (by === "publisher" && id) {
    const rows = await prisma.trackierStat.groupBy({
      by: ["campaignId", "campaignName"],
      where: { publisherId: id },
      _sum: { clicks: true, conversions: true, revenue: true, payout: true },
      orderBy: { _sum: { clicks: "desc" } },
    });
    return NextResponse.json(rows.map(r => ({
      id: r.campaignId, name: r.campaignName,
      clicks: r._sum.clicks ?? 0, conversions: r._sum.conversions ?? 0,
      revenue: r._sum.revenue ?? 0, payout: r._sum.payout ?? 0,
    })));
  }

  return NextResponse.json({ error: "Invalid params" }, { status: 400 });
}

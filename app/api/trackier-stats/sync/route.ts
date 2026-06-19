import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const maxDuration = 60;

function num(v: unknown) { const n = Number(v); return isNaN(n) ? 0 : n; }

function pickArray(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (!data || typeof data !== "object") return [];
  for (const val of Object.values(data as object)) {
    if (Array.isArray(val) && val.length > 0) return val as Record<string, unknown>[];
    if (val && typeof val === "object") { const n = pickArray(val); if (n.length) return n; }
  }
  return [];
}

async function tkFetch(baseUrl: string, apiKey: string, path: string, qs: URLSearchParams) {
  const url = `${baseUrl}/${path}?${qs}`;
  try {
    const res = await fetch(url, {
      headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

type SyncRow = {
  campaignId: string; campaignName: string;
  publisherId: string; publisherName: string;
  clicks: number; conversions: number; revenue: number; payout: number;
  dateStart: string; dateEnd: string;
};

function isFiltered(returnedSum: number, knownTotal: number) {
  // If known total is 0 we can't validate — accept
  if (knownTotal === 0) return true;
  // Accept if returned sum is within 130% of known total (small rounding ok, but not 2x+)
  return returnedSum <= knownTotal * 1.3;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { start, end } = await req.json();
  if (!start || !end) return NextResponse.json({ error: "start and end required" }, { status: 400 });

  const [keyRow, urlRow] = await Promise.all([
    prisma.setting.findUnique({ where: { key: "trackier_api_key" } }),
    prisma.setting.findUnique({ where: { key: "trackier_base_url" } }),
  ]);
  const apiKey = keyRow?.value?.trim();
  const baseUrl = (urlRow?.value?.trim() || "").replace(/\/$/, "");
  if (!apiKey || !baseUrl) return NextResponse.json({ error: "Trackier not configured" }, { status: 400 });

  const baseQs = new URLSearchParams({ start, end });

  // ── Fetch list data + aggregate totals in parallel ────────────────────────
  const [pubAggData, campAggData, campListData, pubListData] = await Promise.all([
    tkFetch(baseUrl, apiKey, "v2/reports/publisher", baseQs),
    tkFetch(baseUrl, apiKey, "v2/reports/campaign", baseQs),
    tkFetch(baseUrl, apiKey, "v2/campaigns", new URLSearchParams()),
    tkFetch(baseUrl, apiKey, "v2/publishers", new URLSearchParams()),
  ]);

  const pubTotals  = new Map<string, { name: string; clicks: number }>();
  const campTotals = new Map<string, { name: string; clicks: number }>();

  for (const r of pickArray(pubAggData)) {
    const pid = String(r.publisher_id ?? r.publisherId ?? r.affiliate_id ?? r.affiliateId ?? "");
    if (pid) pubTotals.set(pid, { name: String(r.publisher ?? r.affiliate ?? r.publisher_name ?? ""), clicks: num(r.clicks ?? r.click) });
  }
  for (const r of pickArray(campAggData)) {
    const cid = String(r.campaign_id ?? r.campaignId ?? r.offer_id ?? r.offerId ?? "");
    if (cid) campTotals.set(cid, { name: String(r.campaign ?? r.offer ?? r.campaign_name ?? r.title ?? ""), clicks: num(r.clicks ?? r.click) });
  }

  if (campTotals.size === 0 && pubTotals.size === 0) {
    return NextResponse.json({ error: "No data returned from Trackier" }, { status: 502 });
  }

  const rows: SyncRow[] = [];
  let source = "none";

  // ── Strategy 1: conversions endpoint (individual events with both dims) ──
  const convData = await tkFetch(baseUrl, apiKey, "v2/conversions", baseQs);
  const convRows  = pickArray(convData);
  const convHasBoth = convRows.length > 0 && convRows.some(r =>
    (r.publisher_id || r.affiliate_id || r.publisherId || r.affiliateId) &&
    (r.campaign_id  || r.offer_id     || r.campaignId  || r.offerId)
  );

  if (convHasBoth) {
    const map = new Map<string, SyncRow>();
    for (const r of convRows) {
      const cid = String(r.campaign_id ?? r.campaignId ?? r.offer_id ?? r.offerId ?? "");
      const pid = String(r.publisher_id ?? r.publisherId ?? r.affiliate_id ?? r.affiliateId ?? "");
      if (!cid || !pid) continue;
      const key = `${cid}||${pid}`;
      const cur = map.get(key) ?? {
        campaignId: cid, campaignName: String(r.campaign ?? r.offer ?? campTotals.get(cid)?.name ?? ""),
        publisherId: pid, publisherName: String(r.publisher ?? r.affiliate ?? pubTotals.get(pid)?.name ?? ""),
        clicks: 0, conversions: 0, revenue: 0, payout: 0, dateStart: start, dateEnd: end,
      };
      cur.clicks      += num(r.clicks ?? r.click ?? 0);
      cur.conversions += num(r.conversions ?? r.conversion ?? 1);
      cur.revenue     += num(r.revenue ?? r.sale_amount ?? r.saleAmount ?? 0);
      cur.payout      += num(r.payout ?? r.commission ?? 0);
      map.set(key, cur);
    }
    rows.push(...Array.from(map.values()));
    source = "conversions";
  }

  // ── Strategy 2: per-publisher campaign report (validate against pub totals) ──
  if (rows.length === 0 && pubTotals.size > 0) {
    const pubIds = Array.from(pubTotals.keys());
    let validatedCount = 0;
    for (let i = 0; i < pubIds.length; i += 5) {
      await Promise.all(pubIds.slice(i, i + 5).map(async (pid) => {
        const pubTotal = pubTotals.get(pid)!;
        const qs = new URLSearchParams({ start, end, publisher_id: pid, affiliate_id: pid });
        const data = await tkFetch(baseUrl, apiKey, "v2/reports/campaign", qs);
        if (!data) return;
        const campRows = pickArray(data);
        const sumClicks = campRows.reduce((s, r) => s + num(r.clicks ?? r.click), 0);
        if (!isFiltered(sumClicks, pubTotal.clicks)) return; // unfiltered — skip
        validatedCount++;
        for (const r of campRows) {
          const cid = String(r.campaign_id ?? r.campaignId ?? r.offer_id ?? r.offerId ?? "");
          if (!cid) continue;
          rows.push({
            campaignId: cid, campaignName: String(r.campaign ?? r.offer ?? campTotals.get(cid)?.name ?? ""),
            publisherId: pid, publisherName: pubTotal.name,
            clicks: num(r.clicks ?? r.click), conversions: num(r.conversions ?? r.conversion),
            revenue: num(r.revenue ?? r.sale_amount), payout: num(r.payout ?? r.commission),
            dateStart: start, dateEnd: end,
          });
        }
      }));
    }
    if (validatedCount > 0) source = "per-publisher";
  }

  // ── Strategy 3: per-campaign publisher report (validate against camp totals) ──
  if (rows.length === 0 && campTotals.size > 0) {
    const campIds = Array.from(campTotals.keys());
    let validatedCount = 0;
    for (let i = 0; i < campIds.length; i += 5) {
      await Promise.all(campIds.slice(i, i + 5).map(async (cid) => {
        const campTotal = campTotals.get(cid)!;
        const qs = new URLSearchParams({ start, end, campaign_id: cid, offer_id: cid });
        const data = await tkFetch(baseUrl, apiKey, "v2/reports/publisher", qs);
        if (!data) return;
        const pubRows = pickArray(data);
        const sumClicks = pubRows.reduce((s, r) => s + num(r.clicks ?? r.click), 0);
        if (!isFiltered(sumClicks, campTotal.clicks)) return; // unfiltered — skip
        validatedCount++;
        for (const r of pubRows) {
          const pid = String(r.publisher_id ?? r.publisherId ?? r.affiliate_id ?? r.affiliateId ?? "");
          if (!pid) continue;
          rows.push({
            campaignId: cid, campaignName: campTotal.name,
            publisherId: pid, publisherName: String(r.publisher ?? r.affiliate ?? pubTotals.get(pid)?.name ?? ""),
            clicks: num(r.clicks ?? r.click), conversions: num(r.conversions ?? r.conversion),
            revenue: num(r.revenue ?? r.sale_amount), payout: num(r.payout ?? r.commission),
            dateStart: start, dateEnd: end,
          });
        }
      }));
    }
    if (validatedCount > 0) source = "per-campaign";
  }

  // ── Store campaign + publisher lists ─────────────────────────────────────
  // JSON.parse(JSON.stringify(r)) produces a plain Prisma-compatible JsonValue
  const toJson = (r: Record<string, unknown>) => JSON.parse(JSON.stringify(r));

  const campListRows = pickArray(campListData).map(r => ({
    id:     String(r.id ?? r._id ?? ""),
    title:  String(r.title ?? r.name ?? r.campaign_name ?? r.campaignName ?? ""),
    status: String(r.status ?? ""),
    data:   toJson(r),
  })).filter(r => r.id);

  const pubListRows = pickArray(pubListData).map(r => ({
    id:      String(r.id ?? r._id ?? ""),
    name:    String(r.name ?? r.full_name ?? r.fullName ?? r.username ?? ""),
    company: String(r.company ?? r.company_name ?? r.companyName ?? r.affiliate_company ?? r.affiliateCompany ?? ""),
    status:  String(r.status ?? ""),
    data:    toJson(r),
  })).filter(r => r.id);

  // ── Wipe and insert all three tables atomically ───────────────────────────
  await prisma.$transaction([
    prisma.trackierStat.deleteMany({}),
    prisma.trackierCampaign.deleteMany({}),
    prisma.trackierPublisher.deleteMany({}),
  ]);

  await Promise.all([
    rows.length > 0 ? prisma.trackierStat.createMany({ data: rows }) : Promise.resolve(),
    campListRows.length > 0 ? prisma.trackierCampaign.createMany({ data: campListRows }) : Promise.resolve(),
    pubListRows.length > 0  ? prisma.trackierPublisher.createMany({ data: pubListRows })  : Promise.resolve(),
  ]);

  return NextResponse.json({
    ok: true,
    statRows: rows.length,
    campaigns: campListRows.length,
    publishers: pubListRows.length,
    source,
    dateStart: start,
    dateEnd: end,
  });
}

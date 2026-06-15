import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "campaigns";
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  const campaignId = searchParams.get("campaign_id");
  const publisherId = searchParams.get("publisher_id");

  const [keyRow, urlRow] = await Promise.all([
    prisma.setting.findUnique({ where: { key: "trackier_api_key" } }),
    prisma.setting.findUnique({ where: { key: "trackier_base_url" } }),
  ]);

  const apiKey = keyRow?.value?.trim();
  const baseUrl = (urlRow?.value?.trim() || "").replace(/\/$/, "");

  if (!apiKey) return NextResponse.json({ error: "Trackier API key not configured. Add it in Settings → Trackier Integration." }, { status: 400 });
  if (!baseUrl) return NextResponse.json({ error: "Trackier base URL not configured. Add it in Settings → Trackier Integration." }, { status: 400 });

  let path: string;
  if (type === "publishers") path = "v2/publishers";
  else if (type === "report_publisher") path = "v2/reports/publisher";
  else if (type === "report_campaign") path = "v2/reports/campaign";
  else if (type === "report_matrix") path = "v2/report";   // granular: rows have both publisher_id + campaign_id
  else path = "v2/campaigns";

  const qs = new URLSearchParams();
  if (start) qs.set("start", start);
  if (end) qs.set("end", end);
  // Send all known naming variants so at least one hits
  if (campaignId) {
    qs.set("campaign_id", campaignId);
    qs.set("offer_id", campaignId);
    qs.append("campaigns[]", campaignId);
  }
  if (publisherId) {
    qs.set("publisher_id", publisherId);
    qs.set("affiliate_id", publisherId);
    qs.append("publishers[]", publisherId);
  }
  const url = `${baseUrl}/${path}${qs.toString() ? `?${qs}` : ""}`;

  try {
    const res = await fetch(url, {
      headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30000),
    });

    const text = await res.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }

    if (!res.ok) {
      return NextResponse.json({ error: `Trackier returned ${res.status} for ${url}`, detail: data }, { status: res.status });
    }

    return NextResponse.json(data);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Could not reach Trackier at ${url}: ${msg}` }, { status: 502 });
  }
}

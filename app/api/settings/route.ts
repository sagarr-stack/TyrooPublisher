import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const ALLOWED_KEYS = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from", "email_cc", "trackier_api_key", "trackier_base_url"];

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rows = await prisma.setting.findMany({ where: { key: { in: ALLOWED_KEYS } } });
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  // Never expose the password in the response
  if (settings.smtp_pass) settings.smtp_pass = "••••••••";
  return NextResponse.json(settings);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const ops = [];

  for (const key of ALLOWED_KEYS) {
    if (!(key in body)) continue;
    // If password field is the masked placeholder, skip (don't overwrite with mask)
    if (key === "smtp_pass" && body[key] === "••••••••") continue;
    ops.push(
      prisma.setting.upsert({
        where: { key },
        update: { value: String(body[key] ?? "") },
        create: { key, value: String(body[key] ?? "") },
      })
    );
  }

  await prisma.$transaction(ops);
  return NextResponse.json({ ok: true });
}

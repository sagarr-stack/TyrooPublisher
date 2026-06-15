import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const keys = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from"];
  const rows = await prisma.setting.findMany({ where: { key: { in: keys } } });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));

  const host = s.smtp_host || process.env.SMTP_HOST || "";
  const port = s.smtp_port || process.env.SMTP_PORT || "587";
  const user = s.smtp_user || process.env.SMTP_USER || "";
  const pass = s.smtp_pass || process.env.SMTP_PASS || "";
  const from = s.smtp_from || process.env.SMTP_FROM || user;

  const configured = !!(user && pass);
  const maskedUser = user
    ? user.replace(/^(.)(.*)(@.*)$/, (_: string, a: string, b: string, c: string) => a + "*".repeat(Math.min(b.length, 5)) + c)
    : "";

  return NextResponse.json({
    configured,
    host: host || "smtp.gmail.com",
    port: parseInt(port) || 587,
    user: maskedUser,
    from: from || maskedUser,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { to, cc, bcc, subject, body, type, relatedId, attachment } = await req.json();

  try {
    const senderFrom = `"${session.user.name}" <${session.user.email}>`;
    await sendEmail({
      to, cc, bcc, subject, html: body, from: senderFrom,
      attachments: attachment ? [attachment] : undefined,
    });

    await prisma.emailLog.create({
      data: {
        sentById: session.user.id,
        sentTo: Array.isArray(to) ? to.join(",") : to,
        cc: cc || null,
        bcc: bcc || null,
        subject,
        body,
        type: type || null,
        relatedId: relatedId || null,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send email";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

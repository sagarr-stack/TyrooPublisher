import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await sendEmail({
      to: session.user.email,
      subject: "Tyroo Publisher Tracker — Test Email",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
          <div style="background: #0f172a; padding: 24px; border-radius: 8px 8px 0 0;">
            <h2 style="color: #fff; margin: 0; font-size: 20px;">Tyroo Digital</h2>
            <p style="color: #94a3b8; margin: 4px 0 0 0; font-size: 14px;">Email Configuration Test</p>
          </div>
          <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
            <div style="background: #dcfce7; border: 1px solid #86efac; border-radius: 6px; padding: 16px 20px; margin-bottom: 20px;">
              <p style="margin: 0; color: #166534; font-weight: 600;">✓ Email configuration is working correctly</p>
            </div>
            <p>This test email was sent to <strong>${session.user.email}</strong> from the Tyroo Publisher Tracker settings page.</p>
            <p style="color: #64748b; font-size: 13px; margin: 0;">Sent at ${new Date().toLocaleString()}</p>
          </div>
        </div>
      `,
    });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send test email";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

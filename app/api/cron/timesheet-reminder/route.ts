import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";

const NON_WORKING = ["Leave", "Holiday", "Weekend"];

// Runs at 05:00 UTC = 10:30 IST, Mon–Fri via vercel.json cron
export async function GET(req: NextRequest) {
  // Validate Vercel cron secret
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Today's date in UTC (server runs at 05:00 UTC = 10:30 IST, same calendar date)
  const now = new Date();
  const dow = now.getUTCDay(); // 0=Sun, 6=Sat
  if (dow === 0 || dow === 6) {
    return NextResponse.json({ skipped: "Weekend" });
  }

  const todayStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
  const todayEnd = new Date(`${todayStr}T23:59:59.999Z`);

  const dateLabel = now.toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  });

  // All active users
  const users = await prisma.user.findMany({
    where: { status: 1 },
    select: { id: true, name: true, email: true },
  });

  const reminders: string[] = [];
  const skipped: string[] = [];

  for (const user of users) {
    // Check if user has a record for today
    const dayRecord = await prisma.timesheetDay.findFirst({
      where: { userId: user.id, workDate: { gte: todayStart, lte: todayEnd } },
      include: { entries: true },
    });

    // Skip if marked as non-working (Leave / Holiday)
    if (dayRecord && NON_WORKING.includes(dayRecord.status)) {
      skipped.push(`${user.name} (${dayRecord.status})`);
      continue;
    }

    // Skip if already has entries logged
    if (dayRecord && dayRecord.entries.length > 0) {
      skipped.push(`${user.name} (already logged)`);
      continue;
    }

    // Send reminder
    try {
      await sendEmail({
        to: user.email,
        subject: `⏰ Timesheet Reminder — ${dateLabel}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #1f2937;">
            <div style="background: #f0f4ff; border-left: 4px solid #4f46e5; padding: 16px 20px; border-radius: 6px; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 16px; font-weight: 600; color: #3730a3;">Daily Timesheet Reminder</p>
              <p style="margin: 6px 0 0; font-size: 14px; color: #4b5563;">${dateLabel}</p>
            </div>
            <p style="font-size: 15px; margin: 0 0 12px;">Hi <strong>${user.name}</strong>,</p>
            <p style="font-size: 14px; color: #374151; margin: 0 0 16px; line-height: 1.6;">
              You haven't started logging your timesheet for today. Your daily target is <strong>7 hours 30 minutes</strong>.
              Please log your activities to keep your record up to date.
            </p>
            <a href="${process.env.NEXTAUTH_URL || "https://tyroo-publisher-tracker.vercel.app"}/timesheets"
               style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-size: 14px; font-weight: 500;">
              Log Today's Timesheet →
            </a>
            <p style="margin: 24px 0 0; font-size: 12px; color: #9ca3af;">
              This is an automated reminder from Tyroo Publisher Tracker.
              You're receiving this because you haven't logged any hours today.
            </p>
          </div>
        `,
      });
      reminders.push(user.name);
    } catch (err) {
      console.error(`Failed to send reminder to ${user.email}:`, err);
    }
  }

  return NextResponse.json({
    date: todayStr,
    remindersSent: reminders,
    skipped,
  });
}

import "server-only";
import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";

export interface EmailAttachment {
  filename: string;
  content: string; // base64
  contentType: string;
}

export interface SendEmailOptions {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  html: string;
  from?: string;
  attachments?: EmailAttachment[];
}

const SETTING_KEYS = ["smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_from", "email_cc"] as const;

async function getSmtpConfig() {
  const rows = await prisma.setting.findMany({ where: { key: { in: [...SETTING_KEYS] } } });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    host: s.smtp_host || process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(s.smtp_port || process.env.SMTP_PORT || "587"),
    user: s.smtp_user || process.env.SMTP_USER || "",
    pass: s.smtp_pass || process.env.SMTP_PASS || "",
    from: s.smtp_from || process.env.SMTP_FROM || s.smtp_user || process.env.SMTP_USER || "",
    cc: s.email_cc || process.env.EMAIL_CC || "",
  };
}

export async function sendEmail(opts: SendEmailOptions) {
  const cfg = await getSmtpConfig();
  if (!cfg.user || !cfg.pass) throw new Error("SMTP credentials not configured. Go to Settings → Email to set them up.");

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: { user: cfg.user, pass: cfg.pass },
  });

  const toStr = Array.isArray(opts.to) ? opts.to.join(",") : opts.to;
  const ccStr = opts.cc ? (Array.isArray(opts.cc) ? opts.cc.join(",") : opts.cc) : undefined;
  const bccStr = opts.bcc ? (Array.isArray(opts.bcc) ? opts.bcc.join(",") : opts.bcc) : undefined;

  await transporter.sendMail({
    from: opts.from || cfg.from,
    to: toStr,
    cc: ccStr,
    bcc: bccStr,
    subject: opts.subject,
    html: opts.html,
    attachments: opts.attachments?.map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.content, "base64"),
      contentType: a.contentType,
    })),
  });
}

export async function getDefaultCC(): Promise<string> {
  const cfg = await getSmtpConfig();
  return cfg.cc;
}

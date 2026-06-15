// Client-safe email template builders (no server dependencies)

/**
 * Wraps plain-text email content in the Tyroo Digital branded HTML shell.
 * Each newline becomes a paragraph; blank lines add spacing.
 * Use this as the single source of truth for the email look-and-feel.
 */
export function wrapInBrandedHtml(plainText: string): string {
  const escaped = plainText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const bodyHtml = escaped
    .split("\n")
    .map((line) =>
      line.trim()
        ? `<p style="margin: 0 0 10px 0; line-height: 1.6; color: #333;">${line}</p>`
        : `<p style="margin: 0 0 6px 0;">&nbsp;</p>`
    )
    .join("");

  return `<div style="font-family: Arial, sans-serif; max-width: 700px; margin: 0 auto; color: #333;">
  <div style="background: #0f172a; padding: 24px; border-radius: 8px 8px 0 0;">
    <h2 style="color: #fff; margin: 0; font-size: 20px;">Tyroo Digital</h2>
    <p style="color: #94a3b8; margin: 4px 0 0 0; font-size: 14px;">Publisher Partnership Team</p>
  </div>
  <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
    ${bodyHtml}
  </div>
</div>`;
}

export function buildPublisherBriefEmail(params: {
  campaign: string;
  client: string;
  publisherBrief: string;
  emailSubject: string;
  senderName: string;
}) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 700px; margin: 0 auto; color: #333;">
      <div style="background: #0f172a; padding: 24px; border-radius: 8px 8px 0 0;">
        <h2 style="color: #fff; margin: 0; font-size: 20px;">Tyroo Digital</h2>
        <p style="color: #94a3b8; margin: 4px 0 0 0; font-size: 14px;">Publisher Partnership Team</p>
      </div>
      <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
        <p>Dear Publisher Partner,</p>
        <p>We have an exciting campaign opportunity that aligns well with your inventory. Please find the campaign brief below:</p>

        <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 20px; margin: 20px 0;">
          <h3 style="margin: 0 0 8px 0; color: #1e293b;">Campaign: ${params.campaign}</h3>
          <p style="margin: 0; color: #64748b; font-size: 13px;">Client: ${params.client}</p>
        </div>

        <div style="background: #fff; border-left: 4px solid #3b82f6; padding: 16px 20px; margin: 20px 0;">
          <h4 style="margin: 0 0 8px 0; color: #1e293b;">Brief Details</h4>
          <p style="margin: 0; white-space: pre-line; line-height: 1.6;">${params.publisherBrief}</p>
        </div>

        <p>We would appreciate your response at the earliest with your assessment of feasibility and volumes.</p>
        <p>Looking forward to working together on this.</p>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="margin: 0; font-size: 13px; color: #64748b;">
          Best Regards,<br/>
          <strong>${params.senderName}</strong><br/>
          Publisher Partnerships Team<br/>
          Tyroo Digital
        </p>
      </div>
    </div>
  `;
}

export function buildBulkOutreachEmail(params: {
  senderName: string;
  subject: string;
  body?: string;
}) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 700px; margin: 0 auto; color: #333;">
      <div style="background: #0f172a; padding: 24px; border-radius: 8px 8px 0 0;">
        <h2 style="color: #fff; margin: 0; font-size: 20px;">Tyroo Digital</h2>
        <p style="color: #94a3b8; margin: 4px 0 0 0; font-size: 14px;">Publisher Partnership Team</p>
      </div>
      <div style="background: #f8fafc; padding: 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
        <p>Dear Publisher Partner,</p>
        ${
          params.body
            ? `<div style="white-space: pre-line; line-height: 1.6;">${params.body}</div>`
            : `<p>We hope this email finds you well. We wanted to reach out with some exciting campaign opportunities available this month.</p><p>Please respond if you are interested and we will share the detailed brief with you.</p>`
        }
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
        <p style="margin: 0; font-size: 13px; color: #64748b;">
          Best Regards,<br/>
          <strong>${params.senderName}</strong><br/>
          Publisher Partnerships Team<br/>
          Tyroo Digital
        </p>
      </div>
    </div>
  `;
}

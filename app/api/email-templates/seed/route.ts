import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const DEFAULT_TEMPLATES = [
  {
    name: "Publisher Outreach",
    category: "Outreach",
    subject: "New Campaign Opportunities – Tyroo Digital",
    body: `Dear {{DEAR_NAME}},

We hope this email finds you well. We wanted to reach out with some exciting campaign opportunities available this month.

Please respond if you are interested and we will share the detailed brief with you.

Looking forward to your response.

Best regards,
{{SIGNATORY_NAME}}
{{SIGNATORY_TITLE}}
Publisher Partnerships Team
Tyroo Digital`,
  },
  {
    name: "Publisher Brief",
    category: "Campaign Brief",
    subject: "Publisher Brief – [Campaign Name]",
    body: `Dear {{DEAR_NAME}},

We have an exciting campaign opportunity that aligns well with your inventory. Please find the campaign brief below.

We would appreciate your response at the earliest with your assessment of feasibility and volumes.

Looking forward to working together on this.

Best regards,
{{SIGNATORY_NAME}}
{{SIGNATORY_TITLE}}
Publisher Partnerships Team
Tyroo Digital`,
  },
  {
    name: "Campaign Update",
    category: "Campaign Brief",
    subject: "Campaign Update – Tyroo Digital",
    body: `Dear {{DEAR_NAME}},

We wanted to share an update on the ongoing campaign and discuss next steps.

Please review the details and get back to us at the earliest.

Best regards,
{{SIGNATORY_NAME}}
{{SIGNATORY_TITLE}}
Publisher Partnerships Team
Tyroo Digital`,
  },
  {
    name: "Follow-Up",
    category: "Follow Up",
    subject: "Following Up – Tyroo Digital",
    body: `Dear {{DEAR_NAME}},

I wanted to follow up on my previous email regarding the campaign opportunity we shared.

Could you please let us know your thoughts? We would love to explore the possibilities of working together.

Best regards,
{{SIGNATORY_NAME}}
{{SIGNATORY_TITLE}}
Publisher Partnerships Team
Tyroo Digital`,
  },
  {
    name: "Publisher BD Outreach",
    category: "Outreach",
    subject: "Publisher Partnership Opportunity – Tyroo Digital",
    body: `Dear {{DEAR_NAME}},

I am reaching out from Tyroo Digital, a leading performance marketing platform. We work with top advertisers across categories and are looking to onboard quality publishers to our network.

We would love to explore a potential partnership with you.

Could we schedule a brief call to discuss further?

Best regards,
{{SIGNATORY_NAME}}
{{SIGNATORY_TITLE}}
Publisher Partnerships Team
Tyroo Digital`,
  },
];

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const existing = await prisma.emailTemplate.findMany({ where: { status: 1 }, select: { name: true } });
  const existingNames = new Set(existing.map((t) => t.name));

  const toCreate = DEFAULT_TEMPLATES.filter((t) => !existingNames.has(t.name));

  if (toCreate.length === 0) {
    return NextResponse.json({ created: 0, message: "All default templates already exist." });
  }

  await prisma.emailTemplate.createMany({
    data: toCreate.map((t) => ({ ...t, isDefault: false, status: 1 })),
  });

  return NextResponse.json({ created: toCreate.length, names: toCreate.map((t) => t.name) });
}

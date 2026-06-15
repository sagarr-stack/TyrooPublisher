import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const clientName = formData.get("clientName") as string;
    const reportType = formData.get("reportType") as string;
    const period = formData.get("period") as string;

    if (!file || !clientName || !reportType) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Save file to public/uploads directory
    const uploadDir = path.join(process.cwd(), "public", "uploads");
    await mkdir(uploadDir, { recursive: true });

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const timestamp = Date.now();
    const safeName = file.name.replace(/[^a-z0-9._-]/gi, "_");
    const fileName = `${timestamp}_${safeName}`;
    await writeFile(path.join(uploadDir, fileName), buffer);

    const report = await prisma.clientReport.create({
      data: {
        clientName,
        reportType,
        fileName: file.name,
        period: period || null,
      },
    });

    return NextResponse.json(report);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

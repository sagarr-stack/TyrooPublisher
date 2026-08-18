import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getAuthUrl, STATE_COOKIE } from "@/lib/googleCalendar";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.redirect(new URL("/login", req.url));

  const returnDate = new URL(req.url).searchParams.get("returnDate") || "";
  const nonce = randomUUID();
  const state = `${nonce}.${Buffer.from(returnDate).toString("base64url")}`;

  const res = NextResponse.redirect(getAuthUrl(state));
  res.cookies.set(STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return res;
}

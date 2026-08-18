import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { exchangeCodeForTokens, STATE_COOKIE } from "@/lib/googleCalendar";
import { prisma } from "@/lib/db";

function redirectTo(req: NextRequest, returnDate: string, calendarResult: "connected" | "error") {
  const url = new URL("/timesheets", req.url);
  if (returnDate) url.searchParams.set("date", returnDate);
  url.searchParams.set("calendar", calendarResult);
  const res = NextResponse.redirect(url);
  res.cookies.delete(STATE_COOKIE);
  return res;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.redirect(new URL("/login", req.url));

  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state") || "";
  const oauthError = searchParams.get("error");

  const [nonce, returnDateB64] = state.split(".");
  const returnDate = returnDateB64 ? Buffer.from(returnDateB64, "base64url").toString() : "";
  const expectedNonce = req.cookies.get(STATE_COOKIE)?.value;

  if (oauthError || !code || !expectedNonce || expectedNonce !== nonce) {
    return redirectTo(req, returnDate, "error");
  }

  try {
    const tokens = await exchangeCodeForTokens(code);
    const expiryDate = new Date(Date.now() + tokens.expires_in * 1000);

    await prisma.googleCalendarToken.upsert({
      where: { userId: session.user.id },
      create: {
        userId: session.user.id,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? "",
        expiryDate,
      },
      update: {
        accessToken: tokens.access_token,
        ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
        expiryDate,
      },
    });

    return redirectTo(req, returnDate, "connected");
  } catch {
    return redirectTo(req, returnDate, "error");
  }
}

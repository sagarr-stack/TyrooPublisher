import { prisma } from "@/lib/db";

const REDIRECT_URI = `${process.env.NEXTAUTH_URL}/api/integrations/google-calendar/callback`;
const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

export const STATE_COOKIE = "gcal_oauth_state";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

export function getAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export async function exchangeCodeForTokens(code: string): Promise<TokenResponse> {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Token exchange failed: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Token refresh failed: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const EXPIRY_BUFFER_MS = 60_000;

// Returns the user's stored Google access token, refreshing it first if it's
// expired (or close to it). Returns null if the user has never connected.
export async function getValidAccessToken(userId: string): Promise<string | null> {
  const token = await prisma.googleCalendarToken.findUnique({ where: { userId } });
  if (!token) return null;

  if (token.expiryDate.getTime() - EXPIRY_BUFFER_MS > Date.now()) {
    return token.accessToken;
  }

  const refreshed = await refreshAccessToken(token.refreshToken);
  const expiryDate = new Date(Date.now() + refreshed.expires_in * 1000);
  await prisma.googleCalendarToken.update({
    where: { userId },
    data: { accessToken: refreshed.access_token, expiryDate },
  });
  return refreshed.access_token;
}

export interface CalendarEvent {
  id: string;
  title: string;
  timeMinutes: number;
}

// Lists events for the UTC calendar day containing `dateStr` (YYYY-MM-DD),
// matching how workDate is anchored elsewhere in this app (see
// app/api/timesheets/route.ts). All-day events have no dateTime component,
// so they come back with timeMinutes: 0 — there's nothing to derive a
// duration from.
export async function listDayEvents(accessToken: string, dateStr: string): Promise<CalendarEvent[]> {
  const dayStart = new Date(dateStr);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  const params = new URLSearchParams({
    timeMin: dayStart.toISOString(),
    timeMax: dayEnd.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });

  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Calendar API error ${res.status}: ${(await res.text()).slice(0, 200)}`);

  const data = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items: any[] = data.items ?? [];

  return items
    .filter((e) => e.status !== "cancelled")
    .map((e) => {
      const title = String(e.summary ?? "").trim() || "(No title)";
      let timeMinutes = 0;
      if (e.start?.dateTime && e.end?.dateTime) {
        const start = new Date(e.start.dateTime).getTime();
        const end = new Date(e.end.dateTime).getTime();
        timeMinutes = Math.max(0, Math.round((end - start) / 60000));
      }
      return { id: e.id as string, title, timeMinutes };
    });
}

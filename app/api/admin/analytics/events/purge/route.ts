import { auth } from "../../../../../../src/auth";
import { purgeAdminAnalyticsEvents } from "../../../../../../src/api/analyticsEvents";
import type { ReaderSession } from "../../../../../../src/api/reactions";
import { getDb } from "../../../../../../src/db/client";

export const runtime = "nodejs";

async function reader(): Promise<ReaderSession> {
  const session = await auth();
  if (!session?.userId || (session.role !== "admin" && session.role !== "member")) return null;
  return { id: session.userId, role: session.role, name: session.user?.name ?? "" };
}

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  const result = await purgeAdminAnalyticsEvents(
    getDb(),
    await reader(),
    typeof payload === "object" && payload !== null && !Array.isArray(payload)
      ? (payload as Record<string, unknown>).retentionDays
      : undefined,
  );
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}

import { auth } from "../../../../../src/auth";
import { listAdminAnalyticsEvents } from "../../../../../src/api/analyticsEvents";
import type { ReaderSession } from "../../../../../src/api/reactions";
import { getDb } from "../../../../../src/db/client";

export const runtime = "nodejs";

async function reader(): Promise<ReaderSession> {
  const session = await auth();
  if (!session?.userId || (session.role !== "admin" && session.role !== "member")) return null;
  return { id: session.userId, role: session.role, name: session.user?.name ?? "" };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  const limit = rawLimit && /^\d+$/.test(rawLimit) ? Number(rawLimit) : 50;
  const cursor = url.searchParams.get("cursor");
  const result = await listAdminAnalyticsEvents(getDb(), await reader(), {
    cursor: cursor && cursor.length <= 256 ? cursor : cursor === null ? null : "invalid",
    limit,
  });
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}

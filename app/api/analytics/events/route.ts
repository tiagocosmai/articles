import { NextResponse } from "next/server";
import { analyticsCorsHeaders, analyticsSourceForOrigin, isAnalyticsOriginAllowed } from "../../../../src/analytics/config";
import { parseAnalyticsEvent } from "../../../../src/analytics/eventContract";
import { consumeAnalyticsRate, ingestAnalyticsEvents } from "../../../../src/api/analyticsEvents";
import { getDb } from "../../../../src/db/client";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;
const MAX_BATCH_SIZE = 20;

function responseHeaders(origin: string | null): HeadersInit {
  return { ...analyticsCorsHeaders(origin), "Cache-Control": "no-store" };
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAnalyticsOriginAllowed(origin)) {
    return NextResponse.json({ message: "origin not allowed" }, { status: 403 });
  }
  return new Response(null, { status: 204, headers: responseHeaders(origin) });
}

async function readBoundedJson(request: Request): Promise<unknown | null> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const headers = responseHeaders(origin);
  if (!isAnalyticsOriginAllowed(origin)) {
    return NextResponse.json({ message: "origin not allowed" }, { status: 403, headers });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ message: "content type not allowed" }, { status: 415, headers });
  }

  const payload = await readBoundedJson(request);
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    !("events" in payload) ||
    !Array.isArray(payload.events) ||
    payload.events.length < 1 ||
    payload.events.length > MAX_BATCH_SIZE ||
    Object.keys(payload).some((key) => key !== "events")
  ) {
    return NextResponse.json({ message: "invalid event batch" }, { status: 400, headers });
  }

  const source = analyticsSourceForOrigin(origin);
  const events = payload.events.map(parseAnalyticsEvent);
  if (!source || events.some((event) => !event || event.source !== source)) {
    return NextResponse.json({ message: "invalid event" }, { status: 400, headers });
  }
  const acceptedEvents = events.filter((event) => event !== null);
  if (!consumeAnalyticsRate(acceptedEvents)) {
    return NextResponse.json(
      { message: "rate limit exceeded" },
      { status: 429, headers: { ...headers, "Retry-After": "60" } },
    );
  }

  try {
    const result = await ingestAnalyticsEvents(getDb(), acceptedEvents);
    return NextResponse.json(result, { status: 202, headers });
  } catch {
    return NextResponse.json({ message: "analytics unavailable" }, { status: 503, headers });
  }
}

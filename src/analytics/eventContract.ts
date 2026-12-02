import type { Locale } from "../types/content";

export const analyticsEventTypes = [
  "page_view",
  "article_view",
  "resume_pdf_download",
  "article_pdf_download",
  "click",
  "scroll",
  "location_shared",
] as const;

export type AnalyticsEventType = (typeof analyticsEventTypes)[number];
export type AnalyticsSource = "portfolio" | "articles";
export type AnalyticsClickTarget = "a" | "button" | "summary" | "label" | "other";

type EventBase = {
  type: AnalyticsEventType;
  source: AnalyticsSource;
  path: string;
  locale?: Locale;
  sessionId: string;
  slug?: string;
};

export type AnalyticsEventInput =
  | (EventBase & { type: "click"; x: number; y: number; target: AnalyticsClickTarget })
  | (EventBase & { type: "scroll"; percent: number })
  | (EventBase & { type: "location_shared"; latitude: number; longitude: number })
  | (EventBase & { type: "article_view" | "article_pdf_download"; slug: string })
  | (EventBase & { type: "page_view" | "resume_pdf_download" });

export type StoredAnalyticsEvent = {
  eventType: AnalyticsEventType;
  sourceApp: AnalyticsSource;
  path: string;
  locale: Locale | null;
  sessionId: string | null;
  articleId: string | null;
  clickX: number | null;
  clickY: number | null;
  clickTarget: AnalyticsClickTarget | null;
  scrollPercent: number | null;
  locationLatitude: number | null;
  locationLongitude: number | null;
};

const locales = new Set<Locale>(["pt", "en", "es"]);
const clickTargets = new Set<AnalyticsClickTarget>(["a", "button", "summary", "label", "other"]);
const eventTypes = new Set<string>(analyticsEventTypes);
const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const allowedFields = new Set([
  "type",
  "source",
  "path",
  "locale",
  "sessionId",
  "slug",
  "x",
  "y",
  "target",
  "percent",
  "latitude",
  "longitude",
]);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizedPath(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 1024 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    return null;
  }
  try {
    const url = new URL(value, "https://analytics.invalid");
    if (url.origin !== "https://analytics.invalid" || url.pathname.length > 512) return null;
    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/") || url.pathname.startsWith("/api/")) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

function hasOnlyShapeFields(event: Record<string, unknown>, fields: string[]): boolean {
  const allowed = new Set(["type", "source", "path", "locale", "sessionId", "slug", ...fields]);
  return Object.keys(event).every((key) => allowed.has(key));
}

export function parseAnalyticsEvent(value: unknown): AnalyticsEventInput | null {
  if (!record(value) || !Object.keys(value).every((key) => allowedFields.has(key))) return null;
  if (!eventTypes.has(String(value.type))) return null;
  if (value.source !== "portfolio" && value.source !== "articles") return null;
  const path = normalizedPath(value.path);
  if (!path) return null;
  if (value.locale !== undefined && (typeof value.locale !== "string" || !locales.has(value.locale as Locale))) return null;
  if (typeof value.sessionId !== "string" || !sessionPattern.test(value.sessionId)) return null;
  const type = value.type as AnalyticsEventType;
  const source = value.source as AnalyticsSource;
  const locale = value.locale as Locale | undefined;
  const sessionId = value.sessionId as string;
  const base = { type, source, path, sessionId, ...(locale ? { locale } : {}) };

  if (type === "click") {
    if (!hasOnlyShapeFields(value, ["x", "y", "target"])) return null;
    if (!finiteNumber(value.x) || value.x < 0 || value.x > 1) return null;
    if (!finiteNumber(value.y) || value.y < 0 || value.y > 1) return null;
    if (typeof value.target !== "string" || !clickTargets.has(value.target as AnalyticsClickTarget)) return null;
    return { ...base, type, x: Math.round(value.x * 1000) / 1000, y: Math.round(value.y * 1000) / 1000, target: value.target as AnalyticsClickTarget };
  }

  if (type === "scroll") {
    if (!hasOnlyShapeFields(value, ["percent"])) return null;
    if (
      typeof value.percent !== "number" ||
      !Number.isInteger(value.percent) ||
      value.percent < 0 ||
      value.percent > 100 ||
      value.percent % 10 !== 0
    ) {
      return null;
    }
    return { ...base, type, percent: value.percent };
  }

  if (type === "location_shared") {
    if (!hasOnlyShapeFields(value, ["latitude", "longitude"])) return null;
    if (!finiteNumber(value.latitude) || value.latitude < -90 || value.latitude > 90) return null;
    if (!finiteNumber(value.longitude) || value.longitude < -180 || value.longitude > 180) return null;
    if (Math.abs(value.latitude * 10 - Math.round(value.latitude * 10)) > 0.000001) return null;
    if (Math.abs(value.longitude * 10 - Math.round(value.longitude * 10)) > 0.000001) return null;
    return { ...base, type, latitude: value.latitude, longitude: value.longitude };
  }

  if (type === "article_view" || type === "article_pdf_download") {
    if (!hasOnlyShapeFields(value, ["slug"])) return null;
    if (typeof value.slug !== "string" || !slugPattern.test(value.slug)) return null;
    if (source !== "articles") return null;
    return { ...base, type, slug: value.slug };
  }

  if (!hasOnlyShapeFields(value, [])) return null;
  if ("slug" in value && value.slug !== undefined) return null;
  if (type === "resume_pdf_download" && source !== "portfolio") return null;
  return { ...base, type } as AnalyticsEventInput;
}

export function toStoredAnalyticsEvent(event: AnalyticsEventInput, articleId: string | null): StoredAnalyticsEvent {
  return {
    eventType: event.type,
    sourceApp: event.source,
    path: event.path,
    locale: event.locale ?? null,
    sessionId: event.sessionId ?? null,
    articleId,
    clickX: event.type === "click" ? event.x : null,
    clickY: event.type === "click" ? event.y : null,
    clickTarget: event.type === "click" ? event.target : null,
    scrollPercent: event.type === "scroll" ? event.percent : null,
    locationLatitude: event.type === "location_shared" ? event.latitude : null,
    locationLongitude: event.type === "location_shared" ? event.longitude : null,
  };
}

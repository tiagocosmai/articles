const DEFAULT_RETENTION_DAYS = 30;
const MAX_RETENTION_DAYS = 3650;

const productionOrigins = [
  "https://tiagocosmai.github.io",
  "https://tiagocosmai-articles.vercel.app",
];

const localOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
];

export function analyticsRetentionDays(value = process.env.ANALYTICS_RETENTION_DAYS): number {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return DEFAULT_RETENTION_DAYS;
  const days = Number(value);
  return Number.isSafeInteger(days) && days >= 1 && days <= MAX_RETENTION_DAYS
    ? days
    : DEFAULT_RETENTION_DAYS;
}

export function analyticsAllowedOrigins(value = process.env.ANALYTICS_ALLOWED_ORIGINS): Set<string> {
  if (typeof value === "string" && value.trim() !== "") {
    return new Set(
      value
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => {
          try {
            const url = new URL(entry);
            return url.origin === entry && (url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1");
          } catch {
            return false;
          }
        }),
    );
  }
  return new Set(process.env.NODE_ENV === "production" ? productionOrigins : [...productionOrigins, ...localOrigins]);
}

export function isAnalyticsOriginAllowed(origin: string | null): origin is string {
  return origin !== null && analyticsAllowedOrigins().has(origin);
}

export function analyticsCorsHeaders(origin: string | null): HeadersInit {
  if (!isAnalyticsOriginAllowed(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function analyticsSourceForOrigin(origin: string): "portfolio" | "articles" | null {
  if (origin === "https://tiagocosmai.github.io" || /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin)) {
    return "portfolio";
  }
  if (origin === "https://tiagocosmai-articles.vercel.app" || /^http:\/\/(localhost|127\.0\.0\.1):5174$/.test(origin)) {
    return "articles";
  }
  return null;
}

export const analyticsRetentionDefaults = {
  suggestedDays: DEFAULT_RETENTION_DAYS,
  maxDays: MAX_RETENTION_DAYS,
} as const;

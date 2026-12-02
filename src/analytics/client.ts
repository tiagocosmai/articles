import type { AnalyticsEventInput } from "./eventContract";
import type { Locale } from "../types/content";

const SESSION_KEY = "articles-analytics-session-v1";
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ClientEvent = AnalyticsEventInput extends infer Event
  ? Event extends { sessionId: string }
    ? Omit<Event, "sessionId" | "source">
    : never
  : never;

let currentSessionId: string | null = null;
const listeners = new Set<(sessionId: string) => void>();
const pendingEvents: Array<{ event: ClientEvent; locale?: Locale }> = [];

function newSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join("")}-${hex.slice(8, 12).join("")}-${hex.slice(12, 16).join("")}-${hex.slice(16, 20).join("")}-${hex.slice(20).join("")}`;
}

export function ensureStandaloneAnalyticsSession(): string {
  if (currentSessionId) return currentSessionId;
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored && SESSION_ID.test(stored)) {
      currentSessionId = stored;
      notify();
      return stored;
    }
  } catch {
    // Use the module-scoped fallback when sessionStorage is blocked.
  }
  currentSessionId = newSessionId();
  try {
    sessionStorage.setItem(SESSION_KEY, currentSessionId);
  } catch {
    // The ID remains in memory for this page session.
  }
  notify();
  return currentSessionId;
}

export function setAnalyticsSessionFromParent(sessionId: string): boolean {
  if (!SESSION_ID.test(sessionId)) return false;
  currentSessionId = sessionId;
  notify();
  return true;
}

export function getAnalyticsSessionId(): string | null {
  return currentSessionId;
}

export function subscribeAnalyticsSession(listener: (sessionId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  if (!currentSessionId) return;
  listeners.forEach((listener) => listener(currentSessionId as string));
  const queued = pendingEvents.splice(0, pendingEvents.length);
  queued.forEach(({ event, locale }) => trackAnalyticsEvent(event, locale));
}

export function trackAnalyticsEvent(event: ClientEvent, locale?: Locale) {
  const sessionId = currentSessionId;
  if (!sessionId) {
    if (pendingEvents.length < 20) pendingEvents.push({ event, locale });
    return;
  }
  const payload: AnalyticsEventInput = {
    ...event,
    source: "articles",
    sessionId,
    ...(locale ? { locale } : {}),
  } as AnalyticsEventInput;
  void fetch("/api/analytics/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: [payload] }),
    keepalive: true,
  }).catch(() => {
    // Analytics never blocks reading, navigation, or downloads.
  });
}

import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { isPublishedOnOrBefore, todayUtcDate } from "../db/publishDate";
import {
  analyticsEvents,
  articleLocales,
  articleVisitCounts,
  articles,
} from "../db/schema";
import type { TestDatabase } from "../db/testDb";
import type { Locale } from "../types/content";
import { analyticsRetentionDays } from "../analytics/config";
import { toStoredAnalyticsEvent, type AnalyticsEventInput } from "../analytics/eventContract";
import type { ReaderSession } from "./reactions";

const publicLocales: Locale[] = ["pt", "en", "es"];
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_PER_SESSION = 120;
const sessionRate = new Map<string, { startedAt: number; events: number }>();

function adminDenied(session: ReaderSession) {
  if (!session) return { status: 401 as const, body: { message: "unauthorized" as const } };
  if (session.role !== "admin") return { status: 403 as const, body: { message: "forbidden" as const } };
  return null;
}

export function consumeAnalyticsRate(events: AnalyticsEventInput[], now = Date.now()): boolean {
  const perSession = new Map<string, number>();
  for (const event of events) {
    if (!event.sessionId) continue;
    perSession.set(event.sessionId, (perSession.get(event.sessionId) ?? 0) + 1);
  }

  if (sessionRate.size >= 5000) {
    for (const [sessionId, bucket] of sessionRate) {
      if (now - bucket.startedAt >= RATE_WINDOW_MS) sessionRate.delete(sessionId);
    }
  }

  const newSessions = [...perSession.keys()].filter((sessionId) => !sessionRate.has(sessionId));
  if (sessionRate.size + newSessions.length > 5000) return false;

  for (const [sessionId, count] of perSession) {
    const bucket = sessionRate.get(sessionId);
    if (bucket && now - bucket.startedAt < RATE_WINDOW_MS && bucket.events + count > RATE_LIMIT_PER_SESSION) {
      return false;
    }
  }
  for (const [sessionId, count] of perSession) {
    const bucket = sessionRate.get(sessionId);
    if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
      sessionRate.set(sessionId, { startedAt: now, events: count });
    } else {
      bucket.events += count;
    }
  }
  return true;
}

async function publicArticleId(db: TestDatabase, slug: string): Promise<string | null> {
  const [article] = await db
    .select({ id: articles.id, publishedOn: articles.publishedOn })
    .from(articles)
    .where(and(eq(articles.slug, slug), isNull(articles.deletedAt)));
  if (!article || !isPublishedOnOrBefore(article.publishedOn, todayUtcDate())) return null;

  const translations = await db
    .select({ locale: articleLocales.locale, body: articleLocales.body })
    .from(articleLocales)
    .where(eq(articleLocales.articleId, article.id));
  if (!publicLocales.every((locale) => translations.some((translation) => translation.locale === locale && translation.body.trim() !== ""))) {
    return null;
  }
  return article.id;
}

export async function ingestAnalyticsEvents(db: TestDatabase, events: AnalyticsEventInput[]) {
  const result = await db.transaction(async (tx) => {
    let accepted = 0;
    for (const event of events) {
      let articleId: string | null = null;
      if (event.type === "article_view" || event.type === "article_pdf_download") {
        articleId = await publicArticleId(tx as TestDatabase, event.slug);
        if (!articleId) continue;
      }

      await tx.insert(analyticsEvents).values(toStoredAnalyticsEvent(event, articleId));
      if (event.type === "article_view" && articleId) {
        await tx
          .insert(articleVisitCounts)
          .values({ articleId, views: 1 })
          .onConflictDoUpdate({
            target: articleVisitCounts.articleId,
            set: { views: sql`${articleVisitCounts.views} + 1` },
          });
      }
      accepted += 1;
    }
    return accepted;
  });
  return { accepted: result };
}

type Cursor = { createdAt: string; id: string };

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(value: string | null): Cursor | null | false {
  if (value === null) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<Cursor>;
    if (
      typeof parsed.createdAt !== "string" ||
      !Number.isFinite(Date.parse(parsed.createdAt)) ||
      typeof parsed.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id)
    ) {
      return false;
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return false;
  }
}

export async function listAdminAnalyticsEvents(
  db: TestDatabase,
  session: ReaderSession,
  options: { cursor: string | null; limit: number },
) {
  const denied = adminDenied(session);
  if (denied) return denied;
  const cursor = decodeCursor(options.cursor);
  if (cursor === false) return { status: 400 as const, body: { message: "invalid cursor" as const } };
  const limit = Math.min(Math.max(Math.floor(options.limit), 1), 100);
  const cursorDate = cursor ? new Date(cursor.createdAt) : null;
  const rows = await db
    .select({
      id: analyticsEvents.id,
      createdAt: analyticsEvents.createdAt,
      type: analyticsEvents.eventType,
      source: analyticsEvents.sourceApp,
      path: analyticsEvents.path,
      locale: analyticsEvents.locale,
      sessionId: analyticsEvents.sessionId,
      articleSlug: articles.slug,
      clickX: analyticsEvents.clickX,
      clickY: analyticsEvents.clickY,
      clickTarget: analyticsEvents.clickTarget,
      scrollPercent: analyticsEvents.scrollPercent,
      locationLatitude: analyticsEvents.locationLatitude,
      locationLongitude: analyticsEvents.locationLongitude,
    })
    .from(analyticsEvents)
    .leftJoin(articles, eq(analyticsEvents.articleId, articles.id))
    .where(
      cursor && cursorDate
        ? or(
            lt(analyticsEvents.createdAt, cursorDate),
            and(eq(analyticsEvents.createdAt, cursorDate), lt(analyticsEvents.id, cursor.id)),
          )
        : undefined,
    )
    .orderBy(desc(analyticsEvents.createdAt), desc(analyticsEvents.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const events = hasMore ? rows.slice(0, limit) : rows;
  const last = events.at(-1);
  return {
    status: 200 as const,
    body: {
      events,
      nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
      suggestedRetentionDays: analyticsRetentionDays(),
    },
  };
}

export async function purgeAdminAnalyticsEvents(
  db: TestDatabase,
  session: ReaderSession,
  retentionDays: unknown,
) {
  const denied = adminDenied(session);
  if (denied) return denied;
  if (!Number.isInteger(retentionDays) || Number(retentionDays) < 1 || Number(retentionDays) > 3650) {
    return { status: 400 as const, body: { message: "invalid retention days" as const } };
  }
  const days = Number(retentionDays);
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const deleted = await db.transaction(async (tx) => {
    const [count] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(analyticsEvents)
      .where(lt(analyticsEvents.createdAt, cutoff));
    await tx.delete(analyticsEvents).where(lt(analyticsEvents.createdAt, cutoff));
    return Number(count?.count ?? 0);
  });
  return {
    status: 200 as const,
    body: { deleted, retentionDays: days, cutoff: cutoff.toISOString() },
  };
}

import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["member", "admin"]);
export const locale = pgEnum("locale", ["pt", "en", "es"]);
export const identityProvider = pgEnum("identity_provider", [
  "github",
  "linkedin",
  "gmail",
  "magiclink",
  "microsoft",
  "guest",
]);
export const commentStatus = pgEnum("comment_status", ["pending", "approved", "rejected"]);
export const reactionType = pgEnum("reaction_type", [
  "like",
  "celebrate",
  "support",
  "love",
  "insightful",
  "funny",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email"),
  role: userRole("role").notNull().default("member"),
  ...timestamps,
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.identifier, table.token] })],
);

export const identities = pgTable(
  "identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    provider: identityProvider("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    providerUsername: text("provider_username"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("identities_provider_account_unique").on(table.provider, table.providerAccountId),
    unique("identities_user_provider_unique").on(table.userId, table.provider),
  ],
);

export const articles = pgTable("articles", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  publishedOn: date("published_on").notNull(),
  ...timestamps,
});

export const articleSlugRedirects = pgTable("article_slug_redirects", {
  slug: text("slug").primaryKey(),
  articleId: uuid("article_id")
    .notNull()
    .references(() => articles.id),
});

export const articleLocales = pgTable(
  "article_locales",
  {
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id),
    locale: locale("locale").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    objective: text("objective").notNull().default(""),
    body: text("body").notNull(),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.locale] })],
);

export const articleLinkedinPosts = pgTable(
  "article_linkedin_posts",
  {
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    body: text("body").notNull(),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.locale] })],
);

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
});

export const tagLocales = pgTable(
  "tag_locales",
  {
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id),
    locale: locale("locale").notNull(),
    label: text("label").notNull(),
  },
  (table) => [primaryKey({ columns: [table.tagId, table.locale] })],
);

export const articleTags = pgTable(
  "article_tags",
  {
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id),
    position: integer("position").notNull(),
  },
  (table) => [primaryKey({ columns: [table.articleId, table.tagId] })],
);

export const flashcards = pgTable(
  "flashcards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id),
    locale: locale("locale").notNull(),
    code: text("code").notNull(),
    front: text("front").notNull(),
    back: text("back").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [unique("flashcards_article_locale_code_unique").on(table.articleId, table.locale, table.code)],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id),
    body: text("body").notNull(),
    status: commentStatus("status").notNull().default("pending"),
    ...timestamps,
  },
  (table) => [
    check("comments_body_length", sql`char_length(${table.body}) between 1 and 1000`),
  ],
);

export const reactions = pgTable(
  "reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    type: reactionType("type").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("reactions_active_unique")
      .on(table.userId, table.articleId, table.type)
      .where(sql`${table.deletedAt} is null`),
  ],
);

export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    eventType: text("event_type").notNull(),
    sourceApp: text("source_app").notNull(),
    path: text("path").notNull(),
    locale: locale("locale"),
    sessionId: uuid("session_id"),
    articleId: uuid("article_id").references(() => articles.id, { onDelete: "set null" }),
    clickX: real("click_x"),
    clickY: real("click_y"),
    clickTarget: text("click_target"),
    scrollPercent: integer("scroll_percent"),
    locationLatitude: real("location_latitude"),
    locationLongitude: real("location_longitude"),
  },
  (table) => [
    check(
      "analytics_events_type_check",
      sql`${table.eventType} in ('page_view', 'article_view', 'resume_pdf_download', 'article_pdf_download', 'click', 'scroll', 'location_shared')`,
    ),
    check("analytics_events_source_check", sql`${table.sourceApp} in ('portfolio', 'articles')`),
    check("analytics_events_path_check", sql`left(${table.path}, 1) = '/' and char_length(${table.path}) <= 512`),
    check(
      "analytics_events_click_coordinates_check",
      sql`(${table.clickX} is null and ${table.clickY} is null) or (${table.clickX} is not null and ${table.clickY} is not null and ${table.clickX} between 0 and 1 and ${table.clickY} between 0 and 1)`,
    ),
    check(
      "analytics_events_click_target_check",
      sql`${table.clickTarget} is null or ${table.clickTarget} in ('a', 'button', 'summary', 'label', 'other')`,
    ),
    check(
      "analytics_events_scroll_percent_check",
      sql`${table.scrollPercent} is null or (${table.scrollPercent} between 0 and 100 and ${table.scrollPercent} % 10 = 0)`,
    ),
    check(
      "analytics_events_location_pair_check",
      sql`(${table.locationLatitude} is null and ${table.locationLongitude} is null) or (${table.locationLatitude} is not null and ${table.locationLongitude} is not null and ${table.locationLatitude} between -90 and 90 and ${table.locationLongitude} between -180 and 180)`,
    ),
    index("analytics_events_created_at_id_idx").on(table.createdAt, table.id),
    index("analytics_events_session_created_idx").on(table.sessionId, table.createdAt),
    index("analytics_events_source_path_created_idx").on(table.sourceApp, table.path, table.createdAt),
    index("analytics_events_article_created_idx").on(table.articleId, table.createdAt),
  ],
);

export const articleVisitCounts = pgTable(
  "article_visit_counts",
  {
    articleId: uuid("article_id")
      .primaryKey()
      .references(() => articles.id, { onDelete: "cascade" }),
    views: integer("views").notNull().default(0),
  },
  (table) => [check("article_visit_counts_views_check", sql`${table.views} >= 0`)],
);

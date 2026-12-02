# Visitor Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Collect privacy-limited navigation events from Articles and Portfólio in Articles' database, expose them to admins, and preserve only cumulative per-article view counts after manual event cleanup.

**Architecture:** Articles owns the event ingestion and admin APIs, Neon tables, and dashboard. Both frontends send validated, bounded events to Articles; the Portfólio passes its tab-scoped random analytics session ID to its Articles iframe through the existing origin-checked `postMessage` bridge. A separate aggregate table stores article totals independently from manually purged event rows.

**Tech Stack:** Next.js route handlers, React/Vite clients, Drizzle ORM and SQL migrations, Neon PostgreSQL, Vercel, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-02-visitor-analytics-design.md`

## Global Constraints

- `ANALYTICS_RETENTION_DAYS` defaults to 30 when absent or invalid; no scheduled purge is added.
- The public endpoint accepts only bounded, allowlisted event types and fields from the two production origins and documented local origins.
- Never persist raw IP, user-agent, text/HTML, form values, full query strings, email, or authenticated user IDs.
- Location is requested only after an explicit visitor action and is rounded in the client to one decimal place before transmission.
- Article view totals persist independently from event rows and count each public article load, without visitor deduplication.
- Historical visits are not backfilled; cumulative totals start at zero when tracking is deployed.
- Public page instrumentation excludes admin routes and admin previews; analytics failures cannot block page display, navigation, or PDF generation.
- Database changes use a versioned Drizzle SQL migration and are applied explicitly to Neon before deploying dependent application code; Vercel builds do not run migrations.
- Do not change existing admin post publishing behavior.

## Review Focus

- **Origin and payload spoofing:** browser CORS is not authentication; the endpoint must validate `Origin`, event type, payload size, path shape, and allowed fields on the server.
- **Hidden or unknown article slugs:** only resolve and increment counters for currently public articles; do not trust a client-supplied article ID.
- **Duplicate page views:** React Strict Mode, iframe preferences, and SPA route changes must not count one visible route twice.
- **Retention boundaries:** reject decimal, zero, negative, or excessive day counts and delete only events strictly older than the computed cutoff.
- **Location precision and session separation:** never send raw coordinates, raw IP, or the existing comment/auth session ID.

---

### Task 1: Analytics schema, migration, and operator configuration

**Files:**
- Modify: `articles/src/db/schema.ts`
- Create: `articles/drizzle/0005_visitor_analytics.sql`
- Modify: `articles/drizzle/meta/_journal.json`
- Modify: `articles/package.json`
- Create: `articles/.env.example`
- Create: `articles/docs/ANALYTICS.md`

**Interfaces:**
- Produces `analyticsEvents` with event time, type, source app, sanitized path, optional locale, analytics session UUID, optional article FK, normalized click/scroll data, and optional rounded location.
- Produces `articleVisitCounts` with one row per article and only `articleId` plus cumulative integer `views`.
- Produces `ANALYTICS_RETENTION_DAYS` and `ANALYTICS_ALLOWED_ORIGINS` documentation. The first defaults to `30`; the latter contains production origins and documented localhost origins.
- Produces a `db:migrate` script that invokes the existing Drizzle migration flow explicitly.

- [ ] Add the two tables, foreign keys, checks, and indexes for date-based cleanup, session lookup, source/path listing, and per-article event listing.
- [ ] Add the SQL migration and matching Drizzle journal entry; preserve existing migration ordering and naming.
- [ ] Add the explicit `db:migrate` package script and environment example without reading or copying values from `.env.local`.
- [ ] Document setting `DATABASE_URL` and applying the migration to Neon before deploying the new API; state that Vercel build does not migrate automatically.
- [ ] Commit the schema, migration, operator docs, and environment example as one database deliverable.

### Task 2: Public ingestion and protected analytics APIs

**Files:**
- Create: `articles/src/analytics/eventContract.ts`
- Create: `articles/src/analytics/config.ts`
- Create: `articles/src/api/analyticsEvents.ts`
- Create: `articles/app/api/analytics/events/route.ts`
- Create: `articles/app/api/admin/analytics/events/route.ts`
- Create: `articles/app/api/admin/analytics/events/purge/route.ts`
- Modify: `articles/src/db/schema.ts` only if an index or type refinement is needed after Task 1 review.

**Interfaces:**
- `POST /api/analytics/events` accepts a bounded batch of events with `type`, `source`, `path`, required temporary analytics `sessionId`, optional `locale`, optional public article `slug`, and type-specific normalized data. It responds without exposing database details.
- `OPTIONS /api/analytics/events` answers preflight for only configured origins; disallowed origins are rejected by the handler.
- `GET /api/admin/analytics/events?cursor=<opaque>&limit=<n>` requires admin and returns newest retained events plus pagination and suggested retention days.
- `POST /api/admin/analytics/events/purge` requires admin and accepts `{ "retentionDays": integer }`, returning cutoff and deleted row count.
- The accepted purge range is 1 through 3650 days; missing/invalid environment configuration falls back to 30 days.
- Public article events resolve the slug against currently published database articles; `article_visit_counts` increments atomically with insertion of an accepted article-view event.

- [ ] Implement strict parsing for the event enum, origins, path normalization, session UUID, locale, coordinates, scroll buckets, and payload/batch size.
- [ ] Implement database insertion and atomic article counter upsert; keep article aggregate changes limited to article-view events.
- [ ] Implement admin-only cursor-paginated event listing, omitting internal fields and retaining only the display contract.
- [ ] Implement admin-only manual purge with `ANALYTICS_RETENTION_DAYS` as the suggested/default value and an explicit integer override from 1 through 3650; never touch aggregate counters.
- [ ] Add throttling/batch bounds appropriate to the current Vercel + Neon runtime without persisting IP addresses.
- [ ] Commit the endpoint and server data layer separately from the schema commit.

### Task 3: Admin event screen and article visit metrics

**Files:**
- Create: `articles/src/admin/AdminEvents.tsx`
- Modify: `articles/src/admin/AdminFrame.tsx`
- Modify: `articles/src/admin/AdminHome.tsx`
- Create: `articles/app/admin/eventos/page.tsx`
- Modify: `articles/src/api/adminReport.ts`
- Modify: `articles/src/admin/AdminReport.tsx`

**Interfaces:**
- Adds `/admin/eventos` and an **Eventos** tab visible only inside the existing admin gate.
- The screen shows event time, type, source app, path, locale, temporary session ID, article slug, and rounded location when present; it supports the cursor contract from Task 2.
- The screen initializes the purge days field from the server suggestion, allows the admin to change it, and displays the cutoff and deleted count after successful purge.
- `AdminReportArticle` gains `views: number`, defaulting to zero when no aggregate row exists; the report table adds a **Visitas** column.

- [ ] Add the protected page route and tab wiring without changing the existing report, comments, or posts routes.
- [ ] Add the paginated event list with explicit loading, empty, and error states.
- [ ] Add the numeric retention control and explicit purge action, showing the server-returned cutoff and number removed.
- [ ] Include article aggregate totals in the existing report API and display them in its table.
- [ ] Commit the admin UI and report integration.

### Task 4: Articles client-side event collection

**Files:**
- Create: `articles/src/analytics/client.ts`
- Create: `articles/src/analytics/AnalyticsTracker.tsx`
- Create: `articles/src/analytics/LocationShareControl.tsx`
- Modify: `articles/src/AppRoutes.tsx`
- Modify: `articles/src/embed/useEmbedBridge.ts`
- Modify: `articles/src/components/ArticleShare.tsx`
- Modify: `articles/src/components/ArticleReactions.tsx` only if the embed bridge needs a shared analytics-session accessor.

**Interfaces:**
- `trackAnalyticsEvent(event)` sends a non-blocking event batch to the Articles endpoint and safely no-ops on network failure.
- `AnalyticsTracker` observes public router location, produces one page view per public route, records bounded click coordinates and throttled scroll buckets, and ignores `/admin` routes.
- The client obtains a random analytics session ID in `sessionStorage`; an origin-validated parent preferences message may replace it with the Portfólio tab session ID while embedded.
- The location control requests browser geolocation only after click, rounds coordinates to one decimal place before dispatch, and never persists the raw browser result.

- [ ] Add a session-scoped analytics identifier independent from the existing authentication/comment session and a non-blocking event sender.
- [ ] Add public route, click, and scroll tracking with normalized paths, coordinates, and scroll progress; exclude admin and preview pages.
- [ ] Extend the existing embed preferences contract to accept the analytics session ID only from the validated Portfólio origin and keep the direct Articles session when no bridge is active.
- [ ] Emit `article_pdf_download` only after PDF generation reaches the existing download action; do not send PDF content or article text.
- [ ] Add an explicit optional location-share control; transmit only rounded coordinates after permission succeeds.
- [ ] Commit the Articles instrumentation and bridge handling.

### Task 5: Portfólio client-side event collection

**Files:**
- Create: `portifolio/src/analytics/client.ts`
- Create: `portifolio/src/analytics/AnalyticsTracker.tsx`
- Modify: `portifolio/src/App.tsx`
- Modify: `portifolio/src/embed/messages.ts`
- Modify: `portifolio/src/components/ResumeDownload.tsx`
- Modify: `portifolio/src/components/Footer.tsx` only if needed to place the explicit location-share control.

**Interfaces:**
- Portfólio sends the same event schema directly to the Articles endpoint using Vite-exposed `VITE_ANALYTICS_API_ORIGIN` at build time, defaulting to the production Articles origin.
- One random ID per browser tab groups Portfólio and embedded Articles events; the ID is passed through the existing `preferences` message.
- The Portfolio tracker records its own initial/SPA routes, bounded click coordinates, and throttled scroll buckets; it pauses portfolio page views while the Articles iframe is the active view.
- `resume_pdf_download` records PDF generation when `generateResumePdf` successfully opens the browser print/save flow. The browser does not expose confirmation that a file was ultimately saved.

- [ ] Add a sessionStorage-backed session ID and non-blocking event sender matching the Articles contract.
- [ ] Record the initial and subsequent Portfolio route views, clicks, and scroll progress while excluding the embedded blog view.
- [ ] Extend the existing origin-targeted iframe preferences message with the temporary analytics session ID.
- [ ] Record resume PDF generation after the existing PDF generation flow succeeds, without changing its output.
- [ ] Provide the optional location-sharing action in the existing footer area if the location control is hosted by Portfólio; share only the rounded result.
- [ ] Add `VITE_ANALYTICS_API_ORIGIN` to the Portfolio environment example for local/alternate deployments, with the production Articles origin as the default.
- [ ] Commit the Portfolio instrumentation independently so it can be deployed to GitHub Pages after the Articles endpoint is available.

### Task 6: Deployment and migration handoff

**Files:**
- Modify: `articles/docs/ANALYTICS.md`
- Modify: `portifolio/README.md` or `portifolio/docs/ANALYTICS.md`

- [ ] Document the ordered rollout: configure `ANALYTICS_RETENTION_DAYS` and allowed origins in Articles Vercel, apply the Neon migration explicitly, deploy Articles, then deploy the GitHub Pages Portfolio.
- [ ] Document how to confirm the admin event tab, per-article counts, manual purge behavior, and non-blocking analytics when the endpoint is unavailable.
- [ ] Document the limit on PDF reporting: the event means the generation/print-save flow succeeded, not that the visitor confirmed saving.
- [ ] Commit the rollout instructions with the owning repository changes.


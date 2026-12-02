CREATE TABLE "analytics_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_type" text NOT NULL,
	"source_app" text NOT NULL,
	"path" text NOT NULL,
	"locale" "locale",
	"session_id" uuid,
	"article_id" uuid,
	"click_x" real,
	"click_y" real,
	"click_target" text,
	"scroll_percent" integer,
	"location_latitude" real,
	"location_longitude" real,
	CONSTRAINT "analytics_events_type_check" CHECK ("event_type" in ('page_view', 'article_view', 'resume_pdf_download', 'article_pdf_download', 'click', 'scroll', 'location_shared')),
	CONSTRAINT "analytics_events_source_check" CHECK ("source_app" in ('portfolio', 'articles')),
	CONSTRAINT "analytics_events_path_check" CHECK (left("path", 1) = '/' and char_length("path") <= 512),
	CONSTRAINT "analytics_events_click_coordinates_check" CHECK (("click_x" is null and "click_y" is null) or ("click_x" is not null and "click_y" is not null and "click_x" between 0 and 1 and "click_y" between 0 and 1)),
	CONSTRAINT "analytics_events_click_target_check" CHECK ("click_target" is null or "click_target" in ('a', 'button', 'summary', 'label', 'other')),
	CONSTRAINT "analytics_events_scroll_percent_check" CHECK ("scroll_percent" is null or ("scroll_percent" between 0 and 100 and "scroll_percent" % 10 = 0)),
	CONSTRAINT "analytics_events_location_pair_check" CHECK (("location_latitude" is null and "location_longitude" is null) or ("location_latitude" is not null and "location_longitude" is not null and "location_latitude" between -90 and 90 and "location_longitude" between -180 and 180))
);
--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "analytics_events_created_at_id_idx" ON "analytics_events" USING btree ("created_at", "id");
--> statement-breakpoint
CREATE INDEX "analytics_events_session_created_idx" ON "analytics_events" USING btree ("session_id", "created_at");
--> statement-breakpoint
CREATE INDEX "analytics_events_source_path_created_idx" ON "analytics_events" USING btree ("source_app", "path", "created_at");
--> statement-breakpoint
CREATE INDEX "analytics_events_article_created_idx" ON "analytics_events" USING btree ("article_id", "created_at");
--> statement-breakpoint
CREATE TABLE "article_visit_counts" (
	"article_id" uuid PRIMARY KEY NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "article_visit_counts_views_check" CHECK ("views" >= 0)
);
--> statement-breakpoint
ALTER TABLE "article_visit_counts" ADD CONSTRAINT "article_visit_counts_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;

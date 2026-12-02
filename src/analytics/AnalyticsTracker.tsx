"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useLocale } from "../context/LocaleContext";
import {
  ensureStandaloneAnalyticsSession,
  getAnalyticsSessionId,
  subscribeAnalyticsSession,
  trackAnalyticsEvent,
} from "./client";

export function AnalyticsTracker({ articleSlugs }: { articleSlugs: string[] }) {
  const location = useLocation();
  const { locale } = useLocale();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const lastPageKey = useRef<string | null>(null);
  const slugs = useMemo(() => new Set(articleSlugs), [articleSlugs]);

  useEffect(() => {
    const embedded = window.parent !== window;
    if (!embedded) setSessionId(ensureStandaloneAnalyticsSession());
    else setSessionId(getAnalyticsSessionId());
    return subscribeAnalyticsSession(setSessionId);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    const path = location.pathname;
    if (path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/")) return;
    const pageKey = `${path}|${locale}`;
    if (lastPageKey.current === pageKey) return;

    if (path === "/") {
      lastPageKey.current = pageKey;
      trackAnalyticsEvent({ type: "page_view", path }, locale);
      return;
    }
    const slug = path.slice(1);
    if (slug && !slug.includes("/") && slugs.has(slug)) {
      lastPageKey.current = pageKey;
      trackAnalyticsEvent({ type: "article_view", path, slug }, locale);
    }
  }, [location.pathname, locale, sessionId, slugs]);

  useEffect(() => {
    if (!sessionId) return;
    let frame = 0;
    let highestScrollBucket = 0;
    const root = document.documentElement;

    const onClick = (event: MouseEvent) => {
      const rawTarget = event.target;
      const element = rawTarget instanceof Element ? rawTarget : rawTarget instanceof Node ? rawTarget.parentElement : null;
      if (!element || element.closest("input, textarea, select, option, form, [contenteditable='true'], [data-analytics-ignore]")) return;
      const targetElement = element.closest("a, button, summary, label");
      const tag = targetElement?.tagName.toLowerCase();
      const target = tag === "a" || tag === "button" || tag === "summary" || tag === "label" ? tag : "other";
      const width = Math.max(root.scrollWidth, window.innerWidth, 1);
      const height = Math.max(root.scrollHeight, window.innerHeight, 1);
      trackAnalyticsEvent(
        {
          type: "click",
          path: location.pathname,
          x: Math.max(0, Math.min(1, event.pageX / width)),
          y: Math.max(0, Math.min(1, event.pageY / height)),
          target,
        },
        locale,
      );
    };

    const reportScroll = () => {
      frame = 0;
      const height = Math.max(root.scrollHeight, document.body.scrollHeight, window.innerHeight, 1);
      const progress = Math.max(0, Math.min(100, Math.floor(((window.scrollY + window.innerHeight) / height) * 10) * 10));
      for (let bucket = highestScrollBucket + 10; bucket <= progress; bucket += 10) {
        if (bucket <= 100) {
          trackAnalyticsEvent({ type: "scroll", path: location.pathname, percent: bucket }, locale);
          highestScrollBucket = bucket;
        }
      }
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(reportScroll);
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [location.pathname, locale, sessionId]);

  return null;
}

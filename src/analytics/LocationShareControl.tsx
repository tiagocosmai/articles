"use client";

import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useLocale } from "../context/LocaleContext";
import { trackAnalyticsEvent } from "./client";

export function LocationShareControl() {
  const { locale, t } = useLocale();
  const location = useLocation();
  const [message, setMessage] = useState<string | null>(null);

  function shareLocation() {
    if (!navigator.geolocation) {
      setMessage(t("location_share_error"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = Math.round(position.coords.latitude * 10) / 10;
        const longitude = Math.round(position.coords.longitude * 10) / 10;
        trackAnalyticsEvent({ type: "location_shared", path: location.pathname, latitude, longitude }, locale);
        setMessage(t("location_shared"));
      },
      () => setMessage(t("location_share_error")),
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000 },
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 pb-6 text-xs opacity-75">
      <button type="button" onClick={shareLocation} className="underline underline-offset-2">
        {t("share_location")}
      </button>
      {message ? <span role="status">{message}</span> : null}
    </div>
  );
}

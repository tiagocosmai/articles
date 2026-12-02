"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "./ui/DataTable";

const DEFAULT_RETENTION_DAYS = 30;

type AnalyticsEventRow = {
  id: string;
  createdAt: string;
  type: string;
  source: string;
  path: string;
  locale: string | null;
  sessionId: string | null;
  articleSlug: string | null;
  clickX: number | null;
  clickY: number | null;
  clickTarget: string | null;
  scrollPercent: number | null;
  locationLatitude: number | null;
  locationLongitude: number | null;
};

type EventPage = { events: AnalyticsEventRow[]; nextCursor: string | null; suggestedRetentionDays: number };

const typeLabels: Record<string, string> = {
  page_view: "Visualização de página",
  article_view: "Visualização de artigo",
  resume_pdf_download: "Geração de PDF do currículo",
  article_pdf_download: "Download de PDF do artigo",
  click: "Clique",
  scroll: "Rolagem",
  location_shared: "Localização compartilhada",
};

function localDate(value: string) {
  return new Date(value).toLocaleString("pt-BR");
}

function locationOf(event: AnalyticsEventRow) {
  if (event.locationLatitude === null || event.locationLongitude === null) return "—";
  return `${event.locationLatitude.toFixed(1)}, ${event.locationLongitude.toFixed(1)}`;
}

const columns: ColumnDef<any, AnalyticsEventRow>[] = [
  { id: "date", header: "Data", accessorFn: (event) => localDate(event.createdAt) },
  { id: "type", header: "Evento", accessorFn: (event) => typeLabels[event.type] ?? event.type },
  { id: "source", header: "Aplicação", accessorFn: (event) => event.source === "portfolio" ? "Portfólio" : "Articles" },
  { accessorKey: "path", header: "Caminho" },
  { id: "article", header: "Artigo", accessorFn: (event) => event.articleSlug ?? "—" },
  { id: "locale", header: "Idioma", accessorFn: (event) => event.locale ?? "—" },
  {
    id: "detail",
    header: "Detalhe",
    accessorFn: (event) => {
      if (event.type === "click" && event.clickX !== null && event.clickY !== null) {
        return `${event.clickTarget ?? "outro"} · ${Math.round(event.clickX * 100)}%, ${Math.round(event.clickY * 100)}%`;
      }
      if (event.type === "scroll" && event.scrollPercent !== null) return `${event.scrollPercent}%`;
      return locationOf(event);
    },
  },
  {
    id: "session",
    header: "Sessão",
    cell: ({ row }) => row.original.sessionId ? (
      <code title={row.original.sessionId}>{row.original.sessionId.slice(0, 8)}</code>
    ) : "—",
  },
];

export function AdminEvents() {
  const [events, setEvents] = useState<AnalyticsEventRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestedDays, setSuggestedDays] = useState(DEFAULT_RETENTION_DAYS);
  const [retentionDays, setRetentionDays] = useState(String(DEFAULT_RETENTION_DAYS));
  const [purging, setPurging] = useState(false);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [purgeMessage, setPurgeMessage] = useState<string | null>(null);
  const retentionInitialized = useRef(false);

  const load = useCallback(async (nextCursor: string | null, append: boolean) => {
    const params = new URLSearchParams({ limit: "50" });
    if (nextCursor) params.set("cursor", nextCursor);
    const response = await fetch(`/api/admin/analytics/events?${params.toString()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("load");
    const page = (await response.json()) as EventPage;
    setEvents((current) => append ? [...(current ?? []), ...page.events] : page.events);
    setCursor(page.nextCursor);
    setSuggestedDays(page.suggestedRetentionDays);
    if (!retentionInitialized.current) {
      setRetentionDays(String(page.suggestedRetentionDays));
      retentionInitialized.current = true;
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    void load(null, false).catch(() => {
      if (!stopped) setError("Não foi possível carregar os eventos.");
    }).finally(() => {
      if (!stopped) setLoading(false);
    });
    return () => {
      stopped = true;
    };
  }, [load]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      await load(cursor, true);
    } catch {
      setError("Não foi possível carregar mais eventos.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function purge() {
    const days = Number(retentionDays);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      setPurgeError("Informe um número inteiro entre 1 e 3650 dias.");
      return;
    }
    if (!window.confirm(`Excluir os eventos anteriores a ${days} dias? As contagens de visitas dos artigos serão preservadas.`)) return;
    setPurging(true);
    setPurgeError(null);
    setPurgeMessage(null);
    let purgeCompleted = false;
    try {
      const response = await fetch("/api/admin/analytics/events/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retentionDays: days }),
      });
      if (!response.ok) throw new Error("purge");
      const result = (await response.json()) as { deleted: number; cutoff: string };
      purgeCompleted = true;
      setPurgeMessage(`${result.deleted} eventos excluídos antes de ${localDate(result.cutoff)}.`);
      setEvents(null);
      setCursor(null);
      setLoading(true);
      await load(null, false);
    } catch {
      if (purgeCompleted) setError("Expurgo concluído, mas não foi possível recarregar a lista.");
      else setPurgeError("Não foi possível expurgar os eventos.");
    } finally {
      setLoading(false);
      setPurging(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-white/15 p-4">
        <label className="flex flex-col gap-1 text-sm">
          <span>Manter eventos dos últimos dias (sugestão: {suggestedDays})</span>
          <input
            type="number"
            min={1}
            max={3650}
            step={1}
            value={retentionDays}
            onChange={(event) => setRetentionDays(event.target.value)}
            className="w-40 rounded border border-white/25 bg-black/30 px-3 py-2 text-white"
          />
        </label>
        <button type="button" onClick={() => void purge()} disabled={purging}>
          {purging ? "Expurgando…" : "Expurgar eventos antigos"}
        </button>
      </div>
      {purgeMessage ? <p role="status">{purgeMessage}</p> : null}
      {purgeError ? <p role="alert">{purgeError}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {loading ? <p>Carregando eventos…</p> : null}
      {events?.length === 0 ? <p>Não há eventos retidos.</p> : null}
      {events && events.length > 0 ? <DataTable data={events} columns={columns} /> : null}
      {cursor ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore}>
          {loadingMore ? "Carregando…" : "Carregar mais"}
        </button>
      ) : null}
    </section>
  );
}

"use client";

import { AdminComments } from "./AdminComments";
import { AdminEvents } from "./AdminEvents";
import { AdminFrame } from "./AdminFrame";
import { AdminGate } from "./AdminGate";
import { AdminPosts } from "./AdminPosts";
import { AdminReport } from "./AdminReport";

export function AdminHome({
  role,
  view,
  status = null,
  article = null,
}: {
  role: "admin" | "member" | null;
  view: "report" | "comments" | "posts" | "events";
  status?: string | null;
  article?: string | null;
}) {
  return (
    <AdminGate
      role={role}
      returnPath={
        view === "report"
          ? "admin"
          : view === "comments"
            ? "admin/comentarios"
            : view === "posts"
              ? "admin/posts"
              : "admin/eventos"
      }
    >
      <AdminFrame view={view}>
        {view === "report" ? (
          <AdminReport />
        ) : view === "comments" ? (
          <AdminComments status={status} article={article} />
        ) : view === "posts" ? (
          <AdminPosts />
        ) : (
          <AdminEvents />
        )}
      </AdminFrame>
    </AdminGate>
  );
}

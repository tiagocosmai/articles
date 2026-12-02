import { neonConfig } from "@neondatabase/serverless";
import { defineConfig } from "drizzle-kit";
import WebSocket from "ws";

// Use the Node ws implementation for Neon migration connections. Node's
// built-in WebSocket can fail silently in the Drizzle Kit migration process.
neonConfig.webSocketConstructor = WebSocket;

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost/articles" },
});

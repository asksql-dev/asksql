import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is required");
}

/** Raw postgres-js client (for unsafe queries like AI-generated SQL) */
export const queryClient = postgres(connectionString, {
  max: Number(process.env.DB_MAX_CONNECTIONS || 5),
  idle_timeout: Number(process.env.DB_IDLE_TIMEOUT || 20),
  connect_timeout: Number(process.env.DB_CONNECT_TIMEOUT || 5),
  onnotice: () => {},  // Suppress harmless NOTICE messages (e.g., "schema already exists")
});

/** Drizzle ORM instance with full schema */
export const db = drizzle(queryClient, { schema });

// Re-export schema for convenience
export * as schema from "./schema.js";

// Graceful shutdown — close DB connections on process exit
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await queryClient.end({ timeout: 5 });
    process.exit(0);
  });
}

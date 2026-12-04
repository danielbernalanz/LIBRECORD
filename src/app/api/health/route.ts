import { sql } from "drizzle-orm";

import { db } from "@/db";

export async function GET() {
  try {
    if (!db) {
      return Response.json(
        { status: "error", database: "not configured" },
        { status: 503 },
      );
    }
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Database health check failed", error);
    return Response.json(
      { status: "error", database: "not connected" },
      { status: 503 },
    );
  }
}

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { getGoogleDriveConnection } from "@/lib/google-drive";

export async function GET() {
  const provider =
    process.env.STORAGE_PROVIDER ||
    (process.env.R2_BUCKET_NAME ? "r2" : "pending");
  try {
    if (!db) {
      return Response.json(
        {
          status: "error",
          database: "not configured",
          storage: provider,
        },
        { status: 503 },
      );
    }
    await db.execute(sql`select 1`);
    const driveConnected =
      provider !== "google-drive" || Boolean(await getGoogleDriveConnection());
    const status = driveConnected ? "ok" : "degraded";
    return Response.json({
      status,
      database: "connected",
      storage:
        provider === "google-drive"
          ? driveConnected
            ? "google-drive-connected"
            : "google-drive-not-connected"
          : provider === "r2" && process.env.R2_BUCKET_NAME
            ? "r2-configured"
            : "pending",
    }, { status: driveConnected ? 200 : 503 });
  } catch (error) {
    console.error("Database health check failed", error);
    return Response.json(
      { status: "error", database: "not connected" },
      { status: 503 },
    );
  }
}

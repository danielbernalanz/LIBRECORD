import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { db } from "@/db";
import * as schema from "@/db/schema";

const isProductionBuild =
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE === "phase-production-build";
const secret =
  process.env.BETTER_AUTH_SECRET ||
  (process.env.NODE_ENV === "production" && !isProductionBuild
    ? (() => {
        throw new Error("BETTER_AUTH_SECRET debe estar configurado en producción.");
      })()
    : "librecord-development-secret-change-this-value");

export const auth = betterAuth({
  database: db
    ? drizzleAdapter(db, {
        provider: "pg",
        schema,
      })
    : undefined,
  emailAndPassword: {
    enabled: true,
  },
  secret,
  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  plugins: [nextCookies()],
});

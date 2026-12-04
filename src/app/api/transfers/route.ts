import { eq, lt } from "drizzle-orm";
import { NextRequest } from "next/server";

import { db } from "@/db";
import { transferSessions } from "@/db/schema";

const CODE_PATTERN = /^[A-Z0-9]{6,8}$/;

function codeFrom(value: unknown) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

async function room(code: string) {
  if (!db) return null;
  const [result] = await db
    .select()
    .from(transferSessions)
    .where(eq(transferSessions.transferCode, code))
    .limit(1);
  return result ?? null;
}

export async function GET(request: NextRequest) {
  if (!db) {
    return Response.json({ error: "Neon no está configurado." }, { status: 503 });
  }
  const code = codeFrom(request.nextUrl.searchParams.get("code"));
  if (!code) {
    return Response.json({ error: "Código inválido." }, { status: 400 });
  }
  await db
    .delete(transferSessions)
    .where(lt(transferSessions.expiresAt, new Date()));
  const result = await room(code);
  if (!result) {
    return Response.json({ error: "La transferencia no existe." }, { status: 404 });
  }
  return Response.json(result);
}

export async function POST(request: NextRequest) {
  if (!db) {
    return Response.json({ error: "Neon no está configurado." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }
  const code = codeFrom(body.code);
  if (!code) {
    return Response.json({ error: "Código inválido." }, { status: 400 });
  }

  if (body.action === "create") {
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await db
      .insert(transferSessions)
      .values({
        transferCode: code,
        fileName: typeof body.fileName === "string" ? body.fileName : null,
        mimeType: typeof body.mimeType === "string" ? body.mimeType : null,
        fileSizeBytes:
          typeof body.fileSizeBytes === "number"
            ? String(body.fileSizeBytes)
            : null,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: transferSessions.transferCode,
        set: {
          fileName: typeof body.fileName === "string" ? body.fileName : null,
          mimeType: typeof body.mimeType === "string" ? body.mimeType : null,
          fileSizeBytes:
            typeof body.fileSizeBytes === "number"
              ? String(body.fileSizeBytes)
              : null,
          offerSdp: null,
          answerSdp: null,
          offerCandidates: [],
          answerCandidates: [],
          status: "waiting",
          expiresAt,
          updatedAt: new Date(),
        },
      });
    return Response.json({ code });
  }

  const result = await room(code);
  if (!result) {
    return Response.json({ error: "La transferencia no existe." }, { status: 404 });
  }

  if (body.action === "offer" && typeof body.sdp === "string") {
    await db
      .update(transferSessions)
      .set({ offerSdp: body.sdp, status: "offering", updatedAt: new Date() })
      .where(eq(transferSessions.transferCode, code));
  } else if (body.action === "answer" && typeof body.sdp === "string") {
    await db
      .update(transferSessions)
      .set({ answerSdp: body.sdp, status: "connected", updatedAt: new Date() })
      .where(eq(transferSessions.transferCode, code));
  } else if (
    body.action === "candidate" &&
    typeof body.candidate === "string" &&
    (body.role === "sender" || body.role === "receiver")
  ) {
    const list =
      body.role === "sender"
        ? result.offerCandidates
        : result.answerCandidates;
    if (!list.includes(body.candidate) && list.length < 50) {
      const next = [...list, body.candidate];
      await db
        .update(transferSessions)
        .set(
          body.role === "sender"
            ? { offerCandidates: next, updatedAt: new Date() }
            : { answerCandidates: next, updatedAt: new Date() },
        )
        .where(eq(transferSessions.transferCode, code));
    }
  } else if (body.action === "end") {
    await db
      .delete(transferSessions)
      .where(eq(transferSessions.transferCode, code));
  } else {
    return Response.json({ error: "Acción inválida." }, { status: 400 });
  }

  return Response.json({ code });
}

import { eq, lt } from "drizzle-orm";
import { NextRequest } from "next/server";

import { db } from "@/db";
import { watchRooms } from "@/db/schema";

const CODE_PATTERN = /^[A-Z0-9]{6,8}$/;

function normalizeCode(value: unknown) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

async function getRoom(code: string) {
  if (!db) return null;
  const [room] = await db
    .select()
    .from(watchRooms)
    .where(eq(watchRooms.roomCode, code))
    .limit(1);
  return room ?? null;
}

export async function GET(request: NextRequest) {
  if (!db) return Response.json({ error: "Neon no está configurado." }, { status: 503 });
  const code = normalizeCode(request.nextUrl.searchParams.get("code"));
  if (!code) return Response.json({ error: "Código inválido." }, { status: 400 });
  await db.delete(watchRooms).where(lt(watchRooms.expiresAt, new Date()));
  const room = await getRoom(code);
  if (!room) return Response.json({ error: "Sala no encontrada." }, { status: 404 });
  return Response.json(room);
}

export async function POST(request: NextRequest) {
  if (!db) return Response.json({ error: "Neon no está configurado." }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const code = normalizeCode(body.code);
  if (!code) return Response.json({ error: "Código inválido." }, { status: 400 });

  if (body.action === "create") {
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    await db.insert(watchRooms).values({
      roomCode: code,
      title: typeof body.title === "string" ? body.title.slice(0, 120) : "Sala Watch",
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : null,
      expiresAt,
    }).onConflictDoUpdate({
      target: watchRooms.roomCode,
      set: {
        title: typeof body.title === "string" ? body.title.slice(0, 120) : "Sala Watch",
        sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : null,
        playbackTime: "0",
        isPlaying: false,
        expiresAt,
        updatedAt: new Date(),
      },
    });
  } else if (body.action === "sync") {
    const room = await getRoom(code);
    if (!room) return Response.json({ error: "Sala no encontrada." }, { status: 404 });
    await db.update(watchRooms).set({
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : room.sourceUrl,
      playbackTime:
        typeof body.playbackTime === "number"
          ? String(Math.max(0, body.playbackTime))
          : room.playbackTime,
      isPlaying: typeof body.isPlaying === "boolean" ? body.isPlaying : room.isPlaying,
      updatedAt: new Date(),
    }).where(eq(watchRooms.roomCode, code));
  } else if (body.action === "end") {
    await db.delete(watchRooms).where(eq(watchRooms.roomCode, code));
  } else {
    return Response.json({ error: "Acción inválida." }, { status: 400 });
  }

  return Response.json({ code });
}

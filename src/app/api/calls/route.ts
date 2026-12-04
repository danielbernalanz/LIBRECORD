import { eq, lt } from "drizzle-orm";
import { NextRequest } from "next/server";

import { db } from "@/db";
import { callRooms } from "@/db/schema";

const ROOM_CODE_PATTERN = /^[A-Z0-9]{6,8}$/;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CANDIDATES = 50;

function normalizeRoomCode(value: unknown) {
  if (typeof value !== "string") return null;
  const roomCode = value.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(roomCode) ? roomCode : null;
}

async function readRoom(roomCode: string) {
  if (!db) return null;
  const [room] = await db
    .select()
    .from(callRooms)
    .where(eq(callRooms.roomCode, roomCode))
    .limit(1);
  return room ?? null;
}

export async function GET(request: NextRequest) {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const roomCode = normalizeRoomCode(
    request.nextUrl.searchParams.get("roomCode"),
  );

  if (!roomCode) {
    return Response.json(
      { error: "El código debe tener entre 6 y 8 caracteres." },
      { status: 400 },
    );
  }

  await db
    .delete(callRooms)
    .where(lt(callRooms.expiresAt, new Date()));
  const room = await readRoom(roomCode);

  if (!room) {
    return Response.json({ error: "La sala no existe." }, { status: 404 });
  }

  return Response.json(room);
}

export async function POST(request: NextRequest) {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "El cuerpo de la solicitud no es JSON válido." },
      { status: 400 },
    );
  }

  const roomCode = normalizeRoomCode(body.roomCode);

  if (!roomCode) {
    return Response.json(
      { error: "El código debe tener entre 6 y 8 caracteres." },
      { status: 400 },
    );
  }

  if (body.action === "create") {
    const expiresAt = new Date(Date.now() + ROOM_TTL_MS);
    await db
      .insert(callRooms)
      .values({ roomCode, expiresAt })
      .onConflictDoUpdate({
        target: callRooms.roomCode,
        set: {
          offerSdp: null,
          answerSdp: null,
          offerCandidates: [],
          answerCandidates: [],
          status: "waiting",
          expiresAt,
          updatedAt: new Date(),
        },
      });
    return Response.json({ roomCode });
  }

  const room = await readRoom(roomCode);

  if (!room) {
    return Response.json({ error: "La sala no existe." }, { status: 404 });
  }

  if (body.action === "end") {
    await db
      .delete(callRooms)
      .where(eq(callRooms.roomCode, roomCode));
  } else if (body.action === "offer" && typeof body.sdp === "string") {
    if (body.sdp.length > 100_000) {
      return Response.json(
        { error: "La oferta SDP excede el tamaño permitido." },
        { status: 400 },
      );
    }
    await db
      .update(callRooms)
      .set({ offerSdp: body.sdp, status: "calling", updatedAt: new Date() })
      .where(eq(callRooms.roomCode, roomCode));
  } else if (body.action === "answer" && typeof body.sdp === "string") {
    if (body.sdp.length > 100_000) {
      return Response.json(
        { error: "La respuesta SDP excede el tamaño permitido." },
        { status: 400 },
      );
    }
    await db
      .update(callRooms)
      .set({ answerSdp: body.sdp, status: "connected", updatedAt: new Date() })
      .where(eq(callRooms.roomCode, roomCode));
  } else if (
    body.action === "candidate" &&
    typeof body.candidate === "string" &&
    (body.role === "caller" || body.role === "callee")
  ) {
    if (body.candidate.length > 2_000) {
      return Response.json(
        { error: "El candidato ICE excede el tamaño permitido." },
        { status: 400 },
      );
    }
    const candidates =
      body.role === "caller" ? room.offerCandidates : room.answerCandidates;
    if (
      candidates.length < MAX_CANDIDATES &&
      !candidates.includes(body.candidate)
    ) {
      const nextCandidates = [...candidates, body.candidate];
      await db
        .update(callRooms)
        .set(
          body.role === "caller"
            ? { offerCandidates: nextCandidates, updatedAt: new Date() }
            : { answerCandidates: nextCandidates, updatedAt: new Date() },
        )
        .where(eq(callRooms.roomCode, roomCode));
    }
  } else {
    return Response.json({ error: "Acción no válida." }, { status: 400 });
  }

  return Response.json({ roomCode });
}

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

import { db } from "@/db";
import { callRooms } from "@/db/schema";

export async function GET(request: NextRequest) {
  if (!db) {
    return Response.json(
      { error: "DATABASE_URL no está configurada." },
      { status: 503 },
    );
  }

  const roomCode = request.nextUrl.searchParams
    .get("roomCode")
    ?.trim()
    .toUpperCase();

  if (!roomCode) {
    return Response.json(
      { error: "roomCode es obligatorio." },
      { status: 400 },
    );
  }

  const [room] = await db
    .select()
    .from(callRooms)
    .where(eq(callRooms.roomCode, roomCode))
    .limit(1);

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

  const body = await request.json();
  const roomCode =
    typeof body.roomCode === "string"
      ? body.roomCode.trim().toUpperCase()
      : "";

  if (!roomCode) {
    return Response.json(
      { error: "roomCode es obligatorio." },
      { status: 400 },
    );
  }

  if (body.action === "create") {
    await db
      .insert(callRooms)
      .values({ roomCode })
      .onConflictDoUpdate({
        target: callRooms.roomCode,
        set: {
          offerSdp: null,
          answerSdp: null,
          offerCandidates: [],
          answerCandidates: [],
          status: "waiting",
          updatedAt: new Date(),
        },
      });
    return Response.json({ roomCode });
  }

  const [room] = await db
    .select()
    .from(callRooms)
    .where(eq(callRooms.roomCode, roomCode))
    .limit(1);

  if (!room) {
    return Response.json({ error: "La sala no existe." }, { status: 404 });
  }

  if (body.action === "offer" && typeof body.sdp === "string") {
    await db
      .update(callRooms)
      .set({ offerSdp: body.sdp, status: "calling", updatedAt: new Date() })
      .where(eq(callRooms.roomCode, roomCode));
  } else if (body.action === "answer" && typeof body.sdp === "string") {
    await db
      .update(callRooms)
      .set({ answerSdp: body.sdp, status: "connected", updatedAt: new Date() })
      .where(eq(callRooms.roomCode, roomCode));
  } else if (
    body.action === "candidate" &&
    typeof body.candidate === "string" &&
    (body.role === "caller" || body.role === "callee")
  ) {
    const candidates =
      body.role === "caller" ? room.offerCandidates : room.answerCandidates;
    if (!candidates.includes(body.candidate)) {
      const update =
        body.role === "caller"
          ? { offerCandidates: [...candidates, body.candidate], updatedAt: new Date() }
          : { answerCandidates: [...candidates, body.candidate], updatedAt: new Date() };
      await db
        .update(callRooms)
        .set(update)
        .where(eq(callRooms.roomCode, roomCode));
    }
  } else {
    return Response.json({ error: "Acción no válida." }, { status: 400 });
  }

  return Response.json({ roomCode });
}

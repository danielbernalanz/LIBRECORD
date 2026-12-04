import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const callRooms = pgTable("call_rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomCode: text("room_code").notNull().unique(),
  offerSdp: text("offer_sdp"),
  answerSdp: text("answer_sdp"),
  offerCandidates: jsonb("offer_candidates").$type<string[]>().default([]).notNull(),
  answerCandidates: jsonb("answer_candidates").$type<string[]>().default([]).notNull(),
  status: text("status").notNull().default("waiting"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

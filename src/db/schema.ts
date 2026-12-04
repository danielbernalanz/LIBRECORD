import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("user", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const sessions = pgTable("session", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, {
    onDelete: "cascade",
  }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const accounts = pgTable("account", {
  id: uuid("id").defaultRandom().primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, {
    onDelete: "cascade",
  }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const verifications = pgTable("verification", {
  id: uuid("id").defaultRandom().primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const storedFiles = pgTable("stored_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, {
    onDelete: "cascade",
  }),
  name: text("name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: text("size_bytes").notNull(),
  storageProvider: text("storage_provider").notNull().default("pending"),
  storageKey: text("storage_key"),
  uploadSessionEncrypted: text("upload_session_encrypted"),
  uploadOffset: text("upload_offset").notNull().default("0"),
  visibility: text("visibility").notNull().default("private"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const googleDriveConnections = pgTable("google_drive_connections", {
  id: text("id").primaryKey().default("primary"),
  ownerEmail: text("owner_email").notNull(),
  refreshTokenEncrypted: text("refresh_token_encrypted"),
  folderId: text("folder_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const transferSessions = pgTable("transfer_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  transferCode: text("transfer_code").notNull().unique(),
  ownerId: uuid("owner_id").references(() => users.id, {
    onDelete: "cascade",
  }),
  fileName: text("file_name"),
  mimeType: text("mime_type"),
  fileSizeBytes: text("file_size_bytes"),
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

export const watchRooms = pgTable("watch_rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomCode: text("room_code").notNull().unique(),
  ownerId: uuid("owner_id").references(() => users.id, {
    onDelete: "cascade",
  }),
  title: text("title").notNull().default("Sala Watch"),
  sourceUrl: text("source_url"),
  playbackTime: text("playback_time").notNull().default("0"),
  isPlaying: boolean("is_playing").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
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

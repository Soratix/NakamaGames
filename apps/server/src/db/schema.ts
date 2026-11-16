import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Données stockées au strict minimum : identifiant Discord, pseudo, avatar.
// Pas d'email, pas de jeton Discord (il est révoqué juste après la connexion).
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  discordId: text("discord_id").notNull().unique(),
  username: text("username").notNull(),
  displayName: text("display_name").notNull(),
  /** Hash de l'avatar Discord (null = avatar par défaut). */
  avatarHash: text("avatar_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }).notNull().defaultNow(),
});

// Sessions de connexion. Le cookie contient un jeton aléatoire ; la base n'en garde que
// l'empreinte SHA-256 : une fuite de la base ne permet pas d'usurper une session.
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_expires_at_idx").on(t.expiresAt),
  ],
);

// Questions du quiz, gérées depuis la page d'administration.
export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    theme: text("theme").notNull(),
    prompt: text("prompt").notNull(),
    /** Réponses acceptées ; la première est affichée à la révélation. */
    answers: text("answers").array().notNull(),
    /** Chemin sur le serveur de médias (« quiz/xxxx.webp »). */
    image: text("image"),
    credit: text("credit"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("quiz_questions_theme_idx").on(t.theme)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type QuizQuestionRow = typeof quizQuestions.$inferSelect;

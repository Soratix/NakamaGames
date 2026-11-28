import { doublePrecision, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

// Tags (Manga, Film, Géographie…) : liste gérée depuis l'administration. Questions et fiches
// en portent plusieurs ; l'hôte d'une partie inclut ou exclut des tags.
export const quizTags = pgTable("quiz_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Questions du quiz, gérées depuis la page d'administration.
export const quizQuestions = pgTable("quiz_questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Identifiants des tags (quiz_tags.id). */
  tagIds: uuid("tag_ids").array().notNull().default([]),
  prompt: text("prompt").notNull(),
  /** Réponses acceptées ; la première est affichée à la révélation. */
  answers: text("answers").array().notNull(),
  /** Chemin sur le serveur de médias (« quiz/xxxx.webp »). */
  image: text("image"),
  credit: text("credit"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Catégories de fiches : chacune définit ses questions types
// (ex. Personnage → « Comment s'appelle ce personnage ? », « De quelle œuvre vient-il ? »).
export const quizCategories = pgTable("quiz_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  /** Questions types : [{ id, text }] — l'id reste stable quand on reformule le texte. */
  prompts: jsonb("prompts").$type<Array<{ id: string; text: string }>>().notNull(),
  /** Support des fiches : « image » (personnage, drapeau…) ou « text » (citation, paroles). */
  kind: text("kind").$type<"image" | "text">().notNull().default("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Fiches : une image + les réponses de chaque question type de sa catégorie.
// Chaque fiche génère automatiquement une question par question type renseignée.
export const quizCards = pgTable(
  "quiz_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => quizCategories.id, { onDelete: "restrict" }),
    /** Identifiants des tags (quiz_tags.id). */
    tagIds: uuid("tag_ids").array().notNull().default([]),
    /** Image (catégories « image ») — null pour une fiche texte. */
    image: text("image"),
    /** Texte affiché en citation (catégories « text » : citation, paroles). */
    quote: text("quote"),
    credit: text("credit"),
    /** Réponses acceptées par question type : { [idPrompt]: ["Izuku Midoriya", "Deku"] }. */
    answers: jsonb("answers").$type<Record<string, string[]>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("quiz_cards_category_idx").on(t.categoryId)],
);

// Questions de tri : des éléments (texte ou image) à remettre dans l'ordre. L'ordre enregistré
// est le bon ; il est mélangé pendant la partie.
export const quizSorts = pgTable("quiz_sorts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tagIds: uuid("tag_ids").array().notNull().default([]),
  prompt: text("prompt").notNull(),
  /** Éléments dans le BON ordre : [{ id, text, image, detail }]. */
  items: jsonb("items")
    .$type<
      Array<{ id: string; text: string | null; image: string | null; detail: string | null }>
    >()
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Questions d'estimation : la réponse est un nombre ; les points dépendent de l'écart entre la
// proposition et la bonne valeur (en % ou en unités, jusqu'à la tolérance).
export const quizEstimates = pgTable("quiz_estimates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tagIds: uuid("tag_ids").array().notNull().default([]),
  prompt: text("prompt").notNull(),
  answer: doublePrecision("answer").notNull(),
  /** Unité affichée (« marches », « km »), ou null. */
  unit: text("unit"),
  /** « percent » : écart relatif ; « absolute » : écart en unités (ex. années). */
  mode: text("mode").$type<"percent" | "absolute">().notNull().default("percent"),
  /** Écart à partir duquel on ne marque plus rien. */
  tolerance: doublePrecision("tolerance").notNull(),
  /** Précision montrée à la révélation. */
  detail: text("detail"),
  image: text("image"),
  credit: text("credit"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Undercover : paires de mots proches (civils / imposteurs), gérées depuis l'administration.
export const undercoverPairs = pgTable("undercover_pairs", {
  id: uuid("id").primaryKey().defaultRandom(),
  wordA: text("word_a").notNull(),
  wordB: text("word_b").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Bluff : mots rares et leur vraie définition, gérés depuis l'administration.
export const bluffWords = pgTable("bluff_words", {
  id: uuid("id").primaryKey().defaultRandom(),
  word: text("word").notNull(),
  definition: text("definition").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type BluffWordRow = typeof bluffWords.$inferSelect;
export type UndercoverPairRow = typeof undercoverPairs.$inferSelect;
export type QuizSortRow = typeof quizSorts.$inferSelect;
export type QuizEstimateRow = typeof quizEstimates.$inferSelect;
export type QuizTagRow = typeof quizTags.$inferSelect;
export type QuizCategoryRow = typeof quizCategories.$inferSelect;
export type QuizCardRow = typeof quizCards.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type QuizQuestionRow = typeof quizQuestions.$inferSelect;

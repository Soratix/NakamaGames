CREATE TABLE "quiz_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_tags_name_unique" UNIQUE("name")
);
--> statement-breakpoint
DROP INDEX "quiz_cards_theme_idx";--> statement-breakpoint
DROP INDEX "quiz_questions_theme_idx";--> statement-breakpoint
ALTER TABLE "quiz_cards" ADD COLUMN "tag_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD COLUMN "tag_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
-- Tags par défaut (modifiables ensuite depuis l'administration).
INSERT INTO "quiz_tags" ("name") VALUES
  ('Manga'), ('Anime'), ('Film'), ('Série'), ('Jeu vidéo'), ('Dessin animé'), ('BD / Comics'),
  ('Géographie'), ('Histoire'), ('Sciences'), ('Littérature'), ('Art'), ('Musique'),
  ('Sport'), ('Cuisine'), ('Animaux'), ('Marques')
ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint
-- Chaque ancien thème devient un tag (s'il n'existe pas déjà)…
INSERT INTO "quiz_tags" ("name")
  SELECT DISTINCT "theme" FROM "quiz_questions"
  UNION SELECT DISTINCT "theme" FROM "quiz_cards"
ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint
-- … rattaché aux questions et fiches qui le portaient.
UPDATE "quiz_questions" q SET "tag_ids" = ARRAY[t."id"] FROM "quiz_tags" t WHERE t."name" = q."theme";--> statement-breakpoint
UPDATE "quiz_cards" c SET "tag_ids" = ARRAY[t."id"] FROM "quiz_tags" t WHERE t."name" = c."theme";

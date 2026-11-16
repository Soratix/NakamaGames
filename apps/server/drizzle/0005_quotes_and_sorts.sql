CREATE TABLE "quiz_sorts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag_ids" uuid[] DEFAULT '{}' NOT NULL,
	"prompt" text NOT NULL,
	"items" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quiz_cards" ALTER COLUMN "image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_cards" ADD COLUMN "quote" text;--> statement-breakpoint
ALTER TABLE "quiz_categories" ADD COLUMN "kind" text DEFAULT 'image' NOT NULL;--> statement-breakpoint
-- Catégories par défaut, créées si absentes (base neuve : toutes ; base existante : citations et
-- paroles en plus). Modifiables ensuite dans l'onglet Catégories.
INSERT INTO "quiz_categories" ("name", "kind", "prompts") VALUES
  ('Personnage', 'image', '[{"id":"nom","text":"Comment s''appelle ce personnage ?"},{"id":"oeuvre","text":"De quelle œuvre vient ce personnage ?"}]'),
  ('Lieu / monument', 'image', '[{"id":"nom","text":"Quel est ce lieu ?"},{"id":"pays","text":"Dans quel pays se trouve ce lieu ?"}]'),
  ('Affiche', 'image', '[{"id":"titre","text":"Quel est ce film ou cette série ?"}]'),
  ('Drapeau', 'image', '[{"id":"pays","text":"De quel pays est ce drapeau ?"}]'),
  ('Logo', 'image', '[{"id":"marque","text":"Quelle est cette marque ?"}]'),
  ('Citation', 'text', '[{"id":"auteur","text":"Qui a dit cette citation ?"},{"id":"oeuvre","text":"De quelle œuvre vient cette citation ?"}]'),
  ('Paroles de musique', 'text', '[{"id":"chanson","text":"De quelle chanson viennent ces paroles ?"},{"id":"artiste","text":"Qui interprète cette chanson ?"}]')
ON CONFLICT ("name") DO NOTHING;

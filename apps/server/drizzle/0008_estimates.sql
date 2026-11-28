CREATE TABLE "quiz_estimates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag_ids" uuid[] DEFAULT '{}' NOT NULL,
	"prompt" text NOT NULL,
	"answer" double precision NOT NULL,
	"unit" text,
	"mode" text DEFAULT 'percent' NOT NULL,
	"tolerance" double precision NOT NULL,
	"detail" text,
	"image" text,
	"credit" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Questions de départ (modifiables ensuite dans l'administration, onglet Estimation). Le tag est
-- retrouvé par son nom ; s'il n'existe plus, la question reste jouable, sans tag.
INSERT INTO "quiz_estimates" ("tag_ids", "prompt", "answer", "unit", "mode", "tolerance", "detail")
SELECT ARRAY(SELECT t."id" FROM "quiz_tags" t WHERE t."name" = v.tag), v.prompt, v.answer, v.unit, v.mode, v.tolerance, v.detail
FROM (VALUES
  ('Géographie', 'Combien de marches compte la tour Eiffel, du sol jusqu''au sommet ?', 1665::double precision, 'marches'::text, 'percent'::text, 40::double precision, 'Le public peut en gravir 674, jusqu''au 2e étage.'::text),
  ('Jeu vidéo', 'En quelle année Pokémon Rouge et Vert sont-ils sortis au Japon ?', 1996, NULL, 'absolute', 10, 'Le 27 février 1996 (1999 en France, en versions Rouge et Bleue).'),
  ('Histoire', 'En quelle année la tour Eiffel a-t-elle été inaugurée ?', 1889, NULL, 'absolute', 20, 'Pour l''Exposition universelle de Paris.'),
  ('Sciences', 'Combien d''os compte le squelette d''un adulte ?', 206, 'os', 'percent', 40, NULL),
  ('Sciences', 'Quelle est la distance moyenne entre la Terre et la Lune ?', 384400, 'km', 'percent', 50, NULL),
  ('Histoire', 'En quelle année l''Homme a-t-il marché sur la Lune pour la première fois ?', 1969, NULL, 'absolute', 15, 'Neil Armstrong, mission Apollo 11.'),
  ('Géographie', 'Combien de pays sont membres de l''ONU ?', 193, 'pays', 'percent', 30, NULL),
  ('Géographie', 'Combien de départements compte la France ?', 101, 'départements', 'percent', 30, 'Dont 5 en outre-mer.'),
  ('Géographie', 'Quelle est l''altitude du mont Everest ?', 8849, 'm', 'percent', 15, 'Mesure officielle de 2020 : 8 848,86 m.'),
  ('Film', 'En quelle année est sorti le premier film Star Wars ?', 1977, NULL, 'absolute', 15, 'Star Wars, épisode IV : Un nouvel espoir.'),
  ('Musique', 'Combien de touches compte un piano standard ?', 88, 'touches', 'percent', 40, '52 blanches et 36 noires.'),
  ('Sciences', 'Quelle est la vitesse de la lumière dans le vide ?', 299792, 'km/s', 'percent', 50, 'Exactement 299 792,458 km/s.'),
  ('Manga', 'Combien de tomes compte le manga Dragon Ball (édition originale) ?', 42, 'tomes', 'percent', 40, NULL),
  ('Jeu vidéo', 'En quelle année Super Mario Bros. est-il sorti au Japon ?', 1985, NULL, 'absolute', 10, 'Sur Famicom, la NES japonaise.'),
  ('Sciences', 'Combien de dents compte une dentition adulte complète, dents de sagesse comprises ?', 32, 'dents', 'percent', 30, NULL),
  ('Marques', 'En quelle année est sorti le premier iPhone ?', 2007, NULL, 'absolute', 10, NULL),
  ('Histoire', 'En quelle année le mur de Berlin est-il tombé ?', 1989, NULL, 'absolute', 15, 'Le 9 novembre 1989.'),
  ('Sport', 'Quelle est la distance officielle d''un marathon ?', 42.195, 'km', 'percent', 20, NULL),
  ('Histoire', 'En quelle année Christophe Colomb a-t-il atteint l''Amérique ?', 1492, NULL, 'absolute', 40, NULL),
  ('Sciences', 'Combien de secondes compte une journée ?', 86400, 'secondes', 'percent', 40, NULL),
  ('Film', 'En quelle année est sorti Toy Story, le premier long métrage de Pixar ?', 1995, NULL, 'absolute', 10, 'Premier long métrage entièrement en images de synthèse.'),
  ('Jeu vidéo', 'Combien de Pokémon compte le Pokédex de la première génération ?', 151, 'Pokémon', 'percent', 30, 'De Bulbizarre à Mew.'),
  ('Jeu vidéo', 'En quelle année a été fondée l''entreprise Nintendo ?', 1889, NULL, 'absolute', 40, 'À Kyoto, pour fabriquer des cartes à jouer (hanafuda).'),
  ('Manga', 'Combien de chapitres compte le manga Naruto ?', 700, 'chapitres', 'percent', 30, 'En 72 tomes.'),
  ('Histoire', 'En quelle année a été instaurée la Ve République ?', 1958, NULL, 'absolute', 20, NULL)
) AS v(tag, prompt, answer, unit, mode, tolerance, detail);

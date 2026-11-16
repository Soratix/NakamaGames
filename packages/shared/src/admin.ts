// Types de l'administration des questions du quiz (API /api/admin/quiz/*).

export const QUESTION_LIMITS = {
  tag: 40,
  tags: 8,
  prompt: 500,
  answer: 100,
  answers: 30,
  credit: 300,
} as const;

/** Données saisies dans le formulaire (création ou modification). */
export interface QuestionInput {
  /** Identifiants des tags. */
  tagIds: string[];
  prompt: string;
  /** Réponses acceptées ; la première est celle affichée à la révélation. */
  answers: string[];
  /** Chemin sur le serveur de médias (ex. « quiz/Ab3….webp »), ou null. */
  image: string | null;
  credit: string | null;
}

export interface AdminQuestion extends QuestionInput {
  id: string;
  /** URL complète de l'image (pour l'aperçu), ou null. */
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminQuestionList {
  questions: AdminQuestion[];
  tags: AdminTag[];
}

export interface AdminTag {
  id: string;
  name: string;
  questionCount: number;
  cardCount: number;
}

export interface ImageUploadResult {
  image: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
}

export interface ImportResult {
  imported: number;
  errors: string[];
}

// --- Fiches (image + réponses → questions générées automatiquement) ---

export const CARD_LIMITS = {
  categoryName: 40,
  prompts: 6,
} as const;

/** Une question type d'une catégorie (ex. « Comment s'appelle ce personnage ? »). */
export interface CategoryPrompt {
  /** Identifiant stable : les réponses des fiches y sont rattachées. */
  id: string;
  text: string;
}

export interface CategoryInput {
  name: string;
  /** Sans id = nouvelle question type. */
  prompts: Array<{ id?: string; text: string }>;
}

export interface AdminCategory {
  id: string;
  name: string;
  prompts: CategoryPrompt[];
  cardCount: number;
}

export interface CardInput {
  categoryId: string;
  tagIds: string[];
  image: string;
  credit: string | null;
  /** Réponses acceptées par question type (clé = id du prompt). */
  answers: Record<string, string[]>;
}

export interface AdminCard extends CardInput {
  id: string;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCardList {
  cards: AdminCard[];
  categories: AdminCategory[];
  tags: AdminTag[];
}

// Types de l'administration des questions du quiz (API /api/admin/quiz/*).

export const QUESTION_LIMITS = {
  theme: 60,
  prompt: 500,
  answer: 100,
  answers: 30,
  credit: 300,
} as const;

/** Données saisies dans le formulaire (création ou modification). */
export interface QuestionInput {
  theme: string;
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
  /** Noms des thèmes existants (suggestions du formulaire). */
  themes: string[];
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

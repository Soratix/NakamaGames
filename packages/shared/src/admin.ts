// Types de l'administration des questions du quiz (API /api/admin/quiz/*).

import type { EstimateMode } from "./estimate";

export const QUESTION_LIMITS = {
  tag: 40,
  /** Un seul tag par question / fiche (le modèle en garde une liste, pour évoluer si besoin). */
  tags: 1,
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

/** Support des fiches d'une catégorie : image (personnage, drapeau…) ou texte (citation…). */
export type CategoryKind = "image" | "text";

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  /** Sans id = nouvelle question type. */
  prompts: Array<{ id?: string; text: string }>;
}

export interface AdminCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  prompts: CategoryPrompt[];
  cardCount: number;
}

export interface CardInput {
  categoryId: string;
  tagIds: string[];
  /** Image (catégorie « image ») ou null. */
  image: string | null;
  /** Texte affiché en citation (catégorie « text ») ou null. */
  quote: string | null;
  credit: string | null;
  /** Réponses acceptées par question type (clé = id du prompt). */
  answers: Record<string, string[]>;
}

export interface AdminCard extends CardInput {
  id: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCardList {
  cards: AdminCard[];
  categories: AdminCategory[];
  tags: AdminTag[];
}

// --- Questions de tri ---

export const SORT_LIMITS = {
  minItems: 3,
  maxItems: 6,
  text: 80,
  detail: 40,
  quote: 600,
} as const;

/** Un élément à ranger : un texte OU une image, et un détail facultatif montré à la révélation. */
export interface SortItemInput {
  /** Absent pour un nouvel élément. */
  id?: string;
  text: string | null;
  image: string | null;
  /** Ex. « 1895 » : affiché seulement à la révélation. */
  detail: string | null;
}

export interface SortInput {
  tagIds: string[];
  prompt: string;
  /** Dans le BON ordre. */
  items: SortItemInput[];
}

export interface AdminSortItem extends SortItemInput {
  id: string;
  imageUrl: string | null;
}

export interface AdminSort {
  id: string;
  tagIds: string[];
  prompt: string;
  items: AdminSortItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminSortList {
  sorts: AdminSort[];
  tags: AdminTag[];
}

// --- Questions d'estimation ---

export interface EstimateInput {
  tagIds: string[];
  prompt: string;
  answer: number;
  /** Unité affichée sous la question et à la révélation (« marches », « km »), ou null. */
  unit: string | null;
  mode: EstimateMode;
  /** Écart (en % ou en unités) à partir duquel on ne marque plus rien. */
  tolerance: number;
  detail: string | null;
  image: string | null;
  credit: string | null;
}

export interface AdminEstimate extends EstimateInput {
  id: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminEstimateList {
  estimates: AdminEstimate[];
  tags: AdminTag[];
}

// --- Undercover : paires de mots ---

/** Deux mots proches : l'un pour les civils, l'autre pour les imposteurs (tiré au hasard). */
export interface UndercoverPairInput {
  wordA: string;
  wordB: string;
}

export interface AdminUndercoverPair extends UndercoverPairInput {
  id: string;
  createdAt: string;
}

// --- Bluff : mots rares et leur définition ---

export interface BluffWordInput {
  word: string;
  definition: string;
}

export interface AdminBluffWord extends BluffWordInput {
  id: string;
  createdAt: string;
}

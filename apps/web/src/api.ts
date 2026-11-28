import type {
  AdminCard,
  AdminCardList,
  AdminCategory,
  AdminEstimate,
  AdminEstimateList,
  EstimateInput,
  AdminSort,
  AdminSortList,
  AdminTag,
  CardInput,
  SortInput,
  CategoryInput,
  AdminQuestion,
  AdminUndercoverPair,
  AdminBluffWord,
  BluffWordInput,
  AdminQuestionList,
  ImageUploadResult,
  ImportResult,
  MeResponse,
  QuestionInput,
  UndercoverPairInput,
} from "@nakamagames/shared";

// Petites fonctions d'appel à l'API. Les cookies de session (même origine) partent automatiquement.

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message = `Erreur ${status}`,
  ) {
    super(message);
  }
}

/** Appel JSON ; en cas d'erreur, le message renvoyé par le serveur est conservé. */
async function call<T>(method: string, path: string, body?: unknown | FormData): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(path, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined && !isForm && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `Erreur ${res.status}`;
    try {
      message = ((await res.json()) as { error?: string }).error ?? message;
    } catch {
      // Réponse non JSON : message générique.
    }
    throw new ApiError(res.status, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

function fileForm(file: File): FormData {
  const form = new FormData();
  form.append("file", file);
  return form;
}

export const api = {
  me: () => call<MeResponse>("GET", "/api/auth/me"),
  logout: () => call<void>("POST", "/api/auth/logout"),
  deleteAccount: () => call<void>("DELETE", "/api/me"),
};

/** Administration des questions du quiz (réservée aux admins côté serveur). */
export const adminApi = {
  list: () => call<AdminQuestionList>("GET", "/api/admin/quiz/questions"),
  create: (q: QuestionInput) => call<AdminQuestion>("POST", "/api/admin/quiz/questions", q),
  update: (id: string, q: QuestionInput) =>
    call<AdminQuestion>("PUT", `/api/admin/quiz/questions/${id}`, q),
  remove: (id: string) => call<void>("DELETE", `/api/admin/quiz/questions/${id}`),
  uploadImage: (file: File) =>
    call<ImageUploadResult>("POST", "/api/admin/quiz/images", fileForm(file)),
  importFile: (file: File) => call<ImportResult>("POST", "/api/admin/quiz/import", fileForm(file)),
  exportUrl: "/api/admin/quiz/export",

  categories: () => call<{ categories: AdminCategory[] }>("GET", "/api/admin/quiz/categories"),
  saveCategory: (id: string | null, c: CategoryInput) =>
    id
      ? call<AdminCategory>("PUT", `/api/admin/quiz/categories/${id}`, c)
      : call<AdminCategory>("POST", "/api/admin/quiz/categories", c),
  removeCategory: (id: string) => call<void>("DELETE", `/api/admin/quiz/categories/${id}`),

  cards: () => call<AdminCardList>("GET", "/api/admin/quiz/cards"),
  saveCard: (id: string | null, c: CardInput) =>
    id
      ? call<AdminCard>("PUT", `/api/admin/quiz/cards/${id}`, c)
      : call<AdminCard>("POST", "/api/admin/quiz/cards", c),
  removeCard: (id: string) => call<void>("DELETE", `/api/admin/quiz/cards/${id}`),

  tags: () => call<{ tags: AdminTag[] }>("GET", "/api/admin/quiz/tags"),
  saveTag: (id: string | null, name: string) =>
    id
      ? call<AdminTag>("PUT", `/api/admin/quiz/tags/${id}`, { name })
      : call<AdminTag>("POST", "/api/admin/quiz/tags", { name }),
  removeTag: (id: string) => call<void>("DELETE", `/api/admin/quiz/tags/${id}`),

  sorts: () => call<AdminSortList>("GET", "/api/admin/quiz/sorts"),
  saveSort: (id: string | null, s: SortInput) =>
    id
      ? call<AdminSort>("PUT", `/api/admin/quiz/sorts/${id}`, s)
      : call<AdminSort>("POST", "/api/admin/quiz/sorts", s),
  removeSort: (id: string) => call<void>("DELETE", `/api/admin/quiz/sorts/${id}`),

  estimates: () => call<AdminEstimateList>("GET", "/api/admin/quiz/estimates"),
  saveEstimate: (id: string | null, e: EstimateInput) =>
    id
      ? call<AdminEstimate>("PUT", `/api/admin/quiz/estimates/${id}`, e)
      : call<AdminEstimate>("POST", "/api/admin/quiz/estimates", e),
  removeEstimate: (id: string) => call<void>("DELETE", `/api/admin/quiz/estimates/${id}`),

  undercoverPairs: () =>
    call<{ pairs: AdminUndercoverPair[] }>("GET", "/api/admin/undercover/pairs"),
  saveUndercoverPair: (id: string | null, p: UndercoverPairInput) =>
    id
      ? call<AdminUndercoverPair>("PUT", `/api/admin/undercover/pairs/${id}`, p)
      : call<AdminUndercoverPair>("POST", "/api/admin/undercover/pairs", p),
  removeUndercoverPair: (id: string) => call<void>("DELETE", `/api/admin/undercover/pairs/${id}`),
  importUndercover: (text: string) =>
    call<ImportResult>("POST", "/api/admin/undercover/import", { text }),

  bluffWords: () => call<{ words: AdminBluffWord[] }>("GET", "/api/admin/bluff/words"),
  saveBluffWord: (id: string | null, w: BluffWordInput) =>
    id
      ? call<AdminBluffWord>("PUT", `/api/admin/bluff/words/${id}`, w)
      : call<AdminBluffWord>("POST", "/api/admin/bluff/words", w),
  removeBluffWord: (id: string) => call<void>("DELETE", `/api/admin/bluff/words/${id}`),
  importBluff: (text: string) => call<ImportResult>("POST", "/api/admin/bluff/import", { text }),
};

/** Lien de connexion : navigation complète vers le serveur, qui redirige vers Discord. */
export function discordLoginUrl(returnTo: string = window.location.pathname): string {
  return `/api/auth/discord/login?redirect=${encodeURIComponent(returnTo)}`;
}

// Comparaison tolérante des réponses du quiz (texte libre).
// « Les Misérables », « les miserables », « miserable » (s final gratuit) et « Les Miserabels »
// (1 faute) sont acceptés ; les nombres doivent être exacts (« 1789 » ≠ « 1798 »).

/** Articles retirés en début de réponse. */
const LEADING_ARTICLES = /^(le|la|les|l|un|une|des|du|de|d|the|a|an)\s+/;

/** Forme canonique : minuscules, sans accents ni ponctuation, sans article initial. */
export function normalizeAnswer(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ") // ponctuation, apostrophes, tirets…
    .trim()
    .replace(LEADING_ARTICLES, "")
    .trim();
}

/**
 * Pluriel gratuit : le « s » ou « x » final de chaque mot de 4 lettres ou plus est retiré
 * (« miserable » = « miserables », « jeu » = « jeux » ; « bu » ≠ « bus », mot trop court).
 */
const dropPlural = (s: string) => s.replace(/\b([a-z]{3,})[sx]\b/g, "$1");

/** Version sans espaces (« new york » = « newyork » = « new-york »). */
const compact = (s: string) => s.replace(/ /g, "");

/** Forme comparée : normalisée, sans pluriel final, sans espaces. */
const comparable = (s: string) => compact(dropPlural(normalizeAnswer(s)));

/**
 * Nombre de fautes de frappe tolérées selon la longueur (sans espaces) de la réponse attendue :
 * une faute par tranche complète de 8 lettres, 2 au maximum. « Deku » ou « Pikachu » doivent
 * être exacts, « Midoriya Izuku » en accepte une.
 */
export function typoTolerance(length: number): number {
  return Math.min(2, Math.floor(length / 8));
}

/**
 * Distance d'édition (insertion, suppression, substitution, inversion de deux lettres voisines).
 * S'arrête tôt dès que `max` est dépassé.
 */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    rows[i] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      if (i === 0) {
        rows[0]![j] = j;
        continue;
      }
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, rows[i - 2]![j - 2]! + 1);
      }
      rows[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (i > 0 && rowMin > max) return max + 1;
  }
  return rows[a.length]![b.length]!;
}

/** La proposition correspond-elle à l'une des réponses acceptées ? */
export function isCorrectAnswer(input: string, accepted: readonly string[]): boolean {
  const guess = comparable(input);
  if (!guess) return false;
  return accepted.some((answer) => {
    const expected = comparable(answer);
    if (!expected) return false;
    if (guess === expected) return true;
    if (/^\d+$/.test(expected)) return false; // nombres : exacts
    const tolerance = typoTolerance(expected.length);
    return tolerance > 0 && editDistance(guess, expected, tolerance) <= tolerance;
  });
}

/** Le message de chat dévoile-t-il la réponse ? (anti-spoiler pendant une question) */
export function revealsAnswer(message: string, accepted: readonly string[]): boolean {
  const text = ` ${normalizeAnswer(message)} `;
  if (isCorrectAnswer(message, accepted)) return true;
  return accepted.some((answer) => {
    const expected = normalizeAnswer(answer);
    return expected.length > 0 && text.includes(` ${expected} `);
  });
}

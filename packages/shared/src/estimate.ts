// Questions d'estimation du quiz : la réponse est un nombre, le plus proche marque le plus.
// Lecture des nombres tapés, calcul des points et affichage, partagés serveur / client.

/** « percent » : écart relatif à la bonne valeur ; « absolute » : écart en unités (ex. années). */
export type EstimateMode = "percent" | "absolute";

export interface EstimateScoring {
  answer: number;
  mode: EstimateMode;
  /** Écart à partir duquel on ne marque plus rien (en % ou en unités selon le mode). */
  tolerance: number;
}

export const ESTIMATE_POINTS_MAX = 100;

export const ESTIMATE_LIMITS = {
  unit: 30,
  detail: 200,
  /** Plus grande valeur absolue acceptée (réponse ou proposition). */
  maxAbs: 1e15,
  /** Tolérance en % : de 1 % à 1000 %. */
  percent: { min: 1, max: 1000, default: 50 },
  /** Proposition tapée : longueur maximale. */
  input: 40,
} as const;

/**
 * Points d'une proposition : 100 pour la valeur exacte, 0 à partir de la tolérance, et entre
 * les deux une courbe indulgente près du but : 100 × (1 − (écart / tolérance)²).
 * Ex. tolérance ±50 % : 10 % d'écart → 96, 25 % → 75, 40 % → 36.
 */
export function quizEstimatePoints(guess: number, { answer, mode, tolerance }: EstimateScoring) {
  if (!Number.isFinite(guess) || !(tolerance > 0)) return 0;
  const diff = Math.abs(guess - answer);
  if (diff === 0) return ESTIMATE_POINTS_MAX;
  // Écart relatif impossible avec une réponse nulle (refusé à l'enregistrement) : exact ou rien.
  if (mode === "percent" && answer === 0) return 0;
  const error = mode === "percent" ? (diff / Math.abs(answer)) * 100 : diff;
  const ratio = error / tolerance;
  if (ratio >= 1) return 0;
  return Math.round(ESTIMATE_POINTS_MAX * (1 - ratio * ratio));
}

const MULTIPLIERS: Array<[RegExp, number]> = [
  [/^(?:k|mille|milliers?)$/i, 1e3],
  [/^(?:millions?|mio)$/i, 1e6],
  [/^M$/, 1e6], // « 1,5 M » ; « m » minuscule = mètres, ignoré comme une unité
  [/^(?:md|mds|mrd|milliards?)$/i, 1e9],
];

/**
 * Lit un nombre tapé par un joueur ou un admin. Acceptés : espaces et apostrophes entre les
 * milliers (« 1 700 000 », « 1'700'000 »), virgule ou point décimal (« 1,5 », « 3.14 »),
 * points ou virgules de milliers (« 1.700.000 », « 1,234.5 »), multiplicateur final (« 1,5 k »,
 * « 2 M », « 3 millions », « 1,2 milliard ») et unité ignorée (« 330 m », « 1889 ans »).
 * Renvoie null si le texte n'est pas un nombre.
 */
export function parseEstimate(raw: string): number | null {
  const text = raw
    .trim()
    .replace(/[\s\u00a0\u202f'’_]+(?=\d)/g, "") // séparateurs de milliers entre chiffres
    .replace(/^≈|^~|^environ\s*/i, "")
    .replace(/−/g, "-");
  const match = /^([+-]?)(\d[\d.,]*)\s*(.*)$/su.exec(text);
  if (!match) return null;
  const [, sign, digits, rest] = match as unknown as [string, string, string, string];
  const value = parseDigits(digits);
  if (value === null) return null;

  let factor = 1;
  const tail = rest.trim();
  if (tail) {
    const word = tail.split(/[\s.]+/)[0]!;
    const found = MULTIPLIERS.find(([re]) => re.test(word));
    if (found) factor = found[1];
    // Le reste doit être une unité en lettres (« marches », « km² »), sans autre chiffre.
    const after = found ? tail.slice(word.length) : tail;
    if (!/^[\p{L}\s.'’%°²³/-]*$/u.test(after)) return null;
  }
  const result = (sign === "-" ? -1 : 1) * value * factor;
  if (!Number.isFinite(result) || Math.abs(result) > ESTIMATE_LIMITS.maxAbs) return null;
  // Arrondi pour gommer les erreurs de virgule flottante (1,1 × 1000 = 1100,0000000000002).
  return Number(result.toPrecision(12));
}

/** Partie chiffrée : « 1700000 », « 1.700.000 », « 1,5 », « 1.234,56 »… */
function parseDigits(digits: string): number | null {
  const s = digits.replace(/[.,]$/, ""); // « 12. » en fin de phrase
  if (!/^\d+(?:[.,]\d+)*$/.test(s)) return null;
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  /** « 1.700.000 » → « 1700000 » si les groupes sont bien de 3 chiffres, sinon null. */
  const ungroup = (int: string, sep: string) => {
    const parts = int.split(sep);
    if (parts[0]!.length > 3 || parts.slice(1).some((p) => p.length !== 3)) return null;
    return parts.join("");
  };
  if (dots === 0 && commas === 0) return Number(s);
  if (dots > 0 && commas > 0) {
    // Le dernier séparateur est décimal, l'autre sépare les milliers (« 1.234,5 », « 1,234.5 »).
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    const group = decimal === "," ? "." : ",";
    const parts = s.split(decimal);
    if (parts.length !== 2 || parts[1]!.includes(group)) return null;
    const int = ungroup(parts[0]!, group);
    return int === null ? null : Number(`${int}.${parts[1]}`);
  }
  const sep = dots > 0 ? "." : ",";
  if (dots + commas > 1) {
    const int = ungroup(s, sep);
    return int === null ? null : Number(int);
  }
  // Un seul séparateur : la virgule est décimale (usage français) ; un point suivi d'exactement
  // trois chiffres sépare les milliers (« 1.500 »), sinon il est décimal (« 3.14 »).
  const [int, frac] = s.split(sep) as [string, string];
  if (sep === "." && frac.length === 3 && int !== "0") return Number(int + frac);
  return Number(int + "." + frac);
}

/** Affichage à la française : « 1 700 000 », « 42,195 ». */
export function formatEstimate(value: number, unit?: string | null): string {
  const text = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6, useGrouping: "min2" })
    .format(value)
    .replace(/\u202f/g, "\u00a0");
  return unit ? `${text}\u00a0${unit}` : text;
}

/** Écart lisible d'une proposition : « +12 % », « −3 » (selon le mode de la question). */
export function formatEstimateGap(guess: number, scoring: EstimateScoring): string {
  const diff = guess - scoring.answer;
  if (diff === 0) return "exact";
  const sign = diff > 0 ? "+" : "−";
  if (scoring.mode === "percent" && scoring.answer !== 0) {
    const pct = (Math.abs(diff) / Math.abs(scoring.answer)) * 100;
    const shown = pct < 10 ? Math.round(pct * 10) / 10 : Math.round(pct);
    return `${sign}${formatEstimate(shown)}\u00a0%`;
  }
  return `${sign}${formatEstimate(Math.abs(diff))}`;
}

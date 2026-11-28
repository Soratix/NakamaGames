import { randomInt } from "node:crypto";

/** Un mot rare et sa vraie définition. */
export interface BluffWord {
  id: string;
  word: string;
  definition: string;
}

export function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Mots du Bluff, gardés en mémoire (rechargés depuis la base à chaque modification dans
 * l'administration).
 */
export class BluffWordBank {
  private words: BluffWord[];

  constructor(words: BluffWord[] = []) {
    this.words = [...words];
  }

  replaceAll(words: BluffWord[]) {
    this.words = [...words];
  }

  get size() {
    return this.words.length;
  }

  all(): readonly BluffWord[] {
    return this.words;
  }

  /** Tire `count` mots différents, en commençant par ceux pas encore joués. */
  pick(count: number, played: ReadonlySet<string>): BluffWord[] {
    const fresh = shuffle(this.words.filter((w) => !played.has(w.id)));
    const old = shuffle(this.words.filter((w) => played.has(w.id)));
    return [...fresh, ...old].slice(0, count);
  }
}

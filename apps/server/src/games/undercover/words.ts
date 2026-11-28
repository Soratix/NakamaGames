import { randomInt } from "node:crypto";

/** Une paire de mots proches (ex. Chat / Chien). */
export interface WordPair {
  id: string;
  wordA: string;
  wordB: string;
}

/**
 * Paires de mots d'Undercover, gardées en mémoire (rechargées depuis la base à chaque
 * modification dans l'administration).
 */
export class WordBank {
  private pairs: WordPair[];

  constructor(pairs: WordPair[] = []) {
    this.pairs = [...pairs];
  }

  replaceAll(pairs: WordPair[]) {
    this.pairs = [...pairs];
  }

  get size() {
    return this.pairs.length;
  }

  /** Tire une paire au hasard, en évitant celles déjà jouées (s'il en reste d'autres). */
  pick(played: ReadonlySet<string>): WordPair | null {
    if (this.pairs.length === 0) return null;
    const fresh = this.pairs.filter((p) => !played.has(p.id));
    const pool = fresh.length > 0 ? fresh : this.pairs;
    return pool[randomInt(pool.length)]!;
  }
}

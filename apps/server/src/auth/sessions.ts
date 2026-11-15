import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Database } from "../db/client";
import { sessions, users, type User } from "../db/schema";

export const SESSION_COOKIE = "ng_session";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Durée de vie d'une session. */
export const SESSION_TTL_MS = 30 * DAY_MS;
/** Une session utilisée alors qu'il lui reste moins de 15 jours est prolongée (expiration glissante). */
const RENEW_BELOW_MS = 15 * DAY_MS;

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface ValidSession {
  user: User;
  expiresAt: Date;
  /** Vrai si l'expiration vient d'être prolongée : il faut renvoyer le cookie. */
  renewed: boolean;
}

export class SessionStore {
  constructor(private readonly db: Database) {}

  async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
    return { token, expiresAt };
  }

  async validate(token: string): Promise<ValidSession | null> {
    const tokenHash = hashToken(token);
    const now = new Date();
    const [row] = await this.db
      .select({ user: users, expiresAt: sessions.expiresAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);
    if (!row) return null;

    if (row.expiresAt.getTime() - now.getTime() < RENEW_BELOW_MS) {
      const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
      await this.db.update(sessions).set({ expiresAt }).where(eq(sessions.tokenHash, tokenHash));
      return { user: row.user, expiresAt, renewed: true };
    }
    return { user: row.user, expiresAt: row.expiresAt, renewed: false };
  }

  async delete(token: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }

  /** Supprime les sessions expirées ; renvoie leur nombre. */
  async purgeExpired(): Promise<number> {
    const deleted = await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, new Date()))
      .returning({ tokenHash: sessions.tokenHash });
    return deleted.length;
  }
}

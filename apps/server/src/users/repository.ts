import { eq, sql } from "drizzle-orm";
import { discordAvatarUrl, type PublicUser } from "@nakamagames/shared";
import type { Database } from "../db/client";
import { users, type User } from "../db/schema";
import type { DiscordUser } from "../auth/discord";

/** Crée l'utilisateur à sa première connexion, ou met à jour pseudo et avatar ensuite. */
export async function upsertDiscordUser(db: Database, du: DiscordUser): Promise<User> {
  const values = {
    discordId: du.id,
    username: du.username,
    displayName: du.global_name || du.username,
    avatarHash: du.avatar ?? null,
  };
  const [user] = await db
    .insert(users)
    .values(values)
    .onConflictDoUpdate({
      target: users.discordId,
      set: {
        username: values.username,
        displayName: values.displayName,
        avatarHash: values.avatarHash,
        lastLoginAt: sql`now()`,
      },
    })
    .returning();
  if (!user) throw new Error("upsert utilisateur sans résultat");
  return user;
}

/** Supprime le compte ; les sessions sont supprimées en cascade par la base. */
export async function deleteUser(db: Database, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    avatarUrl: discordAvatarUrl(user.discordId, user.avatarHash),
  };
}

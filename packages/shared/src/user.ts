// Représentation publique d'un utilisateur : ce que le serveur envoie aux clients.
// On n'expose jamais l'identifiant Discord ; `id` est notre identifiant interne.

export interface PublicUser {
  id: string;
  /** Nom affiché (pseudo global Discord, sinon nom d'utilisateur). */
  displayName: string;
  /** Nom d'utilisateur Discord unique (ex. « soratix »). */
  username: string;
  avatarUrl: string;
}

/** Réponse de GET /api/auth/me */
export interface MeResponse {
  user: PublicUser | null;
  /** Accès à l'administration (gestion des questions). */
  isAdmin: boolean;
}

const DISCORD_CDN = "https://cdn.discordapp.com";

/**
 * URL de l'avatar Discord. Sans avatar personnalisé, Discord attribue un avatar par défaut
 * calculé à partir de l'identifiant (règle des nouveaux noms d'utilisateur : (id >> 22) % 6).
 */
export function discordAvatarUrl(discordId: string, avatarHash: string | null, size = 128): string {
  if (avatarHash) {
    const ext = avatarHash.startsWith("a_") ? "gif" : "webp";
    return `${DISCORD_CDN}/avatars/${discordId}/${avatarHash}.${ext}?size=${size}`;
  }
  const index = Number((BigInt(discordId) >> 22n) % 6n);
  return `${DISCORD_CDN}/embed/avatars/${index}.png`;
}

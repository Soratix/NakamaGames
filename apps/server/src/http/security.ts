/**
 * Ne garde qu'un chemin relatif interne au site (« /salon/ABC »).
 * Empêche les redirections ouvertes vers un autre domaine (« //evil.com », « https://… », « /\evil.com »).
 */
export function safeRedirectPath(input: unknown): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 512) return "/";
  if (!input.startsWith("/") || input.startsWith("//") || input.startsWith("/\\")) return "/";
  // Caractères de contrôle (retours à la ligne, tabulations…) : refusés.
  // eslint-disable-next-line no-control-regex -- c'est précisément ce qu'on veut détecter
  if (/[\u0000-\u001f\u007f]/.test(input)) return "/";
  return input;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Protection CSRF : une requête qui modifie quelque chose (POST, DELETE…) doit venir du site lui-même.
 * Les navigateurs envoient toujours l'en-tête Origin sur ces requêtes ; un autre site ne peut pas le falsifier.
 */
export function isAllowedOrigin(method: string, origin: string | undefined, allowed: string) {
  if (SAFE_METHODS.has(method.toUpperCase())) return true;
  return origin === allowed;
}

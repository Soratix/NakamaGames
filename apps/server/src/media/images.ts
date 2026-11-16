import { randomBytes } from "node:crypto";
import sharp, { type Metadata, type Sharp } from "sharp";

// Petit VPS : une image à la fois, sans cache mémoire.
sharp.concurrency(1);
sharp.cache(false);

export const IMAGE_MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 1280;

export class ImageError extends Error {}

/**
 * Prépare une image pour le jeu : WebP, 1280 px max sur le plus grand côté, métadonnées
 * supprimées (EXIF, GPS…), orientation appliquée. Les animations (GIF) gardent la 1re image.
 */
export async function processImage(input: Buffer) {
  let image: Sharp;
  let meta: Metadata;
  try {
    image = sharp(input, { failOn: "error", limitInputPixels: 50_000_000 });
    meta = await image.metadata();
  } catch {
    throw new ImageError("Fichier illisible : envoie une image JPEG, PNG, WebP, GIF ou AVIF.");
  }
  if (!["jpeg", "png", "webp", "gif", "avif", "heif", "tiff"].includes(meta.format ?? "")) {
    throw new ImageError("Format non pris en charge : JPEG, PNG, WebP, GIF ou AVIF.");
  }
  const { data, info } = await image
    .rotate() // applique l'orientation EXIF avant de supprimer les métadonnées
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Nom aléatoire (jamais la réponse dans l'URL), ex. « quiz/3Hq9xW…Lk.webp ». */
export function randomImagePath(game: string): string {
  return `${game}/${randomBytes(12).toString("base64url")}.webp`;
}

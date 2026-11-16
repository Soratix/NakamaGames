import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { Client } from "basic-ftp";

/**
 * Stockage des images des jeux. Les chemins sont relatifs, ex. « quiz/Ab3d….webp » :
 * l'URL publique est `${publicBase}/${chemin}`.
 */
export interface MediaStore {
  readonly publicBase: string;
  readonly kind: "ftp" | "local";
  put(relPath: string, data: Buffer): Promise<void>;
  remove(relPath: string): Promise<void>;
}

/** Chemin sûr : un dossier de jeu + un nom de fichier simple (jamais « .. »). */
export function assertSafePath(relPath: string) {
  if (!/^[a-z]+\/[A-Za-z0-9_-]{8,64}\.webp$/.test(relPath)) {
    throw new Error(`chemin de média invalide : ${relPath}`);
  }
}

/** Images gardées sur le serveur lui-même (repli quand le FTP n'est pas configuré). */
export class LocalMediaStore implements MediaStore {
  readonly kind = "local";
  readonly publicBase = "/api/media";

  constructor(readonly dir: string) {}

  async put(relPath: string, data: Buffer) {
    assertSafePath(relPath);
    const file = path.join(this.dir, relPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  async remove(relPath: string) {
    assertSafePath(relPath);
    await rm(path.join(this.dir, relPath), { force: true });
  }
}

export interface FtpOptions {
  host: string;
  user: string;
  password: string;
  /** Dossier de l'hébergement servi par le sous-domaine des médias. */
  dir: string;
  secure: boolean;
  publicBase: string;
}

/**
 * Envoi par FTP(S) vers l'hébergement OVH Perso (pas de SSH ni de Node.js là-bas).
 * Une connexion par opération : les envois sont rares (administration uniquement).
 */
export class FtpMediaStore implements MediaStore {
  readonly kind = "ftp";
  readonly publicBase: string;

  constructor(private readonly opts: FtpOptions) {
    this.publicBase = opts.publicBase.replace(/\/+$/, "");
  }

  private async withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(20_000);
    try {
      await client.access({
        host: this.opts.host,
        user: this.opts.user,
        password: this.opts.password,
        secure: this.opts.secure,
      });
      return await fn(client);
    } finally {
      client.close();
    }
  }

  async put(relPath: string, data: Buffer) {
    assertSafePath(relPath);
    const [folder, name] = relPath.split("/") as [string, string];
    await this.withClient(async (client) => {
      await client.ensureDir(`${this.opts.dir}/${folder}`); // crée et se place dans le dossier
      await client.uploadFrom(Readable.from(data), name);
    });
  }

  async remove(relPath: string) {
    assertSafePath(relPath);
    await this.withClient((client) => client.remove(`${this.opts.dir}/${relPath}`, true));
  }
}

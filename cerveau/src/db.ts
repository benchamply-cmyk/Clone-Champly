import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, rmSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { connect, createServer, type Server } from "node:net";
import { join } from "node:path";
import pg from "pg";

export type Row = Record<string, any>;
export interface Sql {
  query(text: string, params?: unknown[]): Promise<Row[]>;
}
export interface Db extends Sql {
  tx<T>(work: (sql: Sql) => Promise<T>): Promise<T>;
  /** Exécute un script de plusieurs instructions. */
  script(text: string): Promise<void>;
  close(): Promise<void>;
}

// Les colonnes DATE restent du texte AAAA-MM-JJ : pas de décalage de fuseau.
pg.types.setTypeParser(1082, (v) => v);

export function postgres(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString });
  pool.on("error", (err) => console.error("PostgreSQL :", err.message));
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    script: async (text) => void (await pool.query(text)),
    close: () => pool.end(),
    async tx(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work({ query: async (t, p) => (await client.query(t, p)).rows });
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

/**
 * Un seul programme à la fois peut ouvrir la base embarquée, sinon elle se corrompt.
 * Le verrou est une prise locale tenue ouverte : le système la ferme même après une coupure brutale.
 */
async function verrouiller(dossier: string): Promise<() => Promise<void>> {
  // macOS coupe au-delà de 103 caractères : un chemin long passe par un nom court, toujours le même pour un même dossier.
  const direct = join(dossier, "verrou");
  const chemin = Buffer.byteLength(direct) <= 100 ? direct : `/tmp/benleclone-${createHash("sha256").update(realpathSync(dossier)).digest("hex").slice(0, 24)}`;
  const ecouter = () =>
    new Promise<Server | null>((ok, ko) => {
      const s = createServer((c) => c.destroy());
      s.once("error", (err: NodeJS.ErrnoException) => (err.code === "EADDRINUSE" ? ok(null) : ko(err)));
      s.listen(chemin, () => ok(s));
    });
  const vivant = () =>
    new Promise<boolean>((ok) => {
      const c = connect(chemin, () => (c.destroy(), ok(true)));
      c.once("error", () => ok(false));
    });
  let prise = await ecouter();
  if (!prise && !(await vivant())) {
    rmSync(chemin, { force: true });
    prise = await ecouter();
  }
  if (!prise) throw new Error("Ben Le Clone est déjà ouvert : arrête-le avant d'utiliser cette commande.");
  prise.unref();
  return () => new Promise((ok) => prise.close(() => ok()));
}

/** PostgreSQL embarqué dans le programme : aucun serveur à installer. Pour un usage sur un seul ordinateur. */
export async function embarquee(dossier: string): Promise<Db> {
  mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const liberer = await verrouiller(dossier);
  try {
    const { PGlite } = await import("@electric-sql/pglite");
    const { vector } = await import("@electric-sql/pglite-pgvector");
    const lite = await PGlite.create({ dataDir: join(dossier, "base"), extensions: { vector }, parsers: { 1082: (v: string) => v } });
    return {
      query: async (t, p) => (await lite.query<Row>(t, p)).rows,
      script: async (t) => void (await lite.exec(t)),
      tx: (work) => lite.transaction((tx) => work({ query: async (t, p) => (await tx.query<Row>(t, p)).rows })),
      async close() {
        await lite.close();
        await liberer();
      },
    };
  } catch (err) {
    await liberer();
    throw err;
  }
}

export async function migrate(db: Db): Promise<void> {
  await db.script("CREATE TABLE IF NOT EXISTS migrations (nom text PRIMARY KEY, le timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.query("SELECT nom FROM migrations")).map((r) => r.nom));
  const dir = new URL("../sql/", import.meta.url);
  for (const nom of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(nom)) continue;
    const body = await readFile(new URL(nom, dir), "utf8");
    // Noms de fichiers du dépôt, jamais une saisie : interpolation sans risque.
    await db.script(`BEGIN; ${body}\nINSERT INTO migrations (nom) VALUES ('${nom}'); COMMIT;`);
  }
}

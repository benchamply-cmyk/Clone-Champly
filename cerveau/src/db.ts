import { readdir, readFile } from "node:fs/promises";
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

import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Db, Row } from "./db.js";

// Dans l'ordre des dépendances. Les clés d'accès n'en font pas partie : on en recrée sur la nouvelle machine.
const TABLES = {
  projets: ["id", "nom", "but", "statut", "prochain_pas", "maj_le"],
  depots: ["nom", "projet_id"],
  memoires: ["id", "type", "titre", "contenu", "projet_id", "tags", "origine", "source_url", "statut", "utilite", "empreinte", "cree_le", "maj_le"],
  historique: ["memoire_id", "action", "avant", "client", "le"],
  taches: ["id", "titre", "projet_id", "echeance", "priorite", "statut", "reports", "origine", "cree_le", "maj_le"],
  propositions: ["id", "memoire_id", "raison", "client", "statut", "cree_le"],
  effaces: ["empreinte", "le"],
  routines: ["id", "titre", "projet_id", "regle", "derniere", "tache_id", "cree_le"],
  automatismes: ["cle", "tache_id", "le"],
  ecarts_ignores: ["cle", "le"],
} as const;
type Copie = { format: "benleclone-1"; le: string } & Record<keyof typeof TABLES, Row[]>;

/** Toute la mémoire dans un document lisible, qui se recharge sur n'importe quelle installation. */
export async function exporter(db: Db): Promise<Copie> {
  return db.tx(async (sql) => {
    const copie: Record<string, unknown> = { format: "benleclone-1", le: new Date().toISOString() };
    for (const [table, cols] of Object.entries(TABLES))
      copie[table] = await sql.query(`SELECT ${cols.join(",")} FROM ${table} ORDER BY ${table === "historique" ? "id" : cols[0]}`);
    return copie as Copie;
  });
}

/** Recharge une copie dans une installation vide, en une seule fois : tout ou rien. */
export async function importer(db: Db, copie: Copie) {
  if (copie?.format !== "benleclone-1") throw new Error("Ce fichier n'est pas une copie de Ben Le Clone.");
  return db.tx(async (sql) => {
    const bilan: Record<string, number> = {};
    for (const table of Object.keys(TABLES)) {
      const [{ n }] = await sql.query(`SELECT count(*)::int AS n FROM ${table}`);
      if (n) throw new Error(`Cette installation contient déjà des données (${table}) : rien n'a été importé.`);
    }
    for (const [table, cols] of Object.entries(TABLES)) {
      const rows = copie[table as keyof typeof TABLES] ?? []; // table absente des copies plus anciennes
      for (const row of rows) {
        const valeurs = cols.map((c) => (c === "avant" && row[c] ? JSON.stringify(row[c]) : row[c]));
        await sql.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`, valeurs);
      }
      bilan[table] = rows.length;
    }
    return bilan;
  });
}

/** Une copie par jour, 14 gardées. */
export async function copieDuJour(db: Db, dossier: string) {
  await mkdir(dossier, { recursive: true, mode: 0o700 });
  const fichier = join(dossier, `benleclone-${new Date().toISOString().slice(0, 10)}.json`);
  await writeFile(`${fichier}.tmp`, JSON.stringify(await exporter(db)), { mode: 0o600 });
  await rename(`${fichier}.tmp`, fichier);
  const copies = (await readdir(dossier)).filter((f) => /^benleclone-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
  for (const f of copies.slice(0, -14)) await rm(join(dossier, f));
}

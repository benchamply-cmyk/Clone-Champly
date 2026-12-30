import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { Db, Row, Sql } from "./db.js";
import { BrainError } from "./erreurs.js";

/** Les lignes qu'on sait remettre dans leur état d'avant, et les colonnes concernées. */
const COLONNES = {
  taches: ["titre", "projet_id", "echeance", "priorite", "statut", "reports", "origine", "cree_le", "maj_le"],
  projets: ["nom", "but", "statut", "prochain_pas", "maj_le"],
  memoires: ["type", "titre", "contenu", "projet_id", "tags", "origine", "source_url", "statut", "empreinte", "cree_le", "maj_le"],
  propositions: ["memoire_id", "raison", "client", "statut", "cree_le"],
  routines: ["titre", "projet_id", "regle", "derniere", "tache_id", "cree_le"],
};
type Table = keyof typeof COLONNES;
type Photo = { etat: string; empreinte: string } | undefined;

/**
 * Note ce que Ben fait, pour pouvoir l'annuler. Rien n'est noté hors d'une demande (`pour`) :
 * ni les règles automatiques, ni la synchronisation de l'iPhone, ni les imports.
 */
export class Journal {
  private readonly contexte = new AsyncLocalStorage<{ client: string; groupe: string }>();
  constructor(private readonly db: Db) {}

  pour<T>(client: string, travail: () => T): T {
    return this.contexte.run({ client, groupe: randomUUID() }, travail);
  }

  // Les colonnes calculées, et l'avis de Ben, ne comptent pas comme un changement.
  private async photo(sql: Sql, table: Table, id: string): Promise<Photo> {
    const [p] = await sql.query(
      `SELECT etat::text AS etat, md5(etat::text) AS empreinte FROM (SELECT to_jsonb(x) - 'vecteur' - 'recherche' - 'utilite' AS etat FROM ${table} x WHERE id = $1 FOR UPDATE) y`,
      [id],
    );
    return p as Photo;
  }

  /** À appeler avant de modifier une ligne ; la fonction rendue s'appelle après, avec ce qui a été fait. */
  async suivre(sql: Sql, table: Table, id: string | null) {
    const c = this.contexte.getStore();
    if (!c) return async () => {};
    const avant = id ? await this.photo(sql, table, id) : undefined;
    return async (libelle: string, cible = id!) => {
      const apres = await this.photo(sql, table, cible);
      if (avant?.empreinte === apres?.empreinte) return;
      await this.noter(sql, c, libelle.slice(0, 300), table, cible, avant?.etat ?? null, apres?.empreinte ?? null);
    };
  }

  /** Un effacement ne laisse aucune trace du texte, et ne s'annule pas. */
  async definitif(sql: Sql, id: string, libelle: string) {
    await sql.query("DELETE FROM actions WHERE cible = $1", [id]);
    const c = this.contexte.getStore();
    if (c) await this.noter(sql, c, libelle, null, null, null, null);
  }

  /** Un fichier écrit ne s'annule pas d'ici, mais il compte comme la dernière action : « Annule » ne doit pas défaire celle d'avant. */
  async fichier(libelle: string) {
    const c = this.contexte.getStore();
    if (c) await this.noter(this.db, c, libelle.slice(0, 300), null, null, null, null);
  }

  private async noter(sql: Sql, c: { client: string; groupe: string }, ...valeurs: (string | null)[]) {
    await sql.query("INSERT INTO actions (groupe, client, libelle, nom_table, cible, avant, apres) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)", [c.groupe, c.client, ...valeurs]);
  }

  /** Les textes d'avant ne sont pas gardés plus d'un jour. */
  async purger() {
    await this.db.query("DELETE FROM actions WHERE le < now() - interval '1 day'");
  }

  /** La dernière demande de ce client, si elle date de moins d'un jour. */
  async derniere(client: string, sql: Sql = this.db): Promise<{ groupe: string; libelle: string; possible: boolean } | null> {
    const lignes = await sql.query(
      `SELECT groupe, libelle, nom_table FROM actions WHERE groupe = (SELECT groupe FROM actions WHERE client = $1 AND le > now() - interval '1 day' ORDER BY id DESC LIMIT 1) ORDER BY id`,
      [client],
    );
    if (!lignes.length) return null;
    const principales = lignes.filter((l) => l.nom_table !== "projets");
    const utiles = principales.length ? principales : lignes;
    return { groupe: lignes[0].groupe, libelle: `${utiles[0].libelle}${utiles.length > 1 ? ` (et ${utiles.length - 1} de plus)` : ""}`, possible: lignes.every((l) => l.nom_table) };
  }

  /** Annule la dernière demande de ce client, en entier ou pas du tout. */
  annuler(client: string, attendu?: string): Promise<{ libelle: string }> {
    return this.db.tx(async (sql) => {
      const d = await this.derniere(client, sql);
      if (!d) throw new BrainError("Rien à annuler sur les dernières 24 heures.", 404);
      if (attendu && attendu !== d.groupe) throw new BrainError("Une autre action a eu lieu depuis. Recharge la page.", 409);
      if (d.libelle.startsWith("Document créé")) throw new BrainError(`${d.libelle}. Je n'efface pas tes fichiers : retire-le de ton dossier documents si tu n'en veux pas.`, 409);
      if (!d.possible) throw new BrainError(`${d.libelle} : c'est définitif, cela ne s'annule pas.`, 409);
      const lignes = await sql.query("SELECT nom_table, cible, avant::text AS avant, apres, libelle FROM actions WHERE groupe = $1 ORDER BY id DESC", [d.groupe]);
      for (const l of lignes) await this.remettre(sql, l, lignes.length > 1);
      await sql.query("DELETE FROM actions WHERE groupe = $1", [d.groupe]);
      return { libelle: d.libelle };
    });
  }

  private async remettre(sql: Sql, l: Row, groupee: boolean) {
    const table = l.nom_table as Table;
    const actuel = await this.photo(sql, table, l.cible);
    if ((actuel?.empreinte ?? null) !== l.apres) throw new BrainError(`Cela a changé depuis (${l.libelle}) : je n'annule rien.`, 409);
    if (!l.avant) {
      if (table === "projets") {
        const [{ utilise }] = await sql.query(
          `SELECT EXISTS (SELECT 1 FROM memoires WHERE projet_id = $1) OR EXISTS (SELECT 1 FROM taches WHERE projet_id = $1)
             OR EXISTS (SELECT 1 FROM depots WHERE projet_id = $1) OR EXISTS (SELECT 1 FROM routines WHERE projet_id = $1) AS utilise`,
          [l.cible],
        );
        if (utilise && groupee) return; // projet créé au passage, et utilisé depuis : il reste
        if (utilise) throw new BrainError("Ce projet contient déjà des tâches ou des souvenirs : je ne le retire pas.", 409);
      }
      await sql.query(`DELETE FROM ${table} WHERE id = $1`, [l.cible]);
      return;
    }
    const cols = COLONNES[table];
    try {
      if (actuel) {
        // Le sens d'un souvenir est recalculé ensuite, à partir du texte remis.
        const sens = table === "memoires" ? ", vecteur = CASE WHEN r.contenu = x.contenu THEN x.vecteur END" : "";
        await sql.query(`UPDATE ${table} x SET ${cols.map((c) => `${c} = r.${c}`).join(", ")}${sens} FROM jsonb_populate_record(NULL::${table}, $2::jsonb) r WHERE x.id = $1`, [l.cible, l.avant]);
      } else await sql.query(`INSERT INTO ${table} (id, ${cols.join(",")}) SELECT id, ${cols.join(",")} FROM jsonb_populate_record(NULL::${table}, $1::jsonb)`, [l.avant]);
    } catch (err) {
      if ((err as { code?: string }).code === "23505") throw new BrainError("Un élément identique a été ajouté depuis : je n'annule rien.", 409);
      throw err;
    }
  }
}

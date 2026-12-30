import { BrainError, type Brain } from "./brain.js";
import type { Db, Row } from "./db.js";
import { findSecret } from "./secrets.js";

const ORIGINE = "automatisme";
const MAX_OUVERTES = 5;
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** « Chaque lundi : faire le bilan », « Tous les jours : … », « Le 5 de chaque mois : … ». */
export function ordreRoutine(texte: string): { titre: string; regle: string } | null {
  const m = texte.match(/^\s*(?:(?:chaque|tous\s+les|toutes\s+les)\s+(jours?(?:\s+ouvrés?)?|semaines?|mois|dimanches?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?)|le\s+(\d{1,2}|1er)\s+(?:de\s+chaque|du)\s+mois)\s*:\s*(\S[\s\S]*?)[.\s]*$/i);
  if (!m) return null;
  const titre = m[3];
  if (m[2]) {
    const jour = parseInt(m[2], 10);
    return jour >= 1 && jour <= 31 ? { titre, regle: `mois:${jour}` } : null;
  }
  const mot = m[1].toLowerCase();
  if (/^jours?$/.test(mot)) return { titre, regle: "jour" };
  if (/^jour/.test(mot)) return { titre, regle: "ouvre" };
  if (/^semaine/.test(mot)) return { titre, regle: "sem:1" };
  if (mot === "mois") return { titre, regle: "mois:1" };
  return { titre, regle: `sem:${JOURS.indexOf(mot.replace(/s$/, ""))}` };
}

export function enClair(regle: string): string {
  const [quoi, n] = regle.split(":");
  if (quoi === "jour") return "chaque jour";
  if (quoi === "ouvre") return "du lundi au vendredi";
  return quoi === "sem" ? `chaque ${JOURS[Number(n)]}` : `le ${n === "1" ? "1er" : n} de chaque mois`;
}

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const JOUR = 86_400_000;

/** La dernière échéance arrivée, aujourd'hui compris. Le 31 devient le dernier jour des mois plus courts. */
export function echeanceArrivee(regle: string, aujourdhui: string): string {
  const [quoi, n] = regle.split(":");
  const convient = (t: number) => {
    const d = new Date(t);
    if (quoi === "ouvre") return d.getUTCDay() % 6 !== 0;
    if (quoi === "sem") return d.getUTCDay() === Number(n);
    if (quoi === "mois") return d.getUTCDate() === Math.min(Number(n), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate());
    return true;
  };
  let t = Date.parse(`${aujourdhui}T00:00:00Z`);
  while (!convient(t)) t -= JOUR;
  return iso(t);
}

export class Automatismes {
  /** `regles` à faux : seules les routines demandées par Ben tournent. */
  constructor(private readonly db: Db, private readonly brain: Brain, private readonly regles = true) {}

  async ajouter(titre: string, regle: string, projet?: string): Promise<Row> {
    const secret = findSecret(titre);
    if (secret) throw new BrainError(`Refusé : le texte semble contenir un secret (${secret}).`, 422);
    const p = projet ? (await this.brain.projects()).find((x) => x.nom === projet) : null;
    const [deja] = await this.db.query("SELECT id FROM routines WHERE lower(titre) = lower($1) AND regle = $2 AND projet_id IS NOT DISTINCT FROM $3::uuid", [titre, regle, p?.id ?? null]);
    if (deja) throw new BrainError("Cette routine existe déjà.", 409);
    const hier = iso(Date.parse(`${this.brain.today()}T00:00:00Z`) - JOUR);
    const [r] = await this.db.query("INSERT INTO routines (titre, projet_id, regle, derniere) VALUES ($1,$2,$3,$4) RETURNING id, titre, regle", [titre.slice(0, 500), p?.id ?? null, regle, hier]);
    await this.passerRoutines(r.id);
    await (await this.brain.journal.suivre(this.db, "routines", null))(`Routine ajoutée : ${r.titre}`, r.id);
    return r;
  }

  async liste(): Promise<Row[]> {
    const rows = await this.db.query("SELECT r.id, r.titre, r.regle, p.nom AS projet FROM routines r LEFT JOIN projets p ON p.id = r.projet_id ORDER BY r.cree_le");
    return rows.map((r) => ({ ...r, quand: enClair(r.regle) }));
  }

  async arreter(id: string) {
    return this.db.tx(async (sql) => {
      const fait = await this.brain.journal.suivre(sql, "routines", id);
      const [r] = await sql.query("DELETE FROM routines WHERE id = $1 RETURNING titre", [id]);
      if (!r) throw new BrainError("Routine introuvable.", 404);
      await fait(`Routine arrêtée : ${r.titre}`);
      return r;
    });
  }

  /** Relançable à volonté : une échéance n'est traitée qu'une fois. */
  async passer() {
    const routines = await this.passerRoutines();
    const regles = await this.passerRegles();
    return { routines, ...regles };
  }

  private async passerRoutines(seule?: string): Promise<number> {
    let creees = 0;
    for (const r of await this.db.query("SELECT r.*, p.nom AS projet FROM routines r LEFT JOIN projets p ON p.id = r.projet_id WHERE (p.statut IS NULL OR p.statut IN ('idée','en cours')) AND ($1::uuid IS NULL OR r.id = $1)", [seule ?? null])) {
      const due = echeanceArrivee(r.regle, this.brain.today());
      const [aTraiter] = await this.db.query("UPDATE routines SET derniere = $2 WHERE id = $1 AND derniere < $2::date RETURNING tache_id", [r.id, due]);
      if (!aTraiter) continue;
      // La précédente n'est pas faite : on n'empile pas.
      if (r.tache_id && (await this.db.query("SELECT 1 FROM taches WHERE id = $1 AND statut IN ('à faire','en cours')", [r.tache_id])).length) continue;
      const t = await this.brain.addTask({ titre: r.titre, projet: r.projet ?? undefined, echeance: due }, ORIGINE);
      await this.db.query("UPDATE routines SET tache_id = $2 WHERE id = $1", [r.id, t.id]);
      creees++;
    }
    return creees;
  }

  /** Les situations qui méritent une tâche, projet par projet. Seuls les projets « en cours » comptent. */
  private async situations(): Promise<{ cle: string; titre: string; projet: string }[]> {
    const actifs = (await this.brain.projects()).filter((p) => p.statut === "en cours");
    const depots = await this.db.query("SELECT projet_id, nom, etat FROM depots WHERE etat IS NOT NULL");
    const limite = Date.now() - 7 * JOUR;
    return actifs.flatMap((p) => [
      ...(p.prochain_pas ? [] : [{ cle: `pas:${p.id}`, titre: `Définir le prochain pas de ${p.nom}`, projet: p.nom as string }]),
      ...(p.jours_sans_activite >= 14 ? [{ cle: `silence:${p.id}`, titre: `Décider pour ${p.nom} : reprendre, mettre en pause ou arrêter`, projet: p.nom as string }] : []),
      ...depots.filter((d) => d.projet_id === p.id).flatMap((d) =>
        (d.etat.pr as Row[]).filter((x) => !x.brouillon && Date.parse(x.le) < limite).map((x) => ({ cle: `pr:${d.nom}:${x.numero}`, titre: `Traiter la PR n° ${x.numero} de ${d.nom} : ${x.titre}`.slice(0, 500), projet: p.nom as string })),
      ),
    ]);
  }

  private async passerRegles() {
    if (!this.regles) return { creees: 0, resolues: 0 };
    const situations = await this.situations();
    const connues = await this.db.query("SELECT a.cle, a.tache_id, coalesce(t.statut IN ('à faire','en cours'), false) AS ouverte FROM automatismes a LEFT JOIN taches t ON t.id = a.tache_id");
    let resolues = 0;
    for (const c of connues) {
      if (situations.some((s) => s.cle === c.cle)) continue;
      // Réglé autrement : la tâche n'a plus lieu d'être, et la situation pourra être signalée à nouveau si elle revient.
      if (c.ouverte) {
        await this.brain.updateTask(c.tache_id, { statut: "abandonnée" });
        resolues++;
      }
      await this.db.query("DELETE FROM automatismes WHERE cle = $1", [c.cle]);
    }
    let ouvertes = connues.filter((c) => c.ouverte).length - resolues;
    let creees = 0;
    for (const s of situations) {
      if (ouvertes >= MAX_OUVERTES) break;
      // Déjà signalée, même si Ben a abandonné la tâche : on n'insiste pas.
      if (connues.some((c) => c.cle === s.cle)) continue;
      const t = await this.brain.addTask({ titre: s.titre, projet: s.projet, echeance: this.brain.today() }, ORIGINE);
      await this.db.query("INSERT INTO automatismes (cle, tache_id) VALUES ($1,$2)", [s.cle, t.id]);
      ouvertes++;
      creees++;
    }
    return { creees, resolues };
  }
}

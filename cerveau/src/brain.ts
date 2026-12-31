import { createHash } from "node:crypto";
import type { Db, Row, Sql } from "./db.js";
import type { Embedder } from "./embed.js";
import { BrainError } from "./erreurs.js";
import { Journal } from "./journal.js";
import { findSecret } from "./secrets.js";

export const TYPES = ["fait", "préférence", "décision", "note", "source", "procédure", "conversation"] as const;
export const STATUTS_PROJET = ["idée", "en cours", "en pause", "terminé"] as const;
export const STATUTS_TACHE = ["à faire", "en cours", "terminée", "abandonnée"] as const;
export const PRIORITES = ["haute", "moyenne", "basse"] as const;

export { BrainError };

export interface NewMemory {
  contenu: string;
  type?: (typeof TYPES)[number];
  titre?: string;
  projet?: string;
  tags?: string[];
  source_url?: string;
}
export interface Search {
  requete: string;
  projet?: string;
  type?: (typeof TYPES)[number];
  limite?: number;
}
export interface ProjectInput {
  nom: string;
  but?: string;
  statut?: (typeof STATUTS_PROJET)[number];
  prochain_pas?: string;
}
export interface TaskInput {
  titre: string;
  projet?: string;
  echeance?: string;
  priorite?: (typeof PRIORITES)[number];
}
/** `null` retire la date ou sort la tâche de son projet ; absent = inchangé. */
export interface TaskPatch {
  titre?: string;
  projet?: string | null;
  statut?: (typeof STATUTS_TACHE)[number];
  echeance?: string | null;
  priorite?: (typeof PRIORITES)[number];
}

const COLS = `m.id, m.type, m.titre, m.contenu, p.nom AS projet, m.tags, m.origine, m.source_url,
  m.statut, m.utilite, m.cree_le, m.maj_le`;
const FROM = "FROM memoires m LEFT JOIN projets p ON p.id = m.projet_id";

const hash = (text: string) =>
  createHash("sha256").update(text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");
const vec = (v: number[] | null) => (v ? JSON.stringify(v) : null);

function refuseSecrets(...texts: (string | undefined)[]) {
  const found = findSecret(texts.filter(Boolean).join("\n"));
  if (found) throw new BrainError(`Refusé : le texte semble contenir un secret (${found}). Range-le dans un gestionnaire de mots de passe.`, 422);
}

const JOURS_SANS_NOUVELLES = 14;
const JOURS_PR_OUVERTE = 7;

/** Ce qui cloche dans un projet « en cours ». Les autres statuts ne déclenchent rien, sauf les tâches en retard. */
function alertes(p: Row): string[] {
  const actif = p.statut === "en cours";
  return [
    p.taches_en_retard > 0 && `${p.taches_en_retard} tâche(s) en retard`,
    actif && !p.prochain_pas && "pas de prochain pas",
    actif && p.jours_sans_activite >= JOURS_SANS_NOUVELLES && `sans nouvelles depuis ${p.jours_sans_activite} jours`,
    actif && p.pr_anciennes > 0 && `${p.pr_anciennes} PR ouverte(s) depuis plus de ${JOURS_PR_OUVERTE} jours`,
  ].filter((x): x is string => Boolean(x));
}

export class Brain {
  readonly journal: Journal;
  constructor(private readonly db: Db, public embedder: Embedder, private readonly timezone = "Europe/Paris") {
    this.journal = new Journal(db);
  }

  /** La date du jour chez Ben, AAAA-MM-JJ. */
  today() {
    return new Date().toLocaleDateString("sv-SE", { timeZone: this.timezone });
  }

  private async projectId(sql: Sql, nom?: string): Promise<string | null> {
    if (!nom?.trim()) return null;
    refuseSecrets(nom);
    const fait = await this.journal.suivre(sql, "projets", null);
    // DO UPDATE sans effet : renvoie l'id que le projet existe déjà ou non. xmax = 0 : il vient d'être créé.
    const [row] = await sql.query(
      "INSERT INTO projets (nom) VALUES ($1) ON CONFLICT (lower(nom)) DO UPDATE SET nom = projets.nom RETURNING id, xmax = 0 AS cree",
      [nom.trim()],
    );
    if (row.cree) await fait(`Projet créé : ${nom.trim()}`, row.id);
    return row.id;
  }

  // Le calcul du sens est facultatif : une panne du modèle ne doit jamais faire perdre un souvenir.
  private async vector(text: string, role: "query" | "passage") {
    try {
      return await this.embedder.embed(text, role);
    } catch (err) {
      console.error("Vecteur non calculé :", err instanceof Error ? err.message : err);
      return null;
    }
  }

  /** `idVoulu` : identifiant choisi par un téléphone hors ligne, pour que ses actions suivantes retrouvent le souvenir. */
  async remember(input: NewMemory, client: string, idVoulu?: string) {
    const contenu = input.contenu.trim();
    if (!contenu) throw new BrainError("Contenu vide.");
    refuseSecrets(contenu, input.titre, input.source_url, ...(input.tags ?? []));
    const titre = input.titre?.trim() ?? "";
    const vecteur = await this.vector(`${titre} ${contenu}`, "passage");

    const { id, nouveau } = await this.db.tx(async (sql) => {
      const projet = await this.projectId(sql, input.projet);
      const empreinte = hash(contenu);
      if (idVoulu && (await sql.query("SELECT 1 FROM memoires WHERE id = $1", [idVoulu])).length) return { id: idVoulu, nouveau: false };
      const [created] = await sql.query(
        `INSERT INTO memoires (type, titre, contenu, projet_id, tags, origine, source_url, empreinte, vecteur, id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::uuid, gen_random_uuid()))
         ON CONFLICT (empreinte) WHERE statut = 'active' DO NOTHING RETURNING id`,
        [input.type ?? "note", titre, contenu, projet, input.tags ?? [], client, input.source_url ?? null, empreinte, vec(vecteur), idVoulu ?? null],
      );
      if (!created) {
        const [same] = await sql.query("SELECT id FROM memoires WHERE empreinte = $1 AND statut = 'active'", [empreinte]);
        return { id: same.id as string, nouveau: false };
      }
      await sql.query("INSERT INTO historique (memoire_id, action, client) VALUES ($1,'création',$2)", [created.id, client]);
      await (await this.journal.suivre(sql, "memoires", null))(`Souvenir : ${contenu}`, created.id);
      return { id: created.id as string, nouveau: true };
    });

    // Signaler les souvenirs proches : c'est l'appelant qui juge s'il y a doublon ou contradiction.
    const proches = vecteur && nouveau
      ? await this.db.query(
          `SELECT id, titre, contenu FROM memoires
           WHERE id <> $2 AND statut = 'active' AND vecteur IS NOT NULL AND vecteur <=> $1 < 0.08
           ORDER BY vecteur <=> $1 LIMIT 3`,
          [vec(vecteur), id],
        )
      : [];
    return { id, nouveau, proches };
  }

  /** Recherche hybride : mots (français) + sens, fusionnés par rang, pondérés par les retours de Ben. */
  async search({ requete, projet, type, limite = 10 }: Search): Promise<Row[]> {
    const vecteur = vec(await this.vector(requete, "query"));
    return this.db.query(
      `WITH q AS (SELECT replace(plainto_tsquery('french', $1)::text, '&', '|')::tsquery AS mots),
       base AS (
         SELECT m.id, m.recherche, m.vecteur ${FROM}
         WHERE m.statut = 'active' AND ($3::text IS NULL OR lower(p.nom) = lower($3)) AND ($4::text IS NULL OR m.type = $4)
       ),
       mots AS (
         SELECT b.id, row_number() OVER (ORDER BY ts_rank(b.recherche, q.mots) DESC) AS rang
         FROM base b, q WHERE b.recherche @@ q.mots ORDER BY rang LIMIT 50
       ),
       sens AS (
         SELECT id, row_number() OVER (ORDER BY vecteur <=> $2::vector) AS rang
         FROM base WHERE $2::vector IS NOT NULL AND vecteur IS NOT NULL ORDER BY rang LIMIT 50
       ),
       fusion AS (
         SELECT id, sum(1.0 / (60 + rang)) AS score
         FROM (SELECT * FROM mots UNION ALL SELECT * FROM sens) r GROUP BY id
       )
       SELECT ${COLS} ${FROM} JOIN fusion f ON f.id = m.id
       ORDER BY f.score * (1 + 0.1 * greatest(-5, least(5, m.utilite))) DESC, m.maj_le DESC LIMIT $5`,
      [requete, vecteur, projet ?? null, type ?? null, limite],
    );
  }

  async read(id: string) {
    const [memoire] = await this.db.query(`SELECT ${COLS} ${FROM} WHERE m.id = $1`, [id]);
    if (!memoire) throw new BrainError("Souvenir introuvable.", 404);
    const historique = await this.db.query("SELECT action, avant, client, le FROM historique WHERE memoire_id = $1 ORDER BY id", [id]);
    return { ...memoire, historique };
  }

  async correct(id: string, contenu: string, client: string) {
    contenu = contenu.trim();
    if (!contenu) throw new BrainError("Contenu vide.");
    refuseSecrets(contenu);
    const [current] = await this.db.query("SELECT titre FROM memoires WHERE id = $1 AND statut = 'active'", [id]);
    if (!current) throw new BrainError("Souvenir introuvable ou oublié.", 404);
    const vecteur = await this.vector(`${current.titre} ${contenu}`, "passage");
    await this.db.tx(async (sql) => {
      const [before] = await sql.query("SELECT contenu FROM memoires WHERE id = $1 AND statut = 'active' FOR UPDATE", [id]);
      if (!before) throw new BrainError("Souvenir introuvable ou oublié.", 404);
      const [twin] = await sql.query("SELECT id FROM memoires WHERE empreinte = $1 AND statut = 'active' AND id <> $2", [hash(contenu), id]);
      if (twin) throw new BrainError(`Un souvenir identique existe déjà (${twin.id}).`, 409);
      const fait = await this.journal.suivre(sql, "memoires", id);
      await sql.query("INSERT INTO historique (memoire_id, action, avant, client) VALUES ($1,'correction',$2,$3)", [
        id, JSON.stringify({ contenu: before.contenu }), client,
      ]);
      await sql.query("UPDATE memoires SET contenu=$2, empreinte=$3, vecteur=$4, maj_le=now() WHERE id=$1", [id, contenu, hash(contenu), vec(vecteur)]);
      await fait(`Correction : ${contenu}`);
    });
    return this.read(id);
  }

  async feedback(id: string, utile: boolean) {
    const [row] = await this.db.query("UPDATE memoires SET utilite = utilite + $2 WHERE id = $1 RETURNING id, utilite", [id, utile ? 1 : -1]);
    if (!row) throw new BrainError("Souvenir introuvable.", 404);
    return row;
  }

  async proposeForget(id: string, raison: string, client: string) {
    refuseSecrets(raison);
    const [found] = await this.db.query("SELECT id FROM memoires WHERE id = $1 AND statut = 'active'", [id]);
    if (!found) throw new BrainError("Souvenir introuvable ou déjà oublié.", 404);
    const [row] = await this.db.query(
      "INSERT INTO propositions (memoire_id, raison, client) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
      [id, raison, client],
    );
    return { statut: "en attente de validation par Ben", deja_proposee: !row };
  }

  proposals() {
    return this.db.query(
      `SELECT x.id, x.raison, x.client, x.cree_le, m.id AS memoire_id, m.titre, m.contenu
       FROM propositions x JOIN memoires m ON m.id = x.memoire_id WHERE x.statut = 'en attente' ORDER BY x.cree_le`,
    );
  }

  decide(id: string, approuver: boolean, client: string) {
    return this.db.tx(async (sql) => {
      const [x] = await sql.query("SELECT memoire_id FROM propositions WHERE id = $1", [id]);
      const decidee = await this.journal.suivre(sql, "propositions", id);
      const oubliee = x && (await this.journal.suivre(sql, "memoires", x.memoire_id));
      const [p] = await sql.query("UPDATE propositions SET statut = $2 WHERE id = $1 AND statut = 'en attente' RETURNING memoire_id, statut", [
        id, approuver ? "approuvée" : "refusée",
      ]);
      if (!p) throw new BrainError("Proposition introuvable ou déjà traitée.", 404);
      if (approuver) {
        await sql.query("UPDATE memoires SET statut = 'oubliée', maj_le = now() WHERE id = $1", [p.memoire_id]);
        await sql.query("INSERT INTO historique (memoire_id, action, client) VALUES ($1,'oubli',$2)", [p.memoire_id, client]);
      }
      await oubliee?.("Souvenir oublié");
      await decidee(approuver ? "Oubli accepté" : "Oubli refusé");
      return { statut: p.statut };
    });
  }

  /** Effacement réel et définitif, historique compris. D'un souvenir importé, il reste une empreinte. Réservé à l'accès admin. */
  async erase(id: string) {
    return this.db.tx(async (sql) => {
      const [m] = await sql.query("SELECT contenu, type, source_url, origine FROM memoires WHERE id = $1 FOR UPDATE", [id]);
      if (!m) throw new BrainError("Souvenir introuvable.", 404);
      // Sans cela, l'extension ou un prochain import ramènerait un chat effacé.
      if (m.origine === "import-claude" || (m.type === "conversation" && m.source_url)) {
        // Ses versions d'avant correction aussi : c'est l'une d'elles que l'export contient.
        const avant = await sql.query("SELECT avant->>'contenu' AS contenu FROM historique WHERE memoire_id = $1 AND action = 'correction'", [id]);
        for (const texte of [m.contenu, m.source_url, ...avant.map((a) => a.contenu)].filter(Boolean))
          await sql.query("INSERT INTO effaces (empreinte) VALUES ($1) ON CONFLICT DO NOTHING", [hash(texte)]);
      }
      await sql.query("DELETE FROM memoires WHERE id = $1", [id]);
      await this.journal.definitif(sql, id, "Souvenir effacé");
      return { efface: id, ...(m.type === "conversation" && m.source_url && { chat: m.source_url as string }) };
    });
  }

  async saveProject(input: ProjectInput) {
    refuseSecrets(input.but, input.prochain_pas);
    return this.db.tx(async (sql) => {
      const id = await this.projectId(sql, input.nom);
      if (!id) throw new BrainError("Nom de projet vide.");
      const fait = await this.journal.suivre(sql, "projets", id);
      const [row] = await sql.query(
        `UPDATE projets SET but = coalesce($2, but), statut = coalesce($3, statut),
           prochain_pas = coalesce($4, prochain_pas), maj_le = now() WHERE id = $1 RETURNING *`,
        [id, input.but ?? null, input.statut ?? null, input.prochain_pas ?? null],
      );
      await fait(`Projet modifié : ${row.nom}`);
      return row;
    });
  }

  /** Tous les projets, « en cours » d'abord, avec leur dernière activité (un import ou une tâche automatique n'en est pas une) et leurs alertes. */
  async projects(): Promise<Row[]> {
    const rows = await this.db.query(
      `SELECT x.*, greatest(0, (now() AT TIME ZONE $1)::date - (x.activite AT TIME ZONE $1)::date) AS jours_sans_activite FROM (
         SELECT p.*, (SELECT count(*)::int FROM memoires m WHERE m.projet_id = p.id AND m.statut = 'active') AS souvenirs,
           (SELECT count(*)::int FROM taches t WHERE t.projet_id = p.id AND t.statut IN ('à faire','en cours')) AS taches_ouvertes,
           (SELECT count(*)::int FROM taches t WHERE t.projet_id = p.id AND t.statut IN ('à faire','en cours')
              AND t.echeance < (now() AT TIME ZONE $1)::date) AS taches_en_retard,
           greatest(p.maj_le, (SELECT max(maj_le) FROM memoires m WHERE m.projet_id = p.id AND m.origine <> 'import-claude'),
              (SELECT max(maj_le) FROM taches t WHERE t.projet_id = p.id AND (t.origine <> 'automatisme' OR t.statut = 'terminée')),
              (SELECT max((d.etat->>'pousse')::timestamptz) FROM depots d WHERE d.projet_id = p.id)) AS activite,
           (SELECT count(*)::int FROM depots d, jsonb_array_elements(d.etat->'pr') pr WHERE d.projet_id = p.id
              AND NOT (pr->>'brouillon')::boolean AND (pr->>'le')::timestamptz < now() - make_interval(days => $2)) AS pr_anciennes
         FROM projets p) x
       ORDER BY array_position(ARRAY['en cours','idée','en pause','terminé'], x.statut), x.activite DESC`,
      [this.timezone, JOURS_PR_OUVERTE],
    );
    return rows.map((p) => ({ ...p, alertes: alertes(p) }));
  }

  /** Un projet et tout ce qui permet de le reprendre. */
  async project(id: string): Promise<Row> {
    const projet = (await this.projects()).find((p) => p.id === id);
    if (!projet) throw new BrainError("Projet introuvable.", 404);
    const souvenirs = (types: string[], limite: number) =>
      this.db.query(`SELECT ${COLS} ${FROM} WHERE m.projet_id = $1 AND m.statut = 'active' AND m.type = ANY($2::text[]) ORDER BY m.maj_le DESC, m.id LIMIT $3`, [id, types, limite]);
    const [taches, depots, terminees, decisions, notes, conversations] = await Promise.all([
      this.tasks(projet.nom),
      this.db.query("SELECT nom, etat, erreur, lu_le FROM depots WHERE projet_id = $1 ORDER BY nom", [id]),
      this.db.query("SELECT id, titre, maj_le FROM taches WHERE projet_id = $1 AND statut = 'terminée' ORDER BY maj_le DESC LIMIT 5", [id]),
      souvenirs(["décision"], 10),
      souvenirs(["fait", "préférence", "procédure", "note", "source"], 10),
      souvenirs(["conversation"], 20),
    ]);
    return { ...projet, taches, depots, terminees, decisions, notes, conversations };
  }

  /** Un texte déjà importé, que Ben a depuis corrigé, fait oublier ou effacé : l'import ne doit pas le ramener. Pour un chat, `cle` est son lien. */
  async importedBefore(contenu: string, cle = contenu): Promise<boolean> {
    const rows = await this.db.query(
      `SELECT 1 FROM memoires m WHERE origine = 'import-claude' AND (
         (statut = 'oubliée' AND empreinte = $1)
         OR EXISTS (SELECT 1 FROM historique h WHERE h.memoire_id = m.id AND h.action = 'correction' AND h.avant->>'contenu' = $2))
       UNION ALL SELECT 1 FROM effaces WHERE empreinte = $3 LIMIT 1`,
      [hash(contenu.trim()), contenu.trim(), hash(cle)],
    );
    return rows.length > 0;
  }

  /** Un chat déjà importé, et si Ben l'a corrigé ou fait oublier depuis. */
  async importedChat(url: string): Promise<Row | undefined> {
    const [row] = await this.db.query(
      `SELECT id, contenu, EXISTS (SELECT 1 FROM historique h WHERE h.memoire_id = m.id AND h.action = 'correction' AND h.client <> 'import-claude') OR statut = 'oubliée' AS corrige
       FROM memoires m WHERE source_url = $1 AND (origine = 'import-claude' OR type = 'conversation') ORDER BY (statut = 'active') DESC LIMIT 1`,
      [url],
    );
    return row;
  }

  /** Un chat que Ben a effacé ou fait oublier ne revient pas, ni son texte. */
  async chatEcarte(url: string): Promise<boolean> {
    return (await this.db.query("SELECT 1 FROM effaces WHERE empreinte = $1 UNION ALL SELECT 1 FROM memoires WHERE source_url = $2 AND statut = 'oubliée' LIMIT 1", [hash(url), url])).length > 0;
  }

  /** Remplace la liste des dépôts GitHub suivis par un projet. */
  async setRepos(id: string, noms: string[]) {
    await this.db.tx(async (sql) => {
      if (!(await sql.query("SELECT id FROM projets WHERE id = $1 FOR UPDATE", [id])).length) throw new BrainError("Projet introuvable.", 404);
      const voulus = noms.map((n) => n.toLowerCase());
      await sql.query("DELETE FROM depots WHERE projet_id = $1 AND NOT (lower(nom) = ANY($2::text[]))", [id, voulus]);
      for (const nom of noms) {
        await sql.query("INSERT INTO depots (nom, projet_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [nom, id]);
        const [d] = await sql.query("SELECT d.projet_id, p.nom FROM depots d JOIN projets p ON p.id = d.projet_id WHERE lower(d.nom) = lower($1)", [nom]);
        if (d.projet_id !== id) throw new BrainError(`${nom} est déjà suivi dans « ${d.nom} ».`, 409);
      }
    });
  }

  /** Range un souvenir dans un projet, ou l'en sort (`null`). */
  async file(id: string, projet: string | null, client: string) {
    await this.db.tx(async (sql) => {
      const [avant] = await sql.query("SELECT p.nom AS projet FROM memoires m LEFT JOIN projets p ON p.id = m.projet_id WHERE m.id = $1 AND m.statut = 'active' FOR UPDATE OF m", [id]);
      if (!avant) throw new BrainError("Souvenir introuvable ou oublié.", 404);
      const fait = await this.journal.suivre(sql, "memoires", id);
      await sql.query("INSERT INTO historique (memoire_id, action, avant, client) VALUES ($1,'classement',$2,$3)", [id, JSON.stringify(avant), client]);
      await sql.query("UPDATE memoires SET projet_id = $2 WHERE id = $1", [id, await this.projectId(sql, projet ?? undefined)]);
      await fait(projet ? `Souvenir rangé dans ${projet}` : "Souvenir sorti de son projet");
    });
    return this.read(id);
  }

  addTask(input: TaskInput, client: string, idVoulu?: string): Promise<Row> {
    refuseSecrets(input.titre);
    return this.db.tx(async (sql) => {
      const projet = await this.projectId(sql, input.projet);
      const [row] = await sql.query(
        `INSERT INTO taches (titre, projet_id, echeance, priorite, origine, id) VALUES ($1,$2,$3,$4,$5,coalesce($6::uuid, gen_random_uuid()))
         ON CONFLICT (id) DO NOTHING RETURNING *`,
        [input.titre.trim(), projet, input.echeance ?? null, input.priorite ?? "moyenne", client, idVoulu ?? null],
      );
      if (row) await (await this.journal.suivre(sql, "taches", null))(`Tâche ajoutée : ${row.titre}`, row.id);
      return row ?? (await sql.query("SELECT * FROM taches WHERE id = $1", [idVoulu]))[0];
    });
  }

  updateTask(id: string, patch: TaskPatch): Promise<Row> {
    refuseSecrets(patch.titre);
    return this.db.tx(async (sql) => {
      const fait = await this.journal.suivre(sql, "taches", id);
      const projet = patch.projet ? await this.projectId(sql, patch.projet) : null;
      const [row] = await sql.query(
        `UPDATE taches SET reports = reports + CASE WHEN $3::date > echeance THEN 1 ELSE 0 END,
           statut = coalesce($2, statut), echeance = CASE WHEN $5::boolean THEN $3::date ELSE echeance END, priorite = coalesce($4, priorite),
           titre = coalesce($6, titre), projet_id = CASE WHEN $7::boolean THEN $8::uuid ELSE projet_id END, maj_le = now()
         WHERE id = $1 RETURNING *`,
        [id, patch.statut ?? null, patch.echeance ?? null, patch.priorite ?? null, patch.echeance !== undefined, patch.titre?.trim() || null, patch.projet !== undefined, projet],
      );
      if (!row) throw new BrainError("Tâche introuvable.", 404);
      await fait(`${patch.statut ? `Tâche ${patch.statut}` : "Tâche modifiée"} : ${row.titre}`);
      return row;
    });
  }

  /** Tâches ouvertes, les plus urgentes d'abord. */
  tasks(projet?: string) {
    return this.db.query(
      `SELECT t.id, t.titre, p.nom AS projet, t.echeance, t.priorite, t.statut, t.reports,
         coalesce(t.echeance < (now() AT TIME ZONE $2)::date, false) AS en_retard
       FROM taches t LEFT JOIN projets p ON p.id = t.projet_id
       WHERE t.statut IN ('à faire','en cours') AND ($1::text IS NULL OR lower(p.nom) = lower($1))
       ORDER BY t.echeance NULLS LAST, array_position(ARRAY['haute','moyenne','basse'], t.priorite), t.cree_le LIMIT 100`,
      [projet ?? null, this.timezone],
    );
  }

  /** Ce qui s'est passé ces 7 derniers jours. Un import n'est pas une activité. */
  async week() {
    const depuis = "now() - interval '7 days'";
    const [terminees, [compte], decisions, fusions] = await Promise.all([
      this.db.query(`SELECT t.titre, p.nom AS projet, t.maj_le FROM taches t LEFT JOIN projets p ON p.id = t.projet_id WHERE t.statut = 'terminée' AND t.maj_le > ${depuis} ORDER BY t.maj_le DESC`),
      this.db.query(`SELECT count(*) FILTER (WHERE cree_le > ${depuis})::int AS ajoutees, count(*) FILTER (WHERE statut = 'abandonnée' AND maj_le > ${depuis})::int AS abandonnees FROM taches WHERE origine <> 'automatisme'`),
      this.db.query(`SELECT ${COLS} ${FROM} WHERE m.type = 'décision' AND m.statut = 'active' AND m.origine <> 'import-claude' AND m.cree_le > ${depuis} ORDER BY m.cree_le DESC LIMIT 20`),
      this.db.query(`SELECT p.nom AS projet, f->>'numero' AS numero, f->>'titre' AS titre FROM depots d JOIN projets p ON p.id = d.projet_id, jsonb_array_elements(d.etat->'fusionnees') f WHERE (f->>'le')::timestamptz > ${depuis} ORDER BY f->>'le' DESC`),
    ]);
    return { terminees, decisions, fusions, ajoutees: compte.ajoutees as number, abandonnees: compte.abandonnees as number };
  }

  /** Tout ce qu'un téléphone doit garder pour fonctionner seul. */
  async snapshot() {
    const [projets, taches, souvenirs] = await Promise.all([
      this.projects(),
      this.db.query(
        `SELECT t.id, t.titre, p.nom AS projet, t.echeance, t.priorite, t.statut, t.reports FROM taches t LEFT JOIN projets p ON p.id = t.projet_id
         WHERE t.statut IN ('à faire','en cours') ORDER BY t.cree_le`,
      ),
      this.db.query(`SELECT m.id, m.type, m.titre, m.contenu, p.nom AS projet, m.source_url, to_char(m.maj_le AT TIME ZONE $1, 'YYYY-MM-DD') AS le ${FROM} WHERE m.statut = 'active' ORDER BY m.maj_le DESC`, [this.timezone]),
    ]);
    return {
      projets: projets.map(({ id, nom, but, statut, prochain_pas, alertes }) => ({ id, nom, but, statut, prochain_pas, alertes })),
      taches,
      souvenirs,
    };
  }

  /** De quoi reprendre le fil au début d'une conversation, n'importe où. */
  async context(projet?: string) {
    const [projets, taches, souvenirs, propositions] = await Promise.all([
      this.projects(),
      this.tasks(projet),
      this.db.query(
        `SELECT ${COLS} ${FROM} WHERE m.statut = 'active' AND m.type IN ('préférence','décision','fait')
           AND ($1::text IS NULL OR lower(p.nom) = lower($1) OR (m.projet_id IS NULL AND m.type = 'préférence'))
         ORDER BY m.utilite DESC, m.maj_le DESC LIMIT 25`,
        [projet ?? null],
      ),
      this.proposals(),
    ]);
    return {
      projets: projets.filter((p) => (projet ? p.nom.toLowerCase() === projet.toLowerCase() : p.statut !== "terminé")),
      taches: taches.slice(0, 20),
      souvenirs,
      oublis_a_valider: propositions.length,
    };
  }

  /** Calcule les vecteurs manquants (modèle arrivé après coup, ou panne). */
  async backfill(): Promise<number> {
    let done = 0;
    for (;;) {
      const rows = await this.db.query("SELECT id, titre, contenu, empreinte FROM memoires WHERE vecteur IS NULL AND statut = 'active' LIMIT 50");
      if (!rows.length) return done;
      for (const r of rows) {
        const v = await this.vector(`${r.titre} ${r.contenu}`, "passage");
        if (!v) return done;
        // L'empreinte évite d'écrire le vecteur d'un texte corrigé entre-temps.
        await this.db.query("UPDATE memoires SET vecteur = $2 WHERE id = $1 AND empreinte = $3", [r.id, vec(v), r.empreinte]);
        done++;
      }
    }
  }

  async stats() {
    const [row] = await this.db.query(
      "SELECT count(*)::int AS souvenirs, count(vecteur)::int AS avec_vecteur FROM memoires WHERE statut = 'active'",
    );
    return { ...row, recherche_par_sens: this.embedder.ready() };
  }
}

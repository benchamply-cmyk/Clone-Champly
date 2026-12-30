import { chmod, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { config } from "./config.js";
import { BrainError } from "./brain.js";
import type { Db } from "./db.js";

/** Ce que BenLeClone garde d'un dépôt. Aucune ligne de code n'est lue. */
export interface EtatDepot {
  pousse: string | null;
  issues: number;
  commits: { titre: string; le: string }[];
  pr: { numero: number; titre: string; le: string; brouillon: boolean }[];
  fusionnees: { numero: number; titre: string; le: string }[];
}

const fichier = () => join(config.dataDir, "github.cle");

export async function lireCle(): Promise<string | null> {
  if (config.githubCle) return config.githubCle;
  return (await readFile(fichier(), "utf8").catch(() => "")).trim() || null;
}
/** Hors de la base : la clé ne part donc jamais dans les copies de sécurité. */
export async function garderCle(cle: string) {
  await writeFile(fichier(), cle, { mode: 0o600 });
  await chmod(fichier(), 0o600);
}
export const oublierCle = () => rm(fichier(), { force: true });

/** Seules les clés à droits choisis sont acceptées : les anciennes (ghp_…) peuvent presque toujours écrire. */
export function verifierCle(cle: string) {
  if (!/^github_pat_\w{20,}$/.test(cle)) throw new BrainError("Il faut une clé « fine-grained », qui commence par github_pat_. Les autres donnent trop de droits.");
}

/** « https://github.com/ben/site.git » ou « ben/site » → « ben/site ». */
export function nomDepot(texte: string): string {
  const nom = texte.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/\.git$/, "");
  if (!/^[a-z\d][a-z\d-]{0,38}\/[\w.-]{1,100}$/i.test(nom) || /\/\.{1,2}$/.test(nom)) throw new BrainError(`« ${texte.trim().slice(0, 100)} » n'est pas un dépôt GitHub. Exemple : proprietaire/depot`);
  return nom;
}

export class GitHub {
  constructor(private readonly cle: string, private readonly url = "https://api.github.com") {}

  // Une seule méthode, toujours GET : BenLeClone ne peut rien modifier sur GitHub.
  private async get(chemin: string): Promise<any> {
    const res = await fetch(this.url + chemin, {
      headers: { authorization: `Bearer ${this.cle}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "memoire-locale" },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new BrainError("GitHub ne répond pas (pas d'Internet ?).", 503);
    });
    if (res.ok) return res.json();
    await res.body?.cancel();
    if (res.status === 409) return []; // dépôt encore vide
    if (res.status === 401) throw new BrainError("Clé GitHub refusée ou expirée.", 502);
    if (res.status === 429 || res.headers.get("x-ratelimit-remaining") === "0") throw new BrainError("GitHub demande de patienter, nouvel essai dans l'heure.", 503);
    if (res.status === 403) throw new BrainError("La clé GitHub n'a pas les droits nécessaires sur ce dépôt.", 502);
    if (res.status === 404) throw new BrainError("Dépôt introuvable, ou non autorisé pour cette clé.", 502);
    throw new BrainError(`GitHub a répondu ${res.status}.`, 502);
  }

  async depots(): Promise<string[]> {
    return (await this.get("/user/repos?per_page=100&sort=pushed")).map((r: any) => r.full_name);
  }

  async etat(nom: string): Promise<EtatDepot> {
    const [depot, commits, ouvertes, fermees] = await Promise.all([
      this.get(`/repos/${nom}`),
      this.get(`/repos/${nom}/commits?per_page=5`),
      this.get(`/repos/${nom}/pulls?state=open&per_page=100`),
      this.get(`/repos/${nom}/pulls?state=closed&sort=updated&direction=desc&per_page=20`),
    ]);
    const titre = (t: unknown) => String(t ?? "").split("\n")[0].slice(0, 200);
    return {
      pousse: depot.pushed_at ?? null,
      issues: Math.max(0, depot.open_issues_count - ouvertes.length), // GitHub y compte aussi les PR
      commits: commits.map((c: any) => ({ titre: titre(c.commit.message), le: c.commit.committer.date })),
      pr: ouvertes.map((p: any) => ({ numero: p.number, titre: titre(p.title), le: p.created_at, brouillon: Boolean(p.draft) })),
      fusionnees: fermees
        .filter((p: any) => p.merged_at)
        .sort((a: any, b: any) => b.merged_at.localeCompare(a.merged_at))
        .slice(0, 5)
        .map((p: any) => ({ numero: p.number, titre: titre(p.title), le: p.merged_at })),
    };
  }
}

/** Relit les dépôts suivis (d'un projet, ou de tous ceux qui ne sont pas terminés). En cas d'échec, l'état précédent reste. */
export async function actualiser(db: Db, github: GitHub, projet?: string) {
  const depots = await db.query(
    "SELECT d.nom FROM depots d JOIN projets p ON p.id = d.projet_id WHERE CASE WHEN $1::uuid IS NULL THEN p.statut <> 'terminé' ELSE p.id = $1 END ORDER BY d.nom",
    [projet ?? null],
  );
  const bilan = { lus: 0, erreurs: [] as string[] };
  for (const { nom } of depots) {
    try {
      await db.query("UPDATE depots SET etat = $2, erreur = NULL, lu_le = now() WHERE nom = $1", [nom, JSON.stringify(await github.etat(nom))]);
      bilan.lus++;
    } catch (err) {
      if (!(err instanceof BrainError)) console.error(err);
      const erreur = err instanceof BrainError ? err.message : "Réponse de GitHub illisible.";
      await db.query("UPDATE depots SET erreur = $2 WHERE nom = $1", [nom, erreur]);
      bilan.erreurs.push(`${nom} : ${erreur}`);
    }
  }
  return bilan;
}

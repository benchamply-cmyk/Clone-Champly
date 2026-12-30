import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BrainError } from "./brain.js";
import { plusRecent, versionDe } from "./fichiers.js";
import type { Db, Row } from "./db.js";
import type { Embedder } from "./embed.js";
import { norm } from "./projets.js";
import { findSecret } from "./secrets.js";

const EXTENSIONS = [".md", ".txt", ".pdf"];
const MAX_FICHIERS = 3000;
const MAX_OCTETS = 20 * 1024 * 1024;
const MAX_TEXTE = 400_000;
const TAILLE_PASSAGE = 1200;
/** À augmenter quand la lecture des fichiers change : tout est alors relu. */
const LECTURE = "2";
/** Distance de sens sous laquelle un passage est retenu sans mot commun (réglée sur le modèle e5-small). */
const PROCHE = 0.135;

const FOURNIS = fileURLToPath(new URL("../referentiel", import.meta.url));
const GUIDE = fileURLToPath(new URL("../MODE-EMPLOI.md", import.meta.url));

export interface Etape { titre: string; jours?: number }
interface Source { chemin: string; fichier: string; signature: string; trop?: boolean }

/** Les étapes d'une compétence : ses cases à cocher. « (J+3) » en fin de ligne donne une échéance. */
export function etapes(contenu: string): Etape[] {
  // Un exemple dans un bloc de code n'est pas une étape.
  return [...contenu.replace(/^\s*```[\s\S]*?^\s*```/gm, "").matchAll(/^\s*[-*]\s+\[ \]\s+(.+)$/gm)].slice(0, 30).map(([, brut]) => {
    const [, titre, jours] = brut.replaceAll("**", "").trim().match(/^(.*?)(?:\s*\(J\+(\d{1,3})\))?$/)!;
    return { titre: titre.slice(0, 500), ...(jours && { jours: Number(jours) }) };
  });
}

/** Titre, résumé et genre se lisent dans le fichier : rien de spécial à écrire pour en ajouter un. */
export function decrire(chemin: string, contenu: string) {
  // « CODE — Titre — v1.0 — INT » se lit plus vite sans son code ni sa version.
  const titre = contenu.match(/^#\s+(.+)$/m)?.[1].trim().replace(/^\S{2,6} — (.+?) — v[\d.]+ — (?:INT|EXT)\b.*$/, "$1") ?? basename(chemin, extname(chemin)).replace(/[-_]+/g, " ");
  const resume = contenu.split(/\n\s*\n/).map((b) => b.trim()).find((b) => b && !/^([#|>`-]|\*\s|\d+\.)/.test(b)) ?? "";
  // Une case à cocher dans un chat ou un document produit n'en fait pas un skill.
  const genre = chemin.startsWith("documents/chats/") ? "chat" : chemin.startsWith("documents/crees/") ? "document" : etapes(contenu).length ? "compétence" : chemin.startsWith("fourni/") ? "connaissance" : "document";
  return { titre: titre.slice(0, 200), resume: resume.replace(/\s+/g, " ").replaceAll("**", "").replaceAll("`", "").slice(0, 300), genre };
}

/** Coupe un texte par titres, puis par paragraphes : chaque passage se comprend seul. */
export function decouper(titreDoc: string, contenu: string): { titre: string; contenu: string }[] {
  const passages: { titre: string; contenu: string }[] = [];
  let section = "";
  let tampon = "";
  let code = false;
  const vider = () => {
    if (tampon.trim()) passages.push({ titre: [titreDoc, section].filter(Boolean).join(" › ").slice(0, 300), contenu: tampon.trim() });
    tampon = "";
  };
  for (const ligne of contenu.split("\n")) {
    if (/^\s*```/.test(ligne)) code = !code;
    const t = !code && ligne.match(/^(#{1,4})\s+(.+)$/);
    if (t) {
      vider();
      section = t[1].length === 1 ? "" : t[2].trim();
      continue;
    }
    // Une ligne interminable (PDF, texte sans paragraphes) est coupée entre deux mots.
    for (const bout of ligne.match(new RegExp(`.{1,${TAILLE_PASSAGE}}(?:\\s|$)|.{1,${TAILLE_PASSAGE}}`, "g")) ?? [""]) {
      if (tampon.length + bout.length > TAILLE_PASSAGE) vider();
      tampon += `${bout}\n`;
    }
  }
  vider();
  return passages;
}

async function lireTexte(fichier: string): Promise<string> {
  const octets = await readFile(fichier);
  if (extname(fichier).toLowerCase() !== ".pdf") return octets.toString("utf8").replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(octets)), { mergePages: false });
  if (!text.some((p) => p.trim())) throw new BrainError("PDF sans texte, sans doute scanné : Ben Le Clone ne sait pas lire les images.");
  return text.map((p, i) => `## Page ${i + 1}\n\n${p.trim()}`).join("\n\n");
}

/** Les documents que l'agent consulte : ceux livrés avec BenLeClone, et ceux que Ben dépose dans son dossier. */
export class Referentiel {
  private enCours: Promise<{ lus: number; retires: number }> | null = null;

  constructor(private readonly db: Db, private readonly sens: () => Embedder, readonly dossier = "") {}

  /** Met la base au niveau des fichiers. Un seul passage à la fois. */
  actualiser() {
    return (this.enCours ??= this.synchroniser().finally(() => (this.enCours = null)));
  }

  private async parcourir(dossier: string, prefixe: string, sortie: Source[] = []): Promise<Source[]> {
    for (const e of (await readdir(dossier, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      // Fichiers cachés et liens symboliques sont ignorés : on ne sort jamais du dossier.
      if (e.name.startsWith(".")) continue;
      const fichier = join(dossier, e.name);
      const chemin = `${prefixe}/${e.name.normalize("NFC")}`;
      if (e.isDirectory()) await this.parcourir(fichier, chemin, sortie);
      else if (e.isFile() && EXTENSIONS.includes(extname(e.name).toLowerCase()) && sortie.length < MAX_FICHIERS) {
        const s = await stat(fichier).catch(() => null); // effacé entre-temps
        if (s) sortie.push({ chemin, fichier, signature: `${LECTURE}:${s.mtimeMs}:${s.size}`, trop: s.size > MAX_OCTETS });
      }
    }
    return sortie;
  }

  private async synchroniser() {
    const sources = await this.parcourir(FOURNIS, "fourni");
    sources.push({ chemin: "fourni/mode-emploi.md", fichier: GUIDE, signature: "" });
    // Les fichiers livrés changent à la mise à jour, pas leur date : on compare leur texte.
    for (const s of sources) s.signature = `${LECTURE}:${createHash("sha256").update(await readFile(s.fichier)).digest("hex")}`;
    if (this.dossier) {
      await mkdir(this.dossier, { recursive: true, mode: 0o700 });
      sources.push(...(await this.parcourir(this.dossier, "documents")));
    }
    const connus = new Map((await this.db.query("SELECT chemin, signature FROM documents")).map((d) => [d.chemin as string, d.signature as string]));
    let lus = 0;
    for (const s of sources) {
      const avant = connus.get(s.chemin);
      connus.delete(s.chemin);
      if (avant === s.signature) continue;
      await this.ranger(s);
      lus++;
    }
    for (const chemin of connus.keys()) await this.db.query("DELETE FROM documents WHERE chemin = $1", [chemin]);
    if (lus || connus.size) await this.remplacer(sources.map((s) => s.chemin));
    return { lus, retires: connus.size };
  }

  /** « … — v1.1 » passe devant « … — v1.0 », qui reste lisible mais n'est plus cité. */
  private async remplacer(chemins: string[]) {
    const groupes = new Map<string, string[]>();
    for (const c of chemins.filter((x) => x.startsWith("documents/") && !x.startsWith("documents/chats/"))) groupes.set(versionDe(c).cle.toLowerCase(), [...(groupes.get(versionDe(c).cle.toLowerCase()) ?? []), c]);
    await this.db.query("UPDATE documents SET remplace_par = NULL WHERE remplace_par IS NOT NULL");
    for (const memes of groupes.values()) {
      const dernier = [...memes].sort(plusRecent).at(-1);
      for (const c of memes) if (c !== dernier) await this.db.query("UPDATE documents SET remplace_par = $2 WHERE chemin = $1", [c, dernier]);
    }
  }

  private async ranger(s: Source) {
    let texte = "";
    let erreur: string | null = null;
    try {
      if (s.trop) throw new BrainError("Fichier de plus de 20 Mo.");
      texte = (await lireTexte(s.fichier)).replaceAll("\0", "").trim();
      const secret = s.chemin.startsWith("documents/") && findSecret(texte);
      if (secret) throw new BrainError(`Semble contenir un secret (${secret}). Retire-le du fichier.`);
      if (!texte) throw new BrainError("Fichier vide.");
      if (texte.length > MAX_TEXTE) {
        texte = texte.slice(0, MAX_TEXTE);
        erreur = "Texte très long : seul le début est lu.";
      }
    } catch (err) {
      texte = "";
      erreur = err instanceof BrainError ? err.message : "Fichier illisible.";
    }
    // L'historique du mode d'emploi répondrait à côté des questions.
    if (s.fichier === GUIDE) texte = texte.split("\n## Historique")[0];
    const d = decrire(s.chemin, texte);
    await this.db.tx(async (sql) => {
      await sql.query("DELETE FROM documents WHERE chemin = $1", [s.chemin]);
      await sql.query("INSERT INTO documents (chemin, signature, genre, titre, resume, contenu, erreur) VALUES ($1,$2,$3,$4,$5,$6,$7)", [s.chemin, s.signature, d.genre, d.titre, d.resume, texte, erreur]);
      for (const [i, p] of decouper(d.titre, texte).entries()) await sql.query("INSERT INTO passages (chemin, rang, titre, contenu) VALUES ($1,$2,$3,$4)", [s.chemin, i, p.titre, p.contenu]);
    });
  }

  /** Calcule le sens des passages nouveaux, quand le modèle local est là. Les chats, trop longs, se cherchent par mots. */
  async completer(): Promise<number> {
    let faits = 0;
    while (this.sens().ready()) {
      const lot = await this.db.query("SELECT chemin, rang, titre, contenu FROM passages WHERE vecteur IS NULL AND chemin NOT LIKE 'documents/chats/%' LIMIT 50");
      if (!lot.length) break;
      for (const p of lot) {
        const v = await this.sens().embed(`${p.titre} ${p.contenu}`, "passage");
        if (!v) return faits;
        // Le contenu est revérifié : le fichier a pu changer pendant le calcul.
        await this.db.query("UPDATE passages SET vecteur = $4 WHERE chemin = $1 AND rang = $2 AND contenu = $3", [p.chemin, p.rang, p.contenu, JSON.stringify(v)]);
        faits++;
      }
    }
    return faits;
  }

  /**
   * Les passages qui répondent à une question. Contrairement à la mémoire, rien n'est montré « au plus proche » :
   * il faut au moins la moitié des mots de la question, ou un sens très voisin.
   */
  async chercher(question: string, limite = 2, chats = false): Promise<Row[]> {
    const mots = question.replace(/(?<!\p{L})(comment|pourquoi|combien|quand|quels?|quelles?|où|quoi|est-ce|fait-on|faire|dois|peux|puis|faut|veux)(?!\p{L})/giu, " ").slice(0, 500);
    const v = await this.sens().embed(question.slice(0, 500), "query").catch(() => null);
    return this.db.query(
      `WITH q AS (SELECT tsvector_to_array(to_tsvector('french', $1)) AS mots),
       notes AS (
         SELECT p.chemin, p.rang, p.titre, p.contenu, d.titre AS document, cardinality(q.mots) AS total,
           (SELECT count(*)::int FROM unnest(q.mots) m WHERE m = ANY(tsvector_to_array(p.recherche))) AS communs,
           (SELECT count(*)::int FROM unnest(q.mots) m WHERE m = ANY(tsvector_to_array(to_tsvector('french', p.titre)))) AS au_titre,
           coalesce(p.vecteur <=> $2::vector, 1) AS distance
         FROM passages p JOIN documents d ON d.chemin = p.chemin AND d.remplace_par IS NULL AND (d.genre = 'chat') = $5, q
       )
       SELECT chemin, titre, contenu, document, total > 0 AND communs = total AS sur FROM notes
       WHERE (total > 0 AND communs * 2 >= total AND (communs > 1 OR total = 1)) OR distance < $3
       ORDER BY CASE WHEN total > 0 THEN (communs + 0.5 * au_titre) / total ELSE 0 END - 4 * least(distance, 0.25) DESC, chemin, rang LIMIT $4`,
      [mots, v && JSON.stringify(v), PROCHE, limite, chats],
    );
  }

  liste(): Promise<Row[]> {
    return this.db.query("SELECT chemin, genre, titre, resume, erreur, remplace_par FROM documents ORDER BY array_position(ARRAY['compétence','document','connaissance','chat'], genre), CASE WHEN genre = 'chat' THEN chemin END DESC, titre");
  }

  async lire(chemin: string): Promise<Row> {
    const [d] = await this.db.query("SELECT chemin, genre, titre, contenu, erreur FROM documents WHERE chemin = $1", [chemin]);
    if (!d) throw new BrainError("Document introuvable.", 404);
    return { ...d, etapes: etapes(d.contenu) };
  }

  /** Retrouve un document par son titre, même approximatif. Plusieurs possibles : on demande, on ne choisit pas. */
  async trouver(nom: string, genre?: string): Promise<Row | null> {
    const utiles = (s: string) => norm(s).split(" ").filter((m) => !/^(l|le|la|les|un|une|des|du|de|d|ma|mon|mes|sa|son|ses|s|a)$/.test(m));
    const cherche = utiles(nom);
    if (!cherche.length) return null;
    const docs = (await this.liste()).filter((d) => !d.remplace_par && (genre ? d.genre === genre : d.genre !== "chat"));
    const exact = docs.filter((d) => norm(d.titre) === norm(nom));
    const trouves = exact.length ? exact : docs.filter((d) => cherche.every((m) => utiles(d.titre).includes(m)));
    if (trouves.length > 1) throw new BrainError(`Plusieurs documents correspondent : ${trouves.map((d) => `« ${d.titre} »`).join(", ")}. Précise lequel.`, 409);
    return trouves.length ? this.lire(trouves[0].chemin) : null;
  }
}

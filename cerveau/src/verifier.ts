import { createHash } from "node:crypto";
import type { Brain } from "./brain.js";
import type { Db, Row } from "./db.js";
import { norm, projetCite } from "./projets.js";

/*
 * Vérification croisée, sans modèle de langage : on compare des phrases qui parlent de la même chose
 * et on signale celles dont les valeurs (dates, montants, versions…) ou le sens (« ne… pas ») diffèrent.
 * Elle montre un écart et ses sources ; elle ne sait pas laquelle dit vrai.
 */

export interface Source { nom: string; texte: string; le?: string; memoire?: string; projet?: string }
export interface Ecart { cle: string; genre: "contradiction" | "doublon" | "périmé" | "incohérence" | "document"; constat: string; sources: Source[] }
interface Phrase extends Source { origine: string; mots: Set<string>; valeurs: Map<string, Set<string>>; nie: boolean }

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const VIDES = new Set("le la les l un une des du de d et ou a au aux en dans sur pour par avec est sont sera seront etait c ce cet cette ces se s son sa ses mon ma mes ton ta tes il elle on nous vous ils elles qui que qu quoi dont y je tu j t m me te lui leur plus moins tres bien fait faire etre avoir ai as ont avait soit donc car mais si comme aussi".split(" "));
const NEGATIONS = /\b(ne|n|pas|jamais|aucun|aucune)\b/;
const deux = (n: string | number) => String(n).padStart(2, "0");

/** Sort les valeurs comparables d'une phrase, et rend la phrase sans elles. */
export function valeurs(texte: string): { valeurs: Map<string, Set<string>>; reste: string } {
  const trouvees = new Map<string, Set<string>>();
  let reste = texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const sortir = (genre: string, re: RegExp, lire: (m: string[]) => string) => {
    reste = reste.replace(re, (...m) => {
      trouvees.set(genre, (trouvees.get(genre) ?? new Set()).add(lire(m as string[])));
      return " ";
    });
  };
  // Sans année, on compare seulement jour et mois.
  sortir("date", /\b(\d{4})-(\d{2})-(\d{2})\b/g, ([, a, m, j]) => `${j}/${m}/${a}`);
  // Les mois en lettres d'abord : « 3/4 janvier » est un 4 janvier, pas un 3 avril.
  sortir("date", new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MOIS.join("|")})(?:\\s+(\\d{4}))?\\b`, "g"), ([, j, m, a]) => `${deux(j)}/${deux(MOIS.indexOf(m) + 1)}${a ? `/${a}` : ""}`);
  sortir("date", /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, ([, j, m, a]) => `${deux(j)}/${deux(m)}${a ? `/${a}` : ""}`);
  sortir("heure", /\b(\d{1,2})\s?(?:h|:)\s?(\d{2})?\b/g, ([, h, m]) => `${deux(h)}:${m ?? "00"}`);
  sortir("montant", /(\d[\d  .]*(?:,\d+)?)\s?(?:€|euros?\b|eur\b)/g, ([, n]) => String(Number(n.replace(/[  .]/g, "").replace(",", "."))));
  sortir("pourcentage", /(\d+(?:[.,]\d+)?)\s?%/g, ([, n]) => n.replace(",", "."));
  sortir("version", /\bv(?:ersion\s*)?(\d+(?:\.\d+)*)\b/g, ([, v]) => v);
  sortir("jour", /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b/g, ([, j]) => j);
  sortir("nombre", /\b\d+(?:[.,]\d+)?\b/g, ([n]) => n.replace(",", "."));
  return { valeurs: trouvees, reste };
}

// Début de mot : « réunion » et « réunions », « livrer » et « livraison » se rejoignent assez pour comparer.
const mots = (reste: string) => new Set(reste.replace(/[^\p{L}]+/gu, " ").trim().split(" ").filter((m) => m.length > 1 && !VIDES.has(m) && !/^(ne|pas|jamais|aucune?)$/.test(m)).map((m) => m.slice(0, 6)));

function phrases(origine: string, s: Source): Phrase[] {
  return s.texte
    .split(/\n+|(?<=[.!?;])\s+(?=\p{Lu})/u)
    .map((t) => t.replace(/^[\s>*•#|-]+|[\s|]+$/g, "").replaceAll("**", ""))
    .filter((t) => t.length > 8 && t.length < 600)
    .map((texte) => {
      const v = valeurs(texte);
      return { ...s, texte, origine, valeurs: v.valeurs, mots: mots(v.reste), nie: NEGATIONS.test(v.reste.replace(/['’]/g, " ")) };
    })
    .filter((p) => p.mots.size >= 2);
}

const memeDate = (a: string, b: string) => a === b || (a.slice(0, 5) === b.slice(0, 5) && (a.length === 5 || b.length === 5));

/** Compare deux phrases sur le même sujet. `null` : elles ne parlent pas de la même chose, ou rien ne les oppose. */
export function comparer(a: Phrase, b: Phrase): { accord: boolean; quoi: string } | null {
  // Deux projets ont chacun leur date de lancement : ce n'est pas un désaccord.
  if (a.projet && b.projet && a.projet !== b.projet) return null;
  const communs = [...a.mots].filter((m) => b.mots.has(m)).length;
  const proche = communs / (a.mots.size + b.mots.size - communs);
  if (communs < 2 || proche < 0.6) return null;
  for (const [genre, va] of a.valeurs) {
    const vb = b.valeurs.get(genre);
    if (vb && ![...va].some((x) => [...vb].some((y) => (genre === "date" ? memeDate(x, y) : x === y)))) return { accord: false, quoi: `${genre} : ${[...va].join(", ")} ou ${[...vb].join(", ")}` };
  }
  if (a.nie !== b.nie) return proche >= 0.75 ? { accord: false, quoi: "l'une affirme, l'autre nie" } : null;
  return { accord: true, quoi: [...a.valeurs.keys()].some((k) => b.valeurs.has(k)) ? "mêmes valeurs" : "même affirmation" };
}

const jourDe = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const cleDe = (genre: string, sources: Source[]) => createHash("sha256").update([genre, ...sources.map((s) => `${s.nom}\n${norm(s.texte)}`).sort()].join("\n\n")).digest("hex");

export class Verificateur {
  constructor(private readonly db: Db, private readonly brain: Brain) {}

  /** Souvenirs, documents de Ben, tâches et projets, découpés en phrases. Les chats, l'aide et les documents produits à partir de la mémoire n'y sont pas. */
  private async tout(): Promise<{ phrases: Phrase[]; souvenirs: Row[]; projets: Row[]; taches: Row[] }> {
    const [souvenirs, docs, taches, projets] = await Promise.all([
      this.db.query("SELECT m.id, m.type, m.titre, m.contenu, m.maj_le, p.nom AS projet FROM memoires m LEFT JOIN projets p ON p.id = m.projet_id WHERE m.statut = 'active' AND m.type NOT IN ('conversation','source') AND m.contenu NOT LIKE 'Historique : %' ORDER BY m.maj_le DESC LIMIT 5000"),
      this.db.query("SELECT chemin, titre, contenu FROM documents WHERE chemin LIKE 'documents/%' AND chemin NOT LIKE 'documents/chats/%' AND chemin NOT LIKE 'documents/crees/%' AND remplace_par IS NULL AND contenu <> ''"),
      this.brain.tasks(),
      this.brain.projects(),
    ]);
    return {
      souvenirs, projets, taches,
      phrases: [
        ...souvenirs.flatMap((m) => phrases(`m:${m.id}`, { nom: `Souvenir${m.projet ? ` (${m.projet})` : ""}`, texte: m.contenu, le: jourDe(m.maj_le), memoire: m.id, projet: m.projet })),
        ...docs.flatMap((d) => phrases(d.chemin, { nom: `Document « ${d.titre} »`, texte: d.contenu })),
        ...taches.flatMap((t) => phrases("taches", { nom: "Tâche", texte: `${t.titre}${t.echeance ? ` pour le ${jourDe(t.echeance).split("-").reverse().join("/")}` : ""}`, projet: t.projet })),
        ...projets.flatMap((p) => [p.but, p.prochain_pas].filter(Boolean).flatMap((texte) => phrases(`p:${p.id}`, { nom: `Projet ${p.nom}`, texte, projet: p.nom }))),
      ].slice(0, 20_000),
    };
  }

  /** Les paires de phrases d'origines différentes qui partagent assez de mots, sans comparer tout à tout. */
  private *paires(liste: Phrase[]): Generator<[Phrase, Phrase]> {
    const index = new Map<string, number[]>();
    for (const [i, p] of liste.entries()) {
      const communs = new Map<number, number>();
      for (const m of p.mots) {
        const deja = index.get(m);
        // Un mot présent partout ne distingue rien, et coûterait cher.
        if (!deja) index.set(m, [i]);
        else if (deja.length < 300) {
          for (const j of deja) communs.set(j, (communs.get(j) ?? 0) + 1);
          deja.push(i);
        }
      }
      for (const [j, n] of communs) if (n >= 2 && liste[j].origine !== p.origine) yield [liste[j], p];
    }
  }

  async ecarts(): Promise<Ecart[]> {
    const { phrases: liste, souvenirs, projets, taches } = await this.tout();
    const trouves: Omit<Ecart, "cle">[] = [];
    const source = ({ nom, texte, le, memoire }: Source): Source => ({ nom, texte, ...(le && { le }), ...(memoire && { memoire }) });
    for (const [a, b] of this.paires(liste)) {
      const c = comparer(a, b);
      if (c && !c.accord) trouves.push({ genre: "contradiction", constat: `Deux sources ne disent pas la même chose (${c.quoi})`, sources: [source(a), source(b)] });
      else if (c?.accord && a.memoire && b.memoire && norm(a.texte) === norm(b.texte)) trouves.push({ genre: "doublon", constat: "La même phrase est dans deux souvenirs", sources: [source(a), source(b)] });
    }
    // Doublons de sens, quand le modèle de recherche est là.
    for (const d of await this.db.query(
      `SELECT a.id AS ia, a.contenu AS ca, a.maj_le AS la, b.id AS ib, b.contenu AS cb, b.maj_le AS lb FROM memoires a
       JOIN LATERAL (SELECT id, contenu, maj_le, vecteur FROM memoires x WHERE x.statut = 'active' AND x.type NOT IN ('conversation','source') AND x.id > a.id AND x.projet_id IS NOT DISTINCT FROM a.projet_id AND x.vecteur <=> a.vecteur < 0.045 LIMIT 3) b ON true
       WHERE a.statut = 'active' AND a.type NOT IN ('conversation','source') AND a.vecteur IS NOT NULL LIMIT 50`,
    )) {
      const sources = [{ nom: "Souvenir", texte: d.ca, le: jourDe(d.la), memoire: d.ia }, { nom: "Souvenir", texte: d.cb, le: jourDe(d.lb), memoire: d.ib }];
      if (!trouves.some((e) => sources.every((s) => e.sources.some((x) => x.memoire === s.memoire)))) trouves.push({ genre: "doublon", constat: "Deux souvenirs disent presque la même chose", sources });
    }
    const aujourdhui = this.brain.today();
    for (const m of souvenirs) {
      // Une date passée ne gêne que si le texte parle au futur.
      if (!/\b(prevue?s?|echeance|avant le|d ici|rendez vous|depart|livraison|expire|jusqu au|a venir|prochaine?)\b/.test(norm(m.contenu))) continue;
      const dates = [...(valeurs(m.contenu).valeurs.get("date") ?? [])].filter((d) => d.length === 10).map((d) => d.split("/").reverse().join("-"));
      if (dates.length && dates.every((d) => d < aujourdhui)) trouves.push({ genre: "périmé", constat: "La date annoncée est passée : toujours vrai ?", sources: [{ nom: `Souvenir${m.projet ? ` (${m.projet})` : ""}`, texte: m.contenu, le: jourDe(m.maj_le), memoire: m.id }] });
    }
    const [finies, depots, illisibles] = await Promise.all([
      this.db.query("SELECT titre, projet_id FROM taches WHERE statut = 'terminée'"),
      this.db.query("SELECT projet_id, nom, etat FROM depots WHERE etat IS NOT NULL"),
      this.db.query("SELECT titre, chemin, erreur FROM documents WHERE erreur IS NOT NULL"),
    ]);
    for (const p of projets) {
      const siennes = taches.filter((t) => t.projet === p.nom);
      if (p.statut === "terminé" && siennes.length) trouves.push({ genre: "incohérence", constat: `${p.nom} est « terminé », mais il reste des tâches ouvertes`, sources: siennes.slice(0, 5).map((t) => ({ nom: "Tâche", texte: t.titre })) });
      const fini = p.prochain_pas && finies.find((t) => t.projet_id === p.id && norm(t.titre) === norm(p.prochain_pas));
      if (fini) trouves.push({ genre: "incohérence", constat: `Le prochain pas de ${p.nom} est déjà fait`, sources: [{ nom: `Projet ${p.nom}`, texte: p.prochain_pas }, { nom: "Tâche terminée", texte: fini.titre }] });
      const siens = depots.filter((d) => d.projet_id === p.id);
      // Avec plusieurs dépôts, « PR n° 12 » serait ambigu.
      if (siens.length === 1)
        for (const texte of [p.prochain_pas, ...siennes.map((t) => t.titre)].filter(Boolean)) {
          const n = String(texte).match(/\bPR\s*(?:n°\s*|#)?(\d+)/i)?.[1];
          const pr = n && siens[0].etat.fusionnees.find((x: Row) => String(x.numero) === n);
          if (pr) trouves.push({ genre: "incohérence", constat: `La PR n° ${n} est déjà fusionnée`, sources: [{ nom: `Projet ${p.nom}`, texte }, { nom: `GitHub (${siens[0].nom})`, texte: pr.titre, le: jourDe(pr.le) }] });
        }
    }
    for (const d of illisibles) trouves.push({ genre: "document", constat: d.erreur, sources: [{ nom: "Document", texte: d.chemin }] });

    const ignores = new Set((await this.db.query("SELECT cle FROM ecarts_ignores")).map((x) => x.cle));
    const uniques = new Map(trouves.map((e) => ({ ...e, cle: cleDe(e.genre, e.sources) })).map((e) => [e.cle, e]));
    const ordre = ["contradiction", "incohérence", "périmé", "doublon", "document"];
    return [...uniques.values()].filter((e) => !ignores.has(e.cle)).sort((a, b) => ordre.indexOf(a.genre) - ordre.indexOf(b.genre)).slice(0, 100);
  }

  async ignorer(cle: string) {
    await this.db.query("INSERT INTO ecarts_ignores (cle) VALUES ($1) ON CONFLICT DO NOTHING", [cle]);
    return { cle };
  }

  /** « Vérifie que le lancement est le 12 mars » : ce que chaque source en dit. */
  async verifier(affirmation: string): Promise<{ pour: Source[]; contre: (Source & { quoi: string })[] }> {
    const { phrases: liste } = await this.tout();
    const pour: Source[] = [];
    const contre: (Source & { quoi: string })[] = [];
    for (const a of phrases("question", { nom: "", texte: affirmation }))
      for (const p of liste) {
        const c = comparer(a, p);
        const s = { nom: p.nom, texte: p.texte, ...(p.le && { le: p.le }) };
        if (c?.accord) pour.push(s);
        else if (c) contre.push({ ...s, quoi: c.quoi });
      }
    return { pour: pour.slice(0, 5), contre: contre.slice(0, 5) };
  }

  /** Souvenirs sans projet qui n'en nomment qu'un. */
  async aRanger(): Promise<{ memoire: string; texte: string; projet: string }[]> {
    const projets = await this.brain.projects();
    const libres = await this.db.query("SELECT id, contenu FROM memoires WHERE statut = 'active' AND projet_id IS NULL ORDER BY maj_le DESC LIMIT 500");
    return libres.flatMap((m) => {
      const cites = projets.filter((p) => projetCite(m.contenu, [p]));
      return cites.length === 1 ? [{ memoire: m.id, texte: m.contenu, projet: cites[0].nom }] : [];
    }).slice(0, 30);
  }
}

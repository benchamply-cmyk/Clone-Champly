import type { Client } from "./auth.js";
import { BrainError, STATUTS_PROJET, type Brain, type NewMemory, type TaskInput } from "./brain.js";
import type { Row } from "./db.js";
import { ordreTache } from "./ordres.js";
import { schemas } from "./schemas.js";
import { findSecret } from "./secrets.js";

/** Sans accents ni majuscules, pour comparer des noms écrits à la main. */
export const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const jour = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const fr = (d: unknown) => jour(d).split("-").reverse().join("/");

/** Le projet cité dans une phrase ; le nom le plus long gagne (« Flemme Manager » avant « Flemme »). */
export function projetCite<P extends { nom?: string }>(texte: string, projets: P[]): P | undefined {
  const phrase = ` ${norm(texte)} `;
  return [...projets].sort((a, b) => b.nom!.length - a.nom!.length).find((p) => norm(p.nom!) && phrase.includes(` ${norm(p.nom!)} `));
}

/** « … #Flemme » en fin de phrase range dans un projet existant. Sinon (« ticket #12 »), le texte reste intact. */
export function etiquette(texte: string, projets: Row[]): { texte: string; projet?: string } {
  const m = texte.match(/^([\s\S]*\S)\s+#([^#\n]+?)[.\s]*$/);
  const p = m && projets.find((x) => norm(x.nom) === norm(m[2]));
  return m && p ? { texte: m[1], projet: p.nom } : { texte };
}

export function ligneProjet(p: Row): string {
  return [`• ${p.nom} (${p.statut})`, p.prochain_pas && ` → ${p.prochain_pas}`, p.alertes.length && `\n   ⚠ ${p.alertes.join(", ")}`].filter(Boolean).join("");
}

const puces = (titre: string, lignes: string[]) => (lignes.length ? [`${titre} :`, ...lignes.map((l) => `- ${l}`), ""] : []);
const tacheEnClair = (t: Row) => [t.titre, t.echeance && `pour le ${fr(t.echeance)}`, t.en_retard && "en retard", t.reports > 0 && `reportée ${t.reports} fois`].filter(Boolean).join(", ");

/** L'avancée du code d'un dépôt, en quelques lignes. */
export function code(d: Row): string[] {
  if (!d.etat) return [];
  const { pr, fusionnees, commits, issues } = d.etat;
  return [
    ...pr.slice(0, 5).map((p: Row) => `PR n° ${p.numero} ouverte le ${fr(p.le)}${p.brouillon ? " (brouillon)" : ""} : ${p.titre}`),
    ...fusionnees.slice(0, 3).map((p: Row) => `PR n° ${p.numero} fusionnée le ${fr(p.le)} : ${p.titre}`),
    ...commits.slice(0, 3).map((c: Row) => `Commit du ${fr(c.le)} : ${c.titre}`),
    ...(issues ? [`${issues} ticket(s) ouvert(s)`] : []),
  ];
}

/** L'état d'un projet, tel qu'on le lirait à voix haute. */
export function point(p: Row): string {
  return [
    `${p.nom} : ${p.statut}, ${p.jours_sans_activite ? `dernière activité il y a ${p.jours_sans_activite} jour(s)` : "actif aujourd'hui"}.`,
    ...(p.but ? [`But : ${p.but}`] : []),
    `Prochain pas : ${p.prochain_pas || "à définir"}`,
    ...(p.alertes.length ? [`⚠ ${p.alertes.join(", ")}`] : []),
    "",
    ...puces("Tâches ouvertes", p.taches.slice(0, 10).map(tacheEnClair)),
    ...puces("Dernières décisions", p.decisions.slice(0, 5).map((m: Row) => `${m.contenu.slice(0, 300)} (${fr(m.maj_le)})`)),
    ...p.depots.flatMap((d: Row) => puces(`Code (${d.nom})`, code(d))),
    ...puces("Terminé récemment", p.terminees.map((t: Row) => t.titre)),
  ].join("\n").trim();
}

/** À coller au début d'un chat Claude : l'état du projet, et le format du bilan à rapporter ensuite. */
export function fiche(p: Row, aujourdhui: string): string {
  return [
    `# Projet ${p.nom} — état au ${fr(aujourdhui)}`,
    "",
    point(p),
    "",
    ...puces("À savoir", p.notes.map((m: Row) => m.contenu.slice(0, 500))),
    "# Bilan",
    "",
    "Quand j'écrirai « bilan », réponds uniquement avec le bloc ci-dessous. Une information par ligne, compréhensible hors de ce chat, avec des dates complètes. Répète une ligne autant de fois que nécessaire et supprime celles qui ne servent pas. N'invente rien, et n'y mets ni mot de passe ni clé.",
    "",
    `Projet : ${p.nom}`,
    `Statut : ${STATUTS_PROJET.join(" / ")}`,
    "Prochain pas : la toute prochaine action",
    "Décision : ce qui a été décidé, et pourquoi",
    "Tâche : ce qui reste à faire pour le JJ/MM/AAAA",
    "Terminé : titre exact d'une tâche ouverte ci-dessus",
    "Note : ce qu'il faut savoir pour la suite",
  ].join("\n");
}

export interface Bilan {
  projet: string;
  statut?: (typeof STATUTS_PROJET)[number];
  but?: string;
  prochain_pas?: string;
  souvenirs: NewMemory[];
  taches: TaskInput[];
  terminees: string[];
  ignorees: string[];
}

const LIGNE = /^[\s>•*–-]*(projet|statut|but|prochain pas|décision|préférence|procédure|fait|note|tâche|terminée?)\s*:\s*(.*)$/i;

/** Lit un bilan rapporté d'un chat. Tout ce qui n'est pas compris est rendu, jamais jeté en silence. */
export function lireBilan(texte: string, aujourdhui: string, projet?: string): Bilan {
  const b: Bilan = { projet: projet ?? "", souvenirs: [], taches: [], terminees: [], ignorees: [] };
  for (const brute of texte.normalize("NFC").replaceAll("**", "").split("\n")) {
    const ligne = brute.trim();
    if (!ligne || /^(```.*|#+\s*bilan|bilan\s*:?)$/i.test(ligne)) continue;
    const m = ligne.match(LIGNE);
    const valeur = m?.[2].trim() ?? "";
    if (m && (!valeur || /^(aucune?|néant|rien|[-–—…]+)\.?$/i.test(valeur))) continue;
    const cle = m?.[1].toLowerCase();
    if (cle === "projet") b.projet = valeur;
    else if (cle === "statut") {
      const statut = STATUTS_PROJET.find((s) => norm(s) === norm(valeur));
      statut ? (b.statut = statut) : b.ignorees.push(ligne);
    } else if (cle === "but") b.but = valeur;
    else if (cle === "prochain pas") b.prochain_pas = valeur;
    else if (cle === "tâche") b.taches.push(ordreTache(`Tâche : ${valeur}`, aujourdhui)!);
    else if (cle?.startsWith("terminé")) b.terminees.push(valeur);
    else if (cle) b.souvenirs.push({ type: cle as NewMemory["type"], contenu: valeur });
    else b.ignorees.push(ligne);
  }
  if (!b.projet) throw new BrainError("Il manque la ligne « Projet : … ».");
  // Mêmes limites que partout ailleurs, vérifiées avant d'écrire quoi que ce soit.
  schemas.projet.parse({ nom: b.projet, but: b.but, prochain_pas: b.prochain_pas });
  b.taches.forEach((t) => schemas.tache.parse(t));
  b.souvenirs.forEach((m) => schemas.memoire.parse(m));
  return b;
}

/** Montre ce qu'un bilan changerait ou, si `appliquer`, l'enregistre. Relançable : rien n'est créé en double. */
export async function traiterBilan(brain: Brain, texte: string, client: Client, opts: { projet?: string; appliquer?: boolean; aujourdhui: string }) {
  const secret = findSecret(texte);
  if (secret) throw new BrainError(`Refusé : le bilan semble contenir un secret (${secret}). Retire-le, puis recommence.`, 422);
  const b = lireBilan(texte, opts.aujourdhui, opts.projet);
  const connu = (await brain.projects()).find((p) => p.nom.toLowerCase() === b.projet.toLowerCase());
  const nom: string = connu?.nom ?? b.projet;
  const ouvertes = connu ? await brain.tasks(nom) : [];
  const trouver = (titre: string) => ouvertes.find((t) => norm(t.titre) === norm(titre));
  const nouvelles = b.taches.filter((t, i) => !trouver(t.titre) && b.taches.findIndex((x) => norm(x.titre) === norm(t.titre)) === i);
  const finies = [...new Map(b.terminees.map(trouver).filter((t) => t !== undefined).map((t) => [t.id, t])).values()];
  const ignorees = [...b.ignorees, ...b.terminees.filter((t) => !trouver(t)).map((t) => `Terminé : ${t} (aucune tâche ouverte à ce nom)`)];
  const changements = [
    !connu && `Nouveau projet : ${nom}`,
    b.statut && b.statut !== connu?.statut && `Statut : ${b.statut}`,
    b.but && b.but !== connu?.but && `But : ${b.but}`,
    b.prochain_pas && b.prochain_pas !== connu?.prochain_pas && `Prochain pas : ${b.prochain_pas}`,
    ...b.souvenirs.map((m) => `${m.type![0].toUpperCase()}${m.type!.slice(1)} : ${m.contenu}`),
    ...nouvelles.map((t) => `Tâche : ${t.titre}${t.echeance ? ` (${fr(t.echeance)})` : ""}`),
    ...finies.map((t) => `Terminée : ${t.titre}`),
  ].filter((x): x is string => Boolean(x));
  if (opts.appliquer) {
    await brain.saveProject({ nom, statut: b.statut, but: b.but, prochain_pas: b.prochain_pas });
    for (const m of b.souvenirs) await brain.remember({ ...m, projet: nom, tags: ["bilan"] }, client.nom);
    for (const t of nouvelles) await brain.addTask({ ...t, projet: nom }, client.nom);
    for (const t of finies) await brain.updateTask(t.id, { statut: "terminée" });
  }
  return { projet: nom, changements, ignorees, applique: Boolean(opts.appliquer) };
}

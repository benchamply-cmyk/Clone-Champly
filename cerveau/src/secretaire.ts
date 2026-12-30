import { basename } from "node:path";
import type { Agenda } from "./agenda.js";
import type { Moyens } from "./agent.js";
import { BrainError, type Brain } from "./brain.js";
import { analyser } from "./chats.js";
import { classer } from "./competences.js";
import { corrigerFichier, corrigerTexte } from "./corriger.js";
import type { Row } from "./db.js";
import { cellule, ecrireDocument, frDate, tableau, type Document } from "./fichiers.js";
import { norm, projetCite } from "./projets.js";
import type { Referentiel } from "./referentiel.js";
import { valeurs } from "./verifier.js";

/*
 * Le travail de secrétaire, sans modèle de langage : lire les chats, écrire des documents, corriger, contrôler, planifier.
 * Il assemble ce que la mémoire contient et applique des règles ; il ne rédige pas et n'invente rien.
 */

const TYPES = ["plan d'action", "planning", "audit", "fiche projet", "compte rendu", "document"] as const;
export type TypeDocument = (typeof TYPES)[number];
export type OrdreSecretaire =
  | { quoi: "taches"; sujet?: string }
  | { quoi: "agenda"; quand: "jour" | "demain" | "semaine" }
  | { quoi: "calendriers" | "sansAgenda" }
  | { quoi: "suivre"; numeros: number[] }
  | { quoi: "preparer"; sujet?: string }
  | { quoi: "chats" }
  | { quoi: "lire" | "ajouter"; chat: string }
  | { quoi: "chercher"; texte: string }
  | { quoi: "planning"; max: number; appliquer: boolean }
  | { quoi: "audit"; sujet?: string }
  | { quoi: "creer"; type: TypeDocument; sujet?: string }
  | { quoi: "corriger"; document: string; remplacer?: { quoi: string; par: string } };
export const ecritDans = (o: OrdreSecretaire) => ["ajouter", "creer", "corriger", "suivre", "sansAgenda"].includes(o.quoi) || (o.quoi === "planning" && o.appliquer);

const sansGuillemets = (s: string) => s.replace(/^[\s«"“]+|[\s»"”.?!]+$/g, "");
const PAR_JOUR = 3;
/** Une tâche tient en une phrase : la première, si le texte est long. */
const enTitre = (s: string) => (s.length > 100 ? s.split(/(?<=[.?!])\s/)[0].slice(0, 160) : s);

/** Les phrases du secrétaire. Le « #Projet » final est déjà retiré en amont. */
export function ordreSecretaire(texte: string): OrdreSecretaire | null {
  const t = texte.trim().replace(/’/g, "'");
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(?:liste(?:r|-moi)?\s+|montre(?:-moi)?\s+)?(?:toutes\s+)?(?:mes|les)\s+t[âa]ches(?:\s+(?:de|du|pour|sur)\s+(.+?))?[\s.?!]*$/i))) return { quoi: "taches", ...(m[1] && { sujet: sansGuillemets(m[1]) }) };
  if (/^(?:liste(?:r|-moi)?\s+|montre(?:-moi)?\s+)?(?:mes|les)\s+calendriers[\s.?!]*$/i.test(t)) return { quoi: "calendriers" };
  if ((m = t.match(/^suis\s+(?:les?\s+)?calendriers?\s+(\d{1,3}(?:\s*(?:,|et|\s)\s*\d{1,3})*)[\s.]*$/i))) return { quoi: "suivre", numeros: m[1].match(/\d+/g)!.map(Number) };
  if (/^(?:ne\s+suis\s+plus|oublie)\s+(?:mon\s+agenda|mes\s+calendriers)[\s.]*$/i.test(t)) return { quoi: "sansAgenda" };
  if ((m = t.match(/^(?:montre(?:-moi)?\s+)?(?:(?:mon|l')\s*agenda|mes\s+(?:rendez-vous|rdv|réunions))(?:\s+(?:de\s+|d'|du\s+|pour\s+)?(aujourd'hui|jour|demain|la\s+semaine|cette\s+semaine))?[\s.?!]*$/i))) return { quoi: "agenda", quand: /jour/i.test(m[1] ?? "") ? "jour" : /demain/i.test(m[1] ?? "") ? "demain" : "semaine" };
  if ((m = t.match(/^prépare(?:-moi)?\s+(?:mon\s+|le\s+)?(?:prochain\s+)?(?:rendez-vous|rdv)(?:\s+(?:avec\s+|sur\s+|:\s*)?(\S[\s\S]*?))?[\s.?!]*$/i))) return { quoi: "preparer", ...(m[1] && { sujet: sansGuillemets(m[1]) }) };
  if (/^(?:liste(?:r|-moi)?\s+|montre(?:-moi)?\s+)?(?:mes|les)\s+(?:chats|conversations)[\s.?!]*$/i.test(t)) return { quoi: "chats" };
  if ((m = t.match(/^cherche\s+dans\s+(?:mes|les)\s+(?:chats|conversations)\s*:?\s+(\S[\s\S]*)$/i))) return { quoi: "chercher", texte: sansGuillemets(m[1]) };
  if ((m = t.match(/^(?:lis|résume|ouvre)(?:-moi)?\s+(?:le\s+|mon\s+)?((?:dernier\s+)?(?:chat|conversation))(?:\s*:?\s+(\S[\s\S]*))?$/i)) && (m[2] || /dernier/i.test(m[1]))) return { quoi: "lire", chat: m[2] ? sansGuillemets(m[2]) : "1" };
  if ((m = t.match(/^ajoute\s+les\s+t[âa]ches\s+du\s+((?:dernier\s+)?chat)(?:\s*:?\s+(\S[\s\S]*))?$/i)) && (m[2] || /dernier/i.test(m[1]))) return { quoi: "ajouter", chat: m[2] ? sansGuillemets(m[2]) : "1" };
  if ((m = t.match(/^(applique\s+|fais(?:-moi)?\s+|propose(?:-moi)?\s+)?(?:le\s+|mon\s+|un\s+)?planning(?:\s+de\s+(?:la|ma)\s+semaine)?(?:\s+(?:avec|à)\s+(\d{1,2})\s+t[âa]ches?\s+par\s+jour)?[\s.?!]*$/i)))
    return { quoi: "planning", max: Math.min(12, Math.max(1, Number(m[2] ?? PAR_JOUR))), appliquer: /^applique/i.test(m[1] ?? "") };
  if ((m = t.match(/^(?:fais(?:-moi)?\s+)?(?:l'|un\s+|mon\s+)?audit(?:e|er)?(?:\s+(?:(?:de\s+la|de\s+l'|de|du|des|pour|sur|d')\s*)?(\S[\s\S]*?))?[\s.?!]*$/i))) {
    const sujet = m[1] && sansGuillemets(m[1]);
    return { quoi: "audit", ...(sujet && !/^(complet|général|global|tout)$/i.test(sujet) && { sujet }) };
  }
  if ((m = t.match(/^(?:crée|créer|cree|rédige|écris|prépare|fais)(?:-moi)?\s+(?:un|une|le|la|mon)\s+(plan d'actions?|planning|audit|fiche(?:\s+projet)?|compte[- ]rendu|document)(?:\s*:\s*|\s+|$)([\s\S]*)$/i))) {
    const type = TYPES.find((x) => norm(x).startsWith(norm(m![1]).replace(/actions$/, "action")))!;
    const sujet = sansGuillemets(m[2].replace(/^(?:du\s+chat|sur\s+la|sur\s+le|sur\s+les|de\s+la|pour\s+le\s+projet|du\s+projet|du|de|des|pour|sur)\s*:?\s+/i, ""));
    return { quoi: "creer", type, ...(sujet && { sujet }) };
  }
  if ((m = t.match(/^corrige(?:r)?\s+(?:le\s+(?:document|fichier)\s+)?(\S[\s\S]*?)(?:\s*:\s*remplace(?:r)?\s+[«"“]\s*([^»"”]+?)\s*[»"”]\s+par\s+[«"“]\s*([^»"”]*?)\s*[»"”])?[\s.]*$/i))) return { quoi: "corriger", document: sansGuillemets(m[1]), ...(m[2] && { remplacer: { quoi: m[2], par: m[3] } }) };
  return null;
}

const jourDe = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const court = (d: unknown) => frDate(jourDe(d)).slice(0, 5);
const plus = (jour: string, n: number) => new Date(Date.parse(jour) + n * 86_400_000).toISOString().slice(0, 10);
const nomTache = (t: Row) => `${t.titre}${t.projet ? ` (${t.projet})` : ""}`;
const liste = (titre: string, lignes: string[], max = 20) => (lignes.length ? [`${titre} :`, ...lignes.slice(0, max).map((l) => `• ${l}`), ...(lignes.length > max ? [`… et ${lignes.length - max} de plus`] : []), ""] : []);
const NOMS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const nomJour = (j: string) => `${NOMS[new Date(`${j}T00:00:00Z`).getUTCDay()]} ${court(j)}`;

/** Toutes les tâches ouvertes, par échéance. */
export function listerTaches(taches: Row[], jour: string, projet?: string): string {
  if (!taches.length) return `Aucune tâche ouverte${projet ? ` pour ${projet}` : ""}.`;
  const dans = (t: Row, de: string, a: string) => t.echeance && jourDe(t.echeance) >= de && jourDe(t.echeance) <= a;
  const nom = (t: Row) => `${projet ? t.titre : nomTache(t)}${t.priorite === "haute" ? ", priorité haute" : ""}`;
  const datee = (t: Row) => `${court(t.echeance)} : ${nom(t)}`;
  return [
    `${taches.length === 100 ? "Les 100 premières tâches ouvertes" : `${taches.length} tâche(s) ouverte(s)`}${projet ? ` pour ${projet}` : ""}`,
    "",
    ...liste("En retard", taches.filter((t) => t.en_retard).map(datee), 40),
    ...liste("Aujourd'hui", taches.filter((t) => dans(t, jour, jour)).map(nom), 40),
    ...liste("Les 7 prochains jours", taches.filter((t) => dans(t, plus(jour, 1), plus(jour, 7))).map(datee), 40),
    ...liste("Plus tard", taches.filter((t) => dans(t, plus(jour, 8), "9999-12-31")).map(datee), 40),
    ...liste("Sans date, donc jamais rappelées", taches.filter((t) => !t.echeance).map(nom), 40),
  ].join("\n").trim();
}

export interface Planning { jours: { jour: string; taches: { tache: Row; place: boolean }[] }[]; reste: Row[]; pause: number }

/** Deux heures de rendez-vous prennent la place d'une tâche. Garde les dates à venir, et répartit le retard et les tâches sans date sur les jours ouvrés, les plus urgentes d'abord. */
export function planifier(taches: Row[], projets: Row[], jour: string, max = PAR_JOUR, prises: (jour: string) => number = () => 0): Planning {
  const enPause = new Set(projets.filter((p) => ["en pause", "terminé"].includes(p.statut)).map((p) => p.nom));
  const actives = taches.filter((t) => !enPause.has(t.projet));
  const jours = new Map<string, { tache: Row; place: boolean }[]>();
  for (let n = 0; n < 14; n++) if (![0, 6].includes(new Date(Date.parse(plus(jour, n))).getUTCDay())) jours.set(plus(jour, n), []);
  const datee = (t: Row) => t.echeance && !t.en_retard;
  for (const t of actives.filter(datee)) {
    const j = jourDe(t.echeance);
    // Un samedi déjà choisi par Ben reste un samedi.
    if (j <= plus(jour, 13)) jours.set(j, [...(jours.get(j) ?? []), { tache: t, place: false }]);
  }
  const reste: Row[] = [];
  const ouvres = [...jours.keys()].filter((j) => ![0, 6].includes(new Date(j).getUTCDay())).sort();
  for (const { tache } of classer(actives.filter((t) => !datee(t)), projets, jour)) {
    const libre = ouvres.find((j) => jours.get(j)!.length < Math.max(0, max - Math.floor(prises(j) / 2)));
    if (libre) jours.get(libre)!.push({ tache, place: true });
    else reste.push(tache);
  }
  return { jours: [...jours].sort(([a], [b]) => a.localeCompare(b)).map(([j, t]) => ({ jour: j, taches: t })).filter((x) => x.taches.length), reste, pause: taches.length - actives.length };
}

/** Un point relevé par l'audit : ce qui ne va pas, et quoi faire. */
export interface Constat { gravite: "À traiter d'abord" | "À compléter" | "À ranger"; constat: string; agir: string }
const NIVEAUX = ["À traiter d'abord", "À compléter", "À ranger"] as const;

/** Contrôle un document : nom, version, montants, dates, trous, forme. */
export function controler(d: { chemin: string; titre: string; contenu: string; erreur?: string | null }, jour: string): Constat[] {
  const c: Constat[] = [];
  const ici = `« ${d.titre} »`;
  if (d.erreur) c.push({ gravite: "À traiter d'abord", constat: `${ici} : ${d.erreur}`, agir: "Corrige ou remplace le fichier" });
  if (!d.contenu) return c;
  const lignes = d.contenu.split("## Historique")[0].split("\n");
  const montants = lignes.filter((l) => /\d\s?(?:€|EUR\b|euros?\b)/i.test(l) && !/\b(HT|TTC)\b/.test(l)).length;
  if (montants && /(?<!\p{L})(devis|facture|prix|tarif|budget|co[ûu]t|montant|total)/iu.test(d.contenu)) c.push({ gravite: "À compléter", constat: `${ici} : ${montants} ligne(s) avec un montant sans HT ni TTC`, agir: "Précise HT ou TTC" });
  const trous = lignes.filter((l) => /(?<!\p{L})(à compléter|à définir|à préciser|TODO|TBD|XXX+)(?!\p{L})|lorem ipsum/iu.test(l)).length;
  if (trous) c.push({ gravite: "À compléter", constat: `${ici} : ${trous} passage(s) à compléter`, agir: "Remplis-les ou retire-les" });
  const passees = lignes.filter((l) => {
    if (!/(?<!\p{L})(prévue?s?|échéance|avant le|d'ici|livraison|à venir|prochaine?|valable jusqu|expire)/iu.test(l)) return false;
    const dates = [...(valeurs(l).valeurs.get("date") ?? [])].filter((x) => x.length === 10).map((x) => x.split("/").reverse().join("-"));
    return dates.length > 0 && dates.every((x) => x < jour);
  }).length;
  if (passees) c.push({ gravite: "À compléter", constat: `${ici} : ${passees} date(s) annoncée(s) déjà passée(s)`, agir: "Mets à jour ou confirme" });
  if (/\.(md|txt)$/i.test(d.chemin) && !d.chemin.startsWith("documents/crees/")) {
    const { changements } = corrigerTexte(d.contenu);
    if (changements.length) c.push({ gravite: "À ranger", constat: `${ici} : forme à corriger (${changements.slice(0, 3).join(", ")}${changements.length > 3 ? "…" : ""})`, agir: `Écris « Corrige ${d.titre} »` });
  }
  return c;
}
const bienNomme = (chemin: string) => /^[^—]+ — .+ — v\d+\.\d+ — (INT|EXT)\b/.test(basename(chemin));

const estATraiter = (chemin: string) => chemin.startsWith("documents/") && !chemin.startsWith("documents/chats/");
/** Trois lettres du nom du projet : « Flemme » donne FLE. Ben renomme s'il a son propre code. */
const codeDe = (projet?: string) => (projet ? norm(projet).replace(/ /g, "").slice(0, 3).toUpperCase() : "") || "BEN";

export type Reponse = { ecrits: string[]; texte: string };

export class Secretaire {
  constructor(private readonly brain: Brain, private readonly moyens: Moyens) {}

  private get ref(): Referentiel {
    if (!this.moyens.ref) throw new BrainError("Les documents ne sont pas disponibles sur cette installation.", 503);
    return this.moyens.ref;
  }

  async executer(o: OrdreSecretaire, projets: Row[], etiquete: string | undefined, client: string): Promise<Reponse> {
    const sujet = "sujet" in o ? o.sujet : undefined;
    const projet = projets.find((p) => p.nom === etiquete) ?? (sujet ? projets.find((p) => norm(p.nom) === norm(sujet.replace(/^projet\s+/i, ""))) : undefined);
    const dire = (texte: string): Reponse => ({ ecrits: [], texte });
    switch (o.quoi) {
      case "taches":
        if (sujet && !projet) throw new BrainError(`Je ne connais pas de projet « ${sujet} ».`, 404);
        return dire(listerTaches(await this.brain.tasks(projet?.nom), this.brain.today(), projet?.nom));
      case "calendriers": return dire(await this.calendriers());
      case "suivre": {
        const suivis = await this.agenda.choisir(o.numeros);
        return { ecrits: [`Calendriers suivis : ${suivis.map((c) => c.nom).join(", ")}`], texte: await this.monAgenda("semaine") };
      }
      case "sansAgenda":
        await this.agenda.oublier();
        return { ecrits: ["Agenda oublié : plus aucun calendrier suivi"], texte: "Pour retirer aussi l'autorisation : Réglages Système > Confidentialité et sécurité > Calendriers." };
      case "agenda": return dire(await this.monAgenda(o.quand));
      case "preparer": return dire(await this.preparer(sujet));
      case "chats": return dire(await this.chats());
      case "lire": return dire(await this.lire(o.chat));
      case "chercher": return dire(await this.chercher(o.texte));
      case "ajouter": return this.ajouter(o.chat, etiquete, client);
      case "planning": return o.appliquer ? this.appliquer(projets, o.max) : dire(await this.planning(projets, o.max));
      case "audit": return dire(this.enTexte(await this.auditer(projets, projet, projet ? undefined : sujet)));
      case "corriger": return this.corriger(o.document, o.remplacer);
      case "creer": return this.creer(o.type, projets, projet, sujet);
    }
  }

  // ——— Chats ———

  private async tousLesChats(): Promise<Row[]> {
    return (await this.ref.liste()).filter((d) => d.genre === "chat" && !d.erreur?.startsWith("Fichier")).sort((a, b) => b.chemin.localeCompare(a.chemin));
  }
  private async chats(): Promise<string> {
    const tous = await this.tousLesChats();
    if (!tous.length) return "Je n'ai encore aucun chat en entier. Relance l'import de ton export Claude, ou garde un chat avec l'extension Chrome : le mode d'emploi l'explique dans la partie 3.";
    return [...liste(`${tous.length} chat(s), le plus récent d'abord`, tous.slice(0, 30).map((d, i) => `${i + 1}. ${d.titre}${this.dateDe(d) ? ` (${frDate(this.dateDe(d))})` : ""}`), 30), ...(tous.length > 30 ? [`Les ${tous.length - 30} plus anciens se retrouvent avec « Cherche dans mes chats : … ».`] : []), "Pour en lire un : « Lis le chat 1 », ou « Lis le chat » suivi de son titre."].join("\n");
  }
  private dateDe = (d: Row) => basename(d.chemin).match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";

  /** Par numéro dans la liste, ou par titre. Deux chats du même titre : le plus récent. */
  private async trouverChat(nom: string): Promise<Row> {
    const tous = await this.tousLesChats();
    const numero = /^(?:n°\s*)?(\d{1,4})$/.exec(nom)?.[1];
    if (numero && tous[Number(numero) - 1]) return this.ref.lire(tous[Number(numero) - 1].chemin);
    const mots = norm(nom).split(" ").filter((m) => m.length > 2);
    const exact = tous.filter((d) => norm(d.titre) === norm(nom));
    const trouves = exact.length ? exact.slice(0, 1) : tous.filter((d) => mots.length > 0 && mots.every((m) => norm(d.titre).split(" ").includes(m)));
    if (!trouves.length) throw new BrainError(`Je n'ai pas de chat « ${nom} ». Écris « Mes chats ? » pour voir la liste.`, 404);
    if (trouves.length > 1) throw new BrainError(`Plusieurs chats correspondent : ${trouves.slice(0, 8).map((d) => `n° ${tous.indexOf(d) + 1} « ${d.titre} »`).join(", ")}. Donne le numéro.`, 409);
    return this.ref.lire(trouves[0].chemin);
  }

  private async lire(nom: string): Promise<string> {
    const d = await this.trouverChat(nom);
    const a = analyser(d.contenu);
    return [
      `${d.titre}${this.dateDe(d) ? `, ${frDate(this.dateDe(d))}` : ""}, ${a.messages} message(s)`,
      "",
      ...(a.demande ? [`Tu demandais : ${a.demande}`, ""] : []),
      ...liste("Tes choix repérés", a.decisions),
      ...liste("Reste à faire, d'après la fin du chat", a.aFaire),
      ...(a.aFaire.length ? ["Pour les ajouter à tes tâches : « Ajoute les tâches du chat » suivi du même nom.", ""] : []),
      ...(!a.resume && !a.decisions.length && !a.aFaire.length ? ["Je n'ai repéré ni choix ni reste à faire. Ouvre le texte complet dans l'onglet Référentiel.", ""] : []),
      ...(a.resume ? ["Résumé fourni par Claude :", a.resume.replaceAll("**", "").slice(0, 2000) + (a.resume.length > 2000 ? "…" : ""), ""] : []),
      ...(d.erreur ? [d.erreur] : []),
      `Texte complet : ${d.chemin}`,
    ].join("\n").trim();
  }

  private async chercher(texte: string): Promise<string> {
    const p = await this.ref.chercher(texte, 5, true);
    return p.length ? `Dans tes chats :\n\n${p.map((x) => `« ${x.document} »${this.dateDe(x) ? `, ${frDate(this.dateDe(x))}` : ""}\n${x.contenu.slice(0, 500)}${x.contenu.length > 500 ? "…" : ""}`).join("\n\n")}` : `Rien dans tes chats sur « ${texte} ».`;
  }

  private async ajouter(nom: string, etiquete: string | undefined, client: string): Promise<Reponse> {
    const d = await this.trouverChat(nom);
    const aFaire = [...new Set(analyser(d.contenu).aFaire.map(enTitre))];
    if (!aFaire.length) return { ecrits: [], texte: `Je n'ai rien repéré à faire dans « ${d.titre} ».` };
    const ouvertes = new Set((await this.brain.tasks()).map((t) => norm(t.titre)));
    const neuves = aFaire.filter((t) => !ouvertes.has(norm(t)));
    for (const titre of neuves) await this.brain.addTask({ titre, projet: etiquete }, client);
    return { ecrits: neuves.map((t) => `Tâche ajoutée : ${[t, etiquete].filter(Boolean).join(" · ")}`), texte: `${neuves.length} tâche(s) sans date depuis « ${d.titre} »${aFaire.length > neuves.length ? `, ${aFaire.length - neuves.length} déjà ouverte(s)` : ""}. « Annule » les retire toutes.` };
  }

  // ——— Agenda ———

  private get agenda(): Agenda {
    if (!this.moyens.agenda) throw new BrainError("L'agenda n'est pas disponible sur cette installation.", 503);
    return this.moyens.agenda;
  }
  private async calendriers(): Promise<string> {
    const tous = await this.agenda.calendriers();
    if (!tous.length) return "Aucun calendrier trouvé dans l'app Calendrier de ce Mac.";
    return [...liste("Calendriers de ce Mac", tous.map((c, i) => `${i + 1}. ${c.nom} (${c.compte})${c.suivi ? ", suivi" : ""}`), 60), "Choisis ceux que je lis : « Suis les calendriers 1, 3 ». Je ne lis pas les autres."].join("\n");
  }
  private async rendezVous() {
    const lu = await this.agenda.parJour();
    if (!lu) throw new BrainError("Tu n'as choisi aucun calendrier. Écris « Mes calendriers ? », puis « Suis les calendriers 1, 3 ».", 404);
    if (lu.erreur && !lu.jours.size) throw new BrainError(lu.erreur, 503);
    return lu;
  }
  private async monAgenda(quand: "jour" | "demain" | "semaine"): Promise<string> {
    const { jours, erreur } = await this.rendezVous();
    const jour = this.brain.today();
    const voulus = quand === "jour" ? [jour] : quand === "demain" ? [plus(jour, 1)] : [0, 1, 2, 3, 4, 5, 6].map((n) => plus(jour, n));
    const lignes = voulus.flatMap((j) => liste(nomJour(j), (jours.get(j) ?? []).map((e) => this.agenda.enClair(e, j))));
    return [...(lignes.length ? lignes : ["Aucun rendez-vous dans les calendriers que tu suis."]), ...(erreur ? [`⚠ ${erreur}`] : [])].join("\n").trim();
  }
  /** Le prochain rendez-vous (ou celui qui correspond), et ce que la mémoire en sait déjà. */
  private async preparer(sujet?: string): Promise<string> {
    const { jours } = await this.rendezVous();
    const mots = norm(sujet ?? "").split(" ").filter((m) => m.length > 2);
    const maintenant = Date.now() / 1000;
    const trouve = [...jours].sort(([a], [b]) => a.localeCompare(b)).flatMap(([j, l]) => l.map((e) => ({ j, e }))).find(({ e }) => !e.journee && e.fin > maintenant && mots.every((m) => norm(`${e.titre} ${e.lieu}`).includes(m)));
    if (!trouve) return sujet ? `Aucun rendez-vous à venir sur « ${sujet} » dans les deux prochaines semaines.` : "Aucun rendez-vous à venir dans les deux prochaines semaines.";
    const corps = (await this.dossier(trouve.e.titre || "rendez-vous")).split(/^## /m).filter((p) => p && !p.startsWith("En bref") && !p.includes("Rien pour l'instant."));
    return [
      `${nomJour(trouve.j)}, ${this.agenda.enClair(trouve.e, trouve.j)}`, "",
      ...(corps.length ? corps.map((p) => p.trim().replace(/\n+/, " :\n").replace(/^- /gm, "• ") + "\n") : ["Ma mémoire ne contient rien sur ce sujet.", ""]),
      "Pour les étapes : « Lance Préparer une réunion ».",
    ].join("\n").trim();
  }

  // ——— Planning ———

  /** Les rendez-vous, s'il y en a, et la place qu'ils laissent. */
  private async occupation() {
    const lu = await this.moyens.agenda?.parJour();
    const de = (j: string) => lu?.jours.get(j) ?? [];
    return { suivi: Boolean(lu) && !lu!.erreur, erreur: lu?.erreur, lignes: (j: string) => de(j).map((e) => this.agenda.enClair(e, j)), prises: (j: string) => (lu ? this.agenda.heuresPrises(de(j), j) : 0) };
  }

  private async planning(projets: Row[], max: number): Promise<string> {
    const o = await this.occupation();
    const p = planifier(await this.brain.tasks(), projets, this.brain.today(), max, o.prises);
    if (!p.jours.length && !p.reste.length) return "Rien à planifier : aucune tâche ouverte dans tes projets actifs.";
    const placees = p.jours.some((j) => j.taches.some((t) => t.place));
    return [
      `Planning proposé, ${max} tâche(s) par jour au plus`,
      "",
      ...p.jours.flatMap((j) => liste(nomJour(j.jour), [...o.lignes(j.jour).map((l) => `[${l}]`), ...j.taches.map((t) => `${nomTache(t.tache)}${t.place ? " (proposé)" : ""}`)])),
      ...liste("Sans place sur deux semaines", p.reste.map(nomTache), 10),
      ...(p.pause ? [`${p.pause} tâche(s) de projets en pause ou terminés laissée(s) de côté.`] : []),
      o.erreur ? `⚠ Agenda non pris en compte : ${o.erreur}` : o.suivi ? "Entre crochets, tes rendez-vous : deux heures prennent la place d'une tâche." : "Je ne tiens pas compte de ton agenda : écris « Mes calendriers ? » pour le relier.",
      ...(placees ? [`Pour dater les tâches « proposé » : « Applique le planning${max === PAR_JOUR ? "" : ` avec ${max} tâches par jour`} ».`] : []),
    ].join("\n").trim();
  }

  private async appliquer(projets: Row[], max: number): Promise<Reponse> {
    const p = planifier(await this.brain.tasks(), projets, this.brain.today(), max, (await this.occupation()).prises);
    const ecrits: string[] = [];
    for (const j of p.jours)
      for (const { tache } of j.taches.filter((t) => t.place)) {
        await this.brain.updateTask(tache.id, { echeance: j.jour });
        ecrits.push(`${nomJour(j.jour)} : ${nomTache(tache)}`);
      }
    return { ecrits, texte: ecrits.length ? `${ecrits.length} tâche(s) datée(s). « Annule » remet les dates d'avant.` : p.reste.length ? `Aucune place libre sur deux semaines pour ${p.reste.length} tâche(s).` : "Toutes tes tâches actives ont déjà une date à venir." };
  }

  // ——— Audit ———

  private async auditer(projets: Row[], projet?: Row, sujet?: string): Promise<{ titre: string; constats: Constat[]; vu: string }> {
    const jour = this.brain.today();
    const c: Constat[] = [];
    const dire = (gravite: Constat["gravite"], constat: string, agir: string) => c.push({ gravite, constat, agir });
    const surDocuments = sujet && /^(?:mes\s+|les\s+)?(?:documents?|fichiers?)$/i.test(sujet);
    const documents = async () => {
      const lus = await Promise.all((await this.ref.liste()).filter((d) => estATraiter(d.chemin) && !d.remplace_par && !/^documents\/crees\/.* — Audit /.test(d.chemin)).map((d) => this.ref.lire(d.chemin)));
      return projet ? lus.filter((d) => projetCite(`${d.titre} ${basename(d.chemin)}`, [projet as { nom: string }])) : lus;
    };
    const auditerDocuments = (docs: Row[]) => {
      for (const d of docs) c.push(...controler(d as any, jour));
      const malNommes = docs.filter((d) => !bienNomme(d.chemin));
      if (malNommes.length) dire("À ranger", `${malNommes.length} fichier(s) sans nom « CODE — Titre — vX.Y — INT|EXT » : ${malNommes.slice(0, 5).map((d) => basename(d.chemin)).join(", ")}${malNommes.length > 5 ? "…" : ""}`, "Renomme-les");
      const parTexte = new Map<string, Row[]>();
      for (const d of docs) if (d.contenu) parTexte.set(norm(d.contenu), [...(parTexte.get(norm(d.contenu)) ?? []), d]);
      for (const memes of parTexte.values()) if (memes.length > 1) dire("À ranger", `Même contenu : ${memes.map((d) => basename(d.chemin)).join(", ")}`, "Gardes-en un seul");
    };
    if (sujet && !surDocuments) {
      const d = await this.ref.trouver(sujet);
      if (!d) throw new BrainError(`Je ne connais ni projet ni document « ${sujet} ».`, 404);
      auditerDocuments([d]);
      return { titre: `Audit de « ${d.titre} »`, constats: c, vu: "1 document" };
    }
    const docs = await documents();
    auditerDocuments(docs);
    if (surDocuments) return { titre: "Audit des documents", constats: c, vu: `${docs.length} document(s)` };

    const [taches, ecarts, aRanger, alertes] = await Promise.all([this.brain.tasks(projet?.nom), this.moyens.verif?.ecarts() ?? [], this.moyens.verif?.aRanger() ?? [], projet ? [] : (this.moyens.sauvegardes?.alertes() ?? [])]);
    const suivis = projet ? [projet] : projets.filter((p) => p.statut !== "terminé");
    for (const a of alertes) dire("À traiter d'abord", `Sauvegarde : ${a}`, "Voir le mode d'emploi, partie 7");
    for (const t of taches.filter((x) => x.en_retard)) dire("À traiter d'abord", `En retard depuis le ${court(t.echeance)} : ${nomTache(t)}`, "Fais-la, redate-la ou abandonne-la");
    for (const p of suivis) {
      if (p.statut === "en cours") for (const a of p.alertes.filter((x: string) => !/tâche\(s\) en retard/.test(x))) dire(/prochain pas/.test(a) ? "À compléter" : "À traiter d'abord", `${p.nom} : ${a}`, /prochain pas/.test(a) ? `Écris « Prochain pas de ${p.nom} : … »` : "Relance-le ou mets-le en pause");
      if (!p.but && p.statut === "en cours") dire("À compléter", `${p.nom} : aucun but écrit`, "Onglet Projets, Modifier");
    }
    if (!projet && projets.length && !projets.some((p) => p.statut === "en cours")) dire("À compléter", "Aucun projet « en cours »", "Active ceux que tu suis dans l'onglet Projets");
    for (const t of taches.filter((x) => x.reports >= 3 && !x.en_retard)) dire("À compléter", `Reportée ${t.reports} fois : ${nomTache(t)}`, "Découpe-la ou abandonne-la");
    const sansDate = taches.filter((t) => !t.echeance).length;
    if (sansDate) dire("À compléter", `${sansDate} tâche(s) sans date, jamais rappelée(s)`, "Écris « Planning ? »");
    const titres = new Map<string, number>();
    for (const t of taches) titres.set(norm(nomTache(t)), (titres.get(norm(nomTache(t))) ?? 0) + 1);
    for (const t of taches) {
      const n = titres.get(norm(nomTache(t))) ?? 0;
      if (n > 1) dire("À ranger", `Tâche en ${n} exemplaires : ${nomTache(t)}`, "Garde une seule ligne");
      titres.delete(norm(nomTache(t)));
    }
    const concernes = ecarts.filter((e) => e.genre !== "document" && (!projet || projetCite([e.constat, ...e.sources.flatMap((s) => [s.nom, s.texte])].join(" "), [projet as { nom: string }])));
    for (const e of concernes.slice(0, 15)) dire(["contradiction", "incohérence"].includes(e.genre) ? "À traiter d'abord" : "À ranger", `${e.constat} : ${e.sources.slice(0, 2).map((s) => `« ${s.texte.slice(0, 120)} »`).join(" / ")}`, "Onglet À valider");
    if (concernes.length > 15) dire("À ranger", `${concernes.length - 15} autre(s) écart(s) entre tes sources`, "Onglet À valider");
    const ranger = aRanger.filter((x) => !projet || x.projet === projet.nom).length;
    if (ranger) dire("À ranger", `${ranger} souvenir(s) à ranger dans ${projet ? "ce projet" : "un projet"}`, "Onglet À valider");
    if (!projet && taches.some((t) => !t.projet)) dire("À ranger", `${taches.filter((t) => !t.projet).length} tâche(s) sans projet`, "Onglet Tâches, Modifier");
    return { titre: projet ? `Audit de ${projet.nom}` : "Audit général", constats: c, vu: `${suivis.length} projet(s), ${taches.length} tâche(s), ${docs.length} document(s)` };
  }

  private enTexte({ titre, constats, vu }: Awaited<ReturnType<Secretaire["auditer"]>>): string {
    return [
      `${titre} : ${constats.length} point(s)`,
      `Regardé : ${vu}.`,
      "",
      ...NIVEAUX.flatMap((n) => liste(n, constats.filter((c) => c.gravite === n).map((c) => `${c.constat} → ${c.agir}`), 12)),
      ...(constats.length ? [] : ["Rien à signaler avec mes règles. Je ne juge pas le fond."]),
    ].join("\n").trim();
  }

  // ——— Documents ———

  private async corriger(nom: string, remplacer?: { quoi: string; par: string }): Promise<Reponse> {
    const d = await this.ref.trouver(nom);
    if (!d) throw new BrainError(`Je n'ai pas de document « ${nom} ».`, 404);
    const fait = await corrigerFichier(this.ref.dossier, d.chemin, this.brain.today(), remplacer);
    const reste = controler(d as any, this.brain.today()).filter((c) => c.gravite !== "À ranger");
    const aVoir = liste("À corriger par toi", reste.map((c) => `${c.constat} → ${c.agir}`)).join("\n").trim();
    if (!fait) return { ecrits: [], texte: ["Aucune faute de forme trouvée : je n'ai rien changé. Je ne vérifie pas toute l'orthographe.", aVoir].filter(Boolean).join("\n\n") };
    await this.apres(`Document créé : ${basename(fait.chemin)}`);
    return { ecrits: [`Version corrigée : ${fait.chemin}`], texte: [liste("Changements", fait.changements).join("\n").trim(), aVoir, "L'original n'a pas bougé."].filter(Boolean).join("\n\n") };
  }

  /** Le nouveau fichier est lu tout de suite, sans attendre le passage de la minute. */
  private async apres(libelle: string) {
    await this.brain.journal.fichier(libelle);
    await this.ref.actualiser();
    void this.ref.completer().catch((err) => console.error(err));
  }

  private async creer(type: TypeDocument, projets: Row[], projet: Row | undefined, sujet: string | undefined): Promise<Reponse> {
    const jour = this.brain.today();
    const parProjet = ["plan d'action", "fiche projet"].includes(type);
    if (parProjet && sujet && !projet) throw new BrainError(`Je ne connais pas de projet « ${sujet} ». Crée-le d'abord dans l'onglet Projets.`, 404);
    if (type === "fiche projet" && !projet) throw new BrainError("Dis-moi pour quel projet : « Crée une fiche projet pour Flemme ».");
    if (["compte rendu", "document"].includes(type) && !sujet) throw new BrainError(type === "document" ? "Dis-moi le sujet : « Crée un document sur le salon »." : "Dis-moi quel chat : « Crée un compte rendu du chat 1 ».");
    const base = { code: codeDe(projet?.nom), concerne: projet ? `Projet ${projet.nom}` : "Tous tes projets", changement: "Mis à jour avec l'état du jour" };
    let d: Document;
    if (type === "plan d'action") d = { ...base, titre: projet ? `Plan d'action ${projet.nom}` : "Plan d'action général", corps: await this.planAction(projets, projet) };
    else if (type === "planning") d = { ...base, concerne: "Tous tes projets actifs", code: "BEN", titre: "Planning", corps: await this.corpsPlanning(projets) };
    else if (type === "audit") {
      const a = await this.auditer(projets, projet, projet ? undefined : sujet);
      d = { ...base, titre: a.titre.replace(/[«»]/g, "").replace(/\s+/g, " "), concerne: a.vu, corps: [`${a.constats.length} point(s) relevés par des règles : elles ne jugent pas le fond.`, ...NIVEAUX.flatMap((n) => { const l = a.constats.filter((c) => c.gravite === n); return l.length ? [`## ${n}`, tableau(["Constat", "Quoi faire"], l.map((c) => [c.constat, c.agir]))] : []; })].join("\n\n") };
    } else if (type === "fiche projet") d = { ...base, titre: `Fiche projet ${projet!.nom}`, corps: await this.ficheProjet(projet!) };
    else if (type === "compte rendu") {
      const chat = await this.trouverChat(sujet!);
      const a = analyser(chat.contenu);
      const url = chat.contenu.match(/Source : (https:\S+)/)?.[1];
      d = {
        ...base, titre: `Compte rendu ${chat.titre}`, concerne: `Chat « ${chat.titre} »${this.dateDe(chat) ? ` du ${frDate(this.dateDe(chat))}` : ""}`,
        corps: ["## Demande de départ", a.demande || "À compléter", "## Résumé", a.resume || "À compléter : ce chat n'a pas de résumé.", "## Décisions repérées, à confirmer", puces(a.decisions), "## Reste à faire", puces(a.aFaire), "## Source", url ?? chat.chemin].join("\n\n"),
      };
    } else d = { ...base, titre: sujet!.slice(0, 80).replace(/^./, (x) => x.toUpperCase()), concerne: projet ? base.concerne : "Ce que ta mémoire contient sur le sujet", corps: await this.dossier(sujet!) };
    const { chemin, version } = await ecrireDocument(this.ref.dossier, d, jour);
    await this.apres(`Document créé : ${basename(chemin)}`);
    return { ecrits: [`Document créé : ${chemin}`], texte: `${version === "1.0" ? "Première version" : `Version ${version}, l'ancienne est gardée`}. Tu peux le lire dans l'onglet Référentiel, ou l'ouvrir dans ton dossier documents.${/À compléter/.test(d.corps) ? " Il reste des passages « À compléter »." : ""}` };
  }

  private async planAction(projets: Row[], projet?: Row): Promise<string> {
    const jour = this.brain.today();
    const suivis = projet ? [projet] : projets.filter((p) => p.statut === "en cours");
    if (!suivis.length) throw new BrainError("Aucun projet « en cours ». Active ceux que tu suis dans l'onglet Projets, ou précise : « Crée un plan d'action pour Flemme ».");
    // Un plan demandé pour un projet en pause doit quand même proposer des dates.
    const actifs = projets.map((p) => (suivis.includes(p) ? { ...p, statut: "en cours" } : p));
    const plan = planifier(await this.brain.tasks(), actifs, jour, PAR_JOUR, (await this.occupation()).prises);
    const dates = new Map(plan.jours.flatMap((j) => j.taches.filter((t) => t.place).map((t) => [t.tache.id, j.jour] as const)));
    const parties: string[] = [];
    for (const p of suivis) {
      const detail = await this.brain.project(p.id);
      const titres = suivis.length > 1 ? "###" : "##";
      if (suivis.length > 1) parties.push(`## ${p.nom}`);
      const actions = classer(detail.taches, actifs, jour);
      const lignes = [
        ...(p.prochain_pas && !detail.taches.some((t: Row) => norm(t.titre) === norm(p.prochain_pas)) ? [[p.prochain_pas, "À définir", "Prochain pas du projet"]] : []),
        ...actions.map(({ tache: t, raisons }) => [t.titre, dates.has(t.id) ? `${frDate(dates.get(t.id)!)} (proposé)` : t.echeance ? frDate(jourDe(t.echeance)) : "À définir", raisons.join(", ") || "Sans urgence"]),
      ];
      const pistes = suivis.length > 1 ? [] : await this.pistes(detail);
      parties.push(
        `${titres} But`, p.but || "À compléter",
        `${titres} Actions, dans l'ordre`, lignes.length ? tableau(["N°", "Action", "Échéance", "Pourquoi"], lignes.map((l, i) => [i + 1, ...l])) : "À compléter : aucune tâche ouverte ni prochain pas.",
        ...(p.alertes.length ? [`${titres} Points bloquants`, puces(p.alertes)] : []),
        ...(detail.decisions.length ? [`${titres} Déjà décidé`, puces(detail.decisions.slice(0, 5).map((m: Row) => m.contenu.slice(0, 300)))] : []),
        ...(pistes.length ? [`${titres} Pistes vues dans tes chats, à confirmer`, puces(pistes)] : []),
      );
    }
    return parties.join("\n\n");
  }

  /** Ce que la fin des chats du projet laissait à faire. */
  private async pistes(detail: Row): Promise<string[]> {
    const urls = detail.conversations.map((c: Row) => c.source_url).filter(Boolean);
    if (!urls.length || !this.moyens.ref) return [];
    const chats = await Promise.all((await this.tousLesChats()).slice(0, 200).map((d) => this.ref.lire(d.chemin)));
    return [...new Set(chats.filter((d) => urls.some((u: string) => d.contenu.slice(0, 1000).includes(u))).flatMap((d) => analyser(d.contenu).aFaire.slice(0, 4).map(enTitre)))].slice(0, 10);
  }

  private async corpsPlanning(projets: Row[]): Promise<string> {
    const o = await this.occupation();
    const p = planifier(await this.brain.tasks(), projets, this.brain.today(), PAR_JOUR, o.prises);
    if (!p.jours.length) throw new BrainError("Rien à planifier : aucune tâche ouverte dans tes projets actifs.");
    return [
      `Au plus ${PAR_JOUR} tâches ajoutées par jour ouvré. ${o.suivi ? "Tes rendez-vous sont pris en compte." : "L'agenda n'est pas pris en compte."}`,
      "## Deux semaines",
      tableau(["Jour", "Tâche", "Projet", "Date"], p.jours.flatMap((j) => [...o.lignes(j.jour).map((l) => [nomJour(j.jour), l, "", "rendez-vous"]), ...j.taches.map((t) => [nomJour(j.jour), t.tache.titre, t.tache.projet ?? "", t.place ? "proposée" : "déjà fixée"])])),
      ...(p.reste.length ? ["## Sans place", puces(p.reste.map(nomTache))] : []),
    ].join("\n\n");
  }

  private async ficheProjet(projet: Row): Promise<string> {
    const p = await this.brain.project(projet.id);
    const docs = (await this.ref.liste()).filter((d) => estATraiter(d.chemin) && !d.remplace_par && projetCite(`${d.titre} ${basename(d.chemin)}`, [projet as { nom: string }]));
    return [
      "## But", p.but || "À compléter",
      "## Où ça en est", tableau(["Statut", "Prochain pas", "Alertes"], [[p.statut, p.prochain_pas || "À définir", p.alertes.join(", ") || "aucune"]]),
      "## Tâches ouvertes", p.taches.length ? tableau(["Tâche", "Échéance", "Priorité"], p.taches.map((t: Row) => [t.titre, t.echeance ? frDate(jourDe(t.echeance)) : "sans date", t.priorite])) : "Aucune.",
      "## Décisions", puces(p.decisions.map((m: Row) => `${m.contenu.slice(0, 400)} (${frDate(jourDe(m.maj_le))})`)),
      "## À savoir", puces(p.notes.map((m: Row) => m.contenu.slice(0, 400))),
      "## Terminé récemment", puces(p.terminees.map((t: Row) => t.titre)),
      "## Documents et chats", puces([...docs.map((d) => d.titre), ...p.conversations.map((c: Row) => `${c.titre} : ${c.source_url ?? "sans lien"}`)]),
    ].join("\n\n");
  }

  /** Rassemble ce qui existe déjà sur un sujet, avec les sources. */
  private async dossier(sujet: string): Promise<string> {
    const mots = norm(sujet).split(" ").filter((m) => m.length > 3);
    const touche = (s: string) => mots.some((m) => norm(s).includes(m));
    const [souvenirs, passages, chats, taches] = await Promise.all([this.brain.search({ requete: sujet.slice(0, 500), limite: 15 }), this.ref.chercher(sujet, 6), this.ref.chercher(sujet, 4, true), this.brain.tasks()]);
    const utiles = souvenirs.filter((m) => m.type !== "conversation" && touche(m.contenu));
    const siens = passages.filter((p) => p.chemin.startsWith("documents/"));
    return [
      "## En bref", "À compléter : l'essentiel en trois lignes.",
      "## Ce que tu as noté", puces(utiles.map((m) => `${m.contenu.slice(0, 500)} (${m.type}, ${frDate(jourDe(m.maj_le))})`)),
      "## Dans tes documents", puces(siens.map((p) => `${p.titre} : ${p.contenu.slice(0, 400)}`)),
      "## Dans tes chats", puces(chats.map((p) => `${p.document} : ${p.contenu.slice(0, 400)}`)),
      "## Tâches liées", puces(taches.filter((t) => touche(t.titre)).map((t) => `${nomTache(t)}${t.echeance ? `, pour le ${frDate(jourDe(t.echeance))}` : ""}`)),
    ].join("\n\n");
  }
}

/** Une puce par idée, sur une ligne : un texte cité ne doit pas créer un titre ni une case à cocher. */
const puces = (l: string[]) => (l.length ? l.map((x) => `- ${cellule(x).replace(/^#+\s*|\[[ xX]\]\s*/g, "")}`).join("\n") : "Rien pour l'instant.");

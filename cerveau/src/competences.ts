import type { Moyens } from "./agent.js";
import { avancement, enTexte } from "./avancement.js";
import { BrainError, type Brain } from "./brain.js";
import type { Row } from "./db.js";
import { ligneProjet, norm } from "./projets.js";
import type { Referentiel } from "./referentiel.js";
import { schemas } from "./schemas.js";

/*
 * Ce que BenLeClone sait faire sans modèle de langage : des calculs sur la mémoire,
 * et des listes d'étapes écrites dans des fichiers.
 */

export type Demande = "liste" | "avancement" | "jour" | "semaine" | "commencer" | "routines" | "verification" | "affirmation";
const AFFIRMATION = /^\s*vérifie(?:r)?\s*(?:que\s+|qu['’]\s*|si\s+|:\s*)(\S[\s\S]*)$/i;
export function reconnaitre(question: string): Demande | null {
  const q = norm(question);
  if (/^(mes |tes |les |quelles sont tes )?(competences|skills|procedures)( disponibles)?$|^que sais tu faire$/.test(q)) return "liste";
  if (/^(ou |la ou )?(j en suis|en suis je|en sont (mes|les) projets)( (sur|dans|avec) (mes|tous mes|chaque|tous les) projets?)?$|^(mon |mes )?avancements?$|^vue d ensemble$/.test(q)) return "avancement";
  if (/^(fais |fais moi |donne moi )?(le |mon |un )?(point du jour|brief( du (jour|matin))?)$/.test(q)) return "jour";
  if (/^(fais |fais moi |donne moi )?(le |mon |un )?bilan (de |de la |de ma )?semaine$|^(mon )?bilan hebdo(madaire)?$|^(fais |fais moi )?(la |ma )?revue (de |de la |de ma )?semaine$/.test(q)) return "semaine";
  if (/^par quoi (je |dois je )?commence(r)?( aujourd hui)?$|^(que|qu est ce que je) (dois je )?(fais je |fais |faire )(maintenant|aujourd hui|en premier)$|^(mes |quelles sont mes )?priorites( du jour)?$/.test(q)) return "commencer";
  if (/^(mes |les |quelles sont mes )?routines$/.test(q)) return "routines";
  if (/^(verifie|verification|croise)( (de )?(mes |les |tes )?(infos?|informations?|sources?|souvenirs?))?$/.test(q)) return "verification";
  if (AFFIRMATION.test(question)) return "affirmation";
  return null;
}

/** « Lance préparer une réunion pour Flemme ». Le « #Flemme » final est déjà retiré en amont. */
export function ordreLancer(texte: string, projets: Row[]): { nom: string; projet?: string } | null {
  const m = texte.match(/^\s*lance\s+(?:(?:la\s+)?(?:compétence|procédure)\s*:?\s+)?(\S[\s\S]*?)[\s.]*$/i);
  if (!m) return null;
  const nom = m[1].replace(/[«»"“”]/g, "").trim();
  const p = nom.match(/^(.+)\s+pour\s+(.+)$/i);
  const projet = p && projets.find((x) => norm(x.nom) === norm(p[2]));
  return projet ? { nom: p[1].trim(), projet: projet.nom } : { nom };
}
export const ordreMontrer = (texte: string) => texte.match(/^\s*(?:montre|affiche|ouvre)(?:-moi)?\s+(?:(?:la|le)\s+(?:compétence|procédure|document|fiche)\s*:?\s+)?(\S[\s\S]*?)[\s.]*$/i)?.[1].replace(/[«»"“”]/g, "").trim() ?? null;

/** Transforme les étapes d'une compétence en tâches. Relançable : une étape déjà ouverte n'est pas doublée. */
export async function lancer(brain: Brain, d: Row, projet: string | undefined, client: string) {
  if (!d.etapes?.length) throw new BrainError(`« ${d.titre} » n'a pas d'étapes à lancer.`);
  const ouvertes = new Set((await brain.tasks(projet)).filter((t) => projet || !t.projet).map((t) => norm(t.titre)));
  const jour = Date.parse(`${brain.today()}T00:00:00Z`);
  const taches = (d.etapes as { titre: string; jours?: number }[])
    .filter((e) => !ouvertes.has(norm(e.titre)))
    .map((e) => schemas.tache.parse({ titre: e.titre, projet, ...(e.jours !== undefined && { echeance: new Date(jour + e.jours * 86_400_000).toISOString().slice(0, 10) }) }));
  for (const t of taches) await brain.addTask(t, client);
  return { taches, deja: d.etapes.length - taches.length };
}

const jourDe = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
const fr = (d: unknown) => jourDe(d).split("-").reverse().slice(0, 2).join("/");
const bloc = (titre: string, lignes: string[], max = 10) =>
  lignes.length ? [`${titre} :`, ...lignes.slice(0, max).map((l) => `• ${l}`), ...(lignes.length > max ? [`… et ${lignes.length - max} de plus`] : []), ""] : [];
const nomTache = (t: Row) => `${t.titre}${t.projet ? ` (${t.projet})` : ""}`;

/** Classe les tâches par des règles simples, et dit pourquoi : Ben peut ne pas être d'accord. */
export function classer(taches: Row[], projets: Row[], aujourdhui: string): { tache: Row; raisons: string[] }[] {
  const base = Date.parse(aujourdhui);
  return taches
    .map((tache) => {
      const dans = tache.echeance ? Math.round((Date.parse(jourDe(tache.echeance)) - base) / 86_400_000) : null;
      const statut = projets.find((p) => p.nom === tache.projet)?.statut;
      const regles: [boolean, number, string][] = [
        [dans !== null && dans < 0, 100, `en retard de ${-(dans ?? 0)} jour(s)`],
        [dans === 0, 80, "pour aujourd'hui"],
        [dans !== null && dans > 0 && dans <= 3, 50, dans === 1 ? "pour demain" : `dans ${dans} jours`],
        [dans !== null && dans > 3 && dans <= 7, 30, "cette semaine"],
        // Finir ce qui est commencé passe avant tout le reste.
        [tache.statut === "en cours", 60, "déjà commencée"],
        [tache.priorite === "haute", 25, "priorité haute"],
        [tache.priorite === "basse", -10, ""],
        [tache.reports >= 3, 15, `reportée ${tache.reports} fois : découpe-la ou abandonne-la`],
        [statut === "en cours", 5, "projet en cours"],
        [statut === "en pause", -20, ""],
      ];
      const vraies = regles.filter(([oui]) => oui);
      return { tache, note: vraies.reduce((n, [, p]) => n + p, 0), raisons: vraies.map(([, , r]) => r).filter(Boolean) };
    })
    .sort((a, b) => b.note - a.note);
}

async function commencer(brain: Brain): Promise<string> {
  const [taches, projets] = await Promise.all([brain.tasks(), brain.projects()]);
  const top = classer(taches, projets, brain.today()).slice(0, 3);
  const pas = projets.filter((p) => p.statut === "en cours" && p.prochain_pas);
  if (!top.length) return pas.length ? bloc("Aucune tâche ouverte. Les prochains pas de tes projets", pas.map((p) => `${p.nom} → ${p.prochain_pas}`)).join("\n").trim() : "Aucune tâche ouverte. Ajoute la première avec « Tâche : … pour demain ».";
  return [`Commence par : ${nomTache(top[0].tache)}`, `Pourquoi : ${top[0].raisons.join(", ") || "la plus ancienne sans date"}.`, "", ...bloc("Ensuite", top.slice(1).map((x) => `${nomTache(x.tache)}${x.raisons.length ? ` : ${x.raisons.join(", ")}` : ""}`))].join("\n").trim();
}

async function pointDuJour(brain: Brain, { verif, sauvegardes, agenda }: Moyens): Promise<string> {
  const [taches, projets, ecarts, alertes, rdv] = await Promise.all([brain.tasks(), brain.projects(), verif?.ecarts(), sauvegardes?.alertes(), agenda?.parJour()]);
  const jour = brain.today();
  const retard = taches.filter((t) => t.en_retard);
  const auj = taches.filter((t) => t.echeance && jourDe(t.echeance) === jour);
  const actifs = projets.filter((p) => p.statut === "en cours");
  const premiere = classer(taches, projets, jour)[0];
  return [
    `Point du ${fr(jour)}`,
    "",
    ...(premiere ? [`Commence par : ${nomTache(premiere.tache)}`, ""] : []),
    ...bloc("Rendez-vous", (rdv?.jours.get(jour) ?? []).map((e) => agenda!.enClair(e, jour))),
    ...(rdv?.erreur ? [`⚠ Agenda : ${rdv.erreur}`, ""] : []),
    ...bloc("En retard", retard.map((t) => `${nomTache(t)}, prévue le ${fr(t.echeance)}`)),
    ...bloc("Aujourd'hui", auj.map(nomTache)),
    ...bloc("Projets en cours", actifs.map((p) => ligneProjet(p).replace("• ", ""))),
    ...bloc("⚠ Sauvegarde hors du Mac", alertes ?? []),
    ...(ecarts?.length ? [`${ecarts.length} écart(s) entre tes sources : écris « Vérifie mes infos ».`] : []),
    ...(retard.length || auj.length ? [] : ["Rien d'urgent aujourd'hui."]),
    ...(actifs.length ? [] : ["Aucun projet « en cours » : active ceux que tu suis dans l'onglet Projets."]),
  ].join("\n").trim();
}

async function bilanSemaine(brain: Brain): Promise<string> {
  const [s, taches, projets] = await Promise.all([brain.week(), brain.tasks(), brain.projects()]);
  const jour = brain.today();
  const dans7 = new Date(Date.parse(jour) + 7 * 86_400_000).toISOString().slice(0, 10);
  const actifs = projets.filter((p) => p.statut === "en cours");
  const retard = taches.filter((t) => t.en_retard);
  return [
    `Bilan des 7 derniers jours, au ${fr(jour)}`,
    `${s.terminees.length} tâche(s) terminée(s), ${s.ajoutees} ajoutée(s), ${s.abandonnees} abandonnée(s).`,
    "",
    ...bloc("Terminé", s.terminees.map(nomTache), 15),
    ...bloc("Décidé", s.decisions.map((d: Row) => `${d.contenu.slice(0, 200)}${d.projet ? ` (${d.projet})` : ""}`)),
    ...bloc("Projets qui ont avancé", actifs.filter((p) => p.jours_sans_activite < 7).map((p) => p.nom)),
    ...bloc("À débloquer", [
      ...retard.map((t) => `${nomTache(t)}, en retard depuis le ${fr(t.echeance)}`),
      ...taches.filter((t) => !t.en_retard && t.reports >= 3).map((t) => `${nomTache(t)}, reportée ${t.reports} fois`),
      ...actifs.filter((p) => p.alertes.length).map((p) => `${p.nom} : ${p.alertes.join(", ")}`),
    ]),
    ...bloc("Les 7 prochains jours", taches.filter((t) => t.echeance && !t.en_retard && jourDe(t.echeance) <= dans7).map((t) => `${fr(t.echeance)} : ${nomTache(t)}`)),
    ...(taches.some((t) => !t.echeance) ? [`${taches.filter((t) => !t.echeance).length} tâche(s) sans date : elles ne sont jamais rappelées.`] : []),
  ].join("\n").trim();
}

async function catalogue(ref?: Referentiel): Promise<string> {
  const docs = (await ref?.liste()) ?? [];
  return [
    "Je sais faire :",
    "• Mes tâches ?, Planning ?, puis Applique le planning",
    "• Mon agenda ?, Prépare mon prochain rendez-vous (Mac, si tu as choisi des calendriers)",
    "• Où j'en suis ? (tous tes projets d'un coup d'œil)",
    "• Point du jour",
    "• Bilan de la semaine",
    "• Par quoi je commence ?",
    "• Mes chats ?, Lis le chat 1, Ajoute les tâches du chat 1",
    "• Crée un plan d'action, un planning, un audit, une fiche projet, un compte rendu ou un document",
    "• Audit, ou : Audit de … (un projet ou un document)",
    "• Corrige … (un document)",
    "• Annule (ta dernière action)",
    "• Vérifie mes infos, ou : Vérifie que …",
    "• Raccourcis : écris « / » pour les voir",
    "• Mes routines ?, et pour en créer une : Chaque lundi : …",
    "",
    ...bloc("Mes skills : des listes d'étapes, qui deviennent des tâches", docs.filter((d) => d.genre === "compétence" && !d.erreur && !d.remplace_par).map((d) => d.titre), 40),
    "Pour en lancer une : « Lance Préparer une réunion pour Flemme ». Pour la lire d'abord : « Montre Préparer une réunion ».",
  ].join("\n");
}

async function routines({ auto }: Moyens): Promise<string> {
  const liste = (await auto?.liste()) ?? [];
  return liste.length ? bloc("Tes routines", liste.map((r) => `${nomTache(r)} : ${r.quand}`), 40).join("\n").trim() : "Aucune routine. Crées-en une avec « Chaque lundi : … ».";
}

const citer = (s: { nom: string; texte: string; le?: string }) => `${s.nom}${s.le ? `, ${s.le.split("-").reverse().join("/")}` : ""} : « ${s.texte.slice(0, 200)} »`;

async function verification({ verif }: Moyens): Promise<string> {
  const ecarts = (await verif?.ecarts()) ?? [];
  if (!ecarts.length) return "Aucun écart trouvé entre tes souvenirs, tes documents, tes tâches et tes projets. Cela ne prouve pas que tout est juste : je ne compare que des phrases qui se ressemblent.";
  return [`${ecarts.length} point(s) à vérifier. Je montre les écarts, à toi de trancher dans l'onglet À valider.`, "", ...ecarts.slice(0, 8).flatMap((e) => [`${e.constat} :`, ...e.sources.map((s) => `• ${citer(s)}`), ""])].join("\n").trim();
}

async function affirmation(question: string, { verif }: Moyens): Promise<string> {
  const { pour, contre } = (await verif?.verifier(question.match(AFFIRMATION)![1])) ?? { pour: [], contre: [] };
  if (!pour.length && !contre.length) return "Aucune de tes sources n'en parle assez clairement. Je ne peux donc ni confirmer ni contredire.";
  return [
    contre.length ? (pour.length ? "Tes sources se contredisent." : "Tes sources disent autre chose.") : `${pour.length} source(s) vont dans ce sens.`,
    "",
    ...bloc("D'accord", pour.map(citer)),
    ...bloc("Pas d'accord", contre.map((s) => `${citer(s)} (${s.quoi})`)),
  ].join("\n").trim();
}

export async function repondre(demande: Demande, question: string, brain: Brain, moyens: Moyens = {}): Promise<string> {
  switch (demande) {
    case "liste": return catalogue(moyens.ref);
    case "avancement": return enTexte(await avancement(brain));
    case "jour": return pointDuJour(brain, moyens);
    case "semaine": return bilanSemaine(brain);
    case "commencer": return commencer(brain);
    case "routines": return routines(moyens);
    case "verification": return verification(moyens);
    case "affirmation": return affirmation(question, moyens);
  }
}

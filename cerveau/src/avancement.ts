import type { Brain } from "./brain.js";
import { classer } from "./competences.js";
import type { Row } from "./db.js";

/*
 * « Où j'en suis » : tous les projets d'un coup d'œil, et une seule tâche à faire maintenant.
 * Rien n'est deviné : tout vient des tâches, des projets, des décisions et des PR déjà enregistrés.
 */

export type EtatProjet = "à débloquer" | "avance" | "calme";
export interface ProjetVu {
  id: string;
  nom: string;
  etat: EtatProjet;
  faits: string[]; // terminé, fusionné ou décidé en 7 jours
  suite: string | null; // le prochain pas, sinon la première tâche
  bloque: string[];
  taches_ouvertes: number;
  jours_sans_activite: number;
}
export interface Avancement {
  maintenant: { tache: Row; raisons: string[] } | null;
  finies: number;
  projets: ProjetVu[];
  autres: Row[];
}

const ORDRE: EtatProjet[] = ["à débloquer", "avance", "calme"];

export async function avancement(brain: Brain): Promise<Avancement> {
  const [taches, projets, semaine] = await Promise.all([brain.tasks(), brain.projects(), brain.week()]);
  const classees = classer(taches, projets, brain.today());
  const vus = projets
    .filter((p) => p.statut === "en cours")
    .map((p): ProjetVu => {
      const du = (l: Row[]) => l.filter((x) => x.projet === p.nom);
      const faits = [
        ...du(semaine.terminees).map((t) => t.titre),
        ...du(semaine.fusions).map((f) => `PR n° ${f.numero} : ${f.titre}`),
        ...du(semaine.decisions).map((d) => `Décidé : ${d.contenu.slice(0, 160)}`),
      ];
      return {
        id: p.id,
        nom: p.nom,
        etat: p.alertes.length ? "à débloquer" : faits.length ? "avance" : "calme",
        faits,
        suite: p.prochain_pas || classees.find((c) => c.tache.projet === p.nom)?.tache.titre || null,
        bloque: p.alertes,
        taches_ouvertes: p.taches_ouvertes,
        jours_sans_activite: p.jours_sans_activite,
      };
    })
    .sort((a, b) => ORDRE.indexOf(a.etat) - ORDRE.indexOf(b.etat));
  return { maintenant: classees[0] ?? null, finies: semaine.terminees.length, projets: vus, autres: projets.filter((p) => p.statut !== "en cours") };
}

/** La même vue, à lire dans Discuter. */
export function enTexte({ maintenant, finies, projets, autres }: Avancement): string {
  const pause = autres.filter((p) => p.statut === "en pause").map((p) => p.nom);
  return [
    ...(maintenant ? [`Maintenant : ${maintenant.tache.titre}${maintenant.tache.projet ? ` (${maintenant.tache.projet})` : ""}`, ...(maintenant.raisons.length ? [`Pourquoi : ${maintenant.raisons.join(", ")}.`] : []), ""] : []),
    `${projets.length} projet(s) en cours, ${finies} tâche(s) finie(s) en 7 jours.`,
    "",
    ...projets.flatMap((p) => [
      `${p.nom} : ${p.etat}`,
      `• Fait en 7 jours : ${p.faits.length ? p.faits.slice(0, 3).join(" ; ") + (p.faits.length > 3 ? ` ; et ${p.faits.length - 3} de plus` : "") : "rien d'enregistré"}`,
      `• Ensuite : ${p.suite ?? "à définir"}`,
      ...(p.bloque.length ? [`• ⚠ ${p.bloque.join(", ")}`] : []),
      "",
    ]),
    ...(projets.length ? [] : ["Aucun projet « en cours » : active ceux que tu suis dans l'onglet Projets.", ""]),
    ...(pause.length ? [`En pause : ${pause.join(", ")}`] : []),
  ].join("\n").trim();
}

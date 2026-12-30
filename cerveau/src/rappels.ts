import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Brain } from "./brain.js";
import type { Db, Row } from "./db.js";

export type Notifier = (titre: string, texte: string) => Promise<void>;

/** Notification macOS. Le texte passe en argument, jamais dans le script : une tâche ne peut rien exécuter. */
export const notifierMac: Notifier = async (titre, texte) => {
  await promisify(execFile)("/usr/bin/osascript", [
    "-e", "on run argv",
    "-e", 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"',
    "-e", "end run",
    titre, texte,
  ], { timeout: 10_000 });
};

export function lireHeures(texte: string): string[] {
  const heures = texte.split(",").map((h) => h.trim()).filter(Boolean);
  const fausse = heures.find((h) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(h));
  if (fausse) throw new Error(`RAPPELS : « ${fausse} » n'est pas une heure au format 08:30`);
  return heures.sort();
}

/** Ce qu'il y a à dire aujourd'hui, ou null : pas de notification pour ne rien dire. */
export function resume(taches: Row[], jour: string): { titre: string; texte: string } | null {
  const retard = taches.filter((t) => t.echeance && t.echeance < jour);
  const auj = taches.filter((t) => t.echeance === jour);
  if (!retard.length && !auj.length) return null;
  const titre = [auj.length && `${auj.length} pour aujourd'hui`, retard.length && `${retard.length} en retard`].filter(Boolean).join(", ");
  const liste = [...auj, ...retard];
  // 3 reports ou plus : la tâche est sans doute trop grosse, ou inutile.
  const bloquee = liste.find((t) => t.reports >= 3);
  const texte = liste.slice(0, 3).map((t) => t.titre.slice(0, 60)).join(" · ") + (liste.length > 3 ? ` · et ${liste.length - 3} autre(s)` : "");
  return { titre: `Ben Le Clone : ${titre}`, texte: bloquee ? `${texte}. « ${bloquee.titre.slice(0, 40)} » a été reportée ${bloquee.reports} fois : la découper ou l'abandonner ?` : texte };
}

/** Le lundi matin : les projets « en cours » qui ont besoin d'attention. */
export function pointProjets(projets: Row[]): { titre: string; texte: string } | null {
  const enAlerte = projets.filter((p) => p.statut === "en cours" && p.alertes.length);
  if (!enAlerte.length) return null;
  return { titre: `Ben Le Clone : ${enAlerte.length} projet(s) à relancer`, texte: enAlerte.slice(0, 3).map((p) => `${p.nom.slice(0, 40)} : ${p.alertes[0]}`).join(" · ") };
}

/**
 * À appeler chaque minute. Un seul rappel par créneau et par jour, même après une mise en veille ou un redémarrage :
 * si l'ordinateur dormait, seul le créneau le plus récent est envoyé au réveil.
 */
export async function rappeler(db: Db, brain: Brain, heures: string[], timezone: string, notifier: Notifier, maintenant = new Date()): Promise<boolean> {
  const [jour, heure] = maintenant.toLocaleString("sv-SE", { timeZone: timezone }).split(" ");
  const creneau = heures.filter((h) => h <= heure.slice(0, 5)).at(-1);
  if (!creneau) return false;
  const repere = `${jour} ${creneau}`;
  const [dernier] = await db.query("SELECT valeur FROM etat WHERE cle = 'rappel'");
  if (dernier && dernier.valeur >= repere) return false;
  const lundiMatin = creneau === heures[0] && new Date(`${jour}T00:00:00Z`).getUTCDay() === 1;
  const messages = [resume(await brain.tasks(), jour), lundiMatin ? pointProjets(await brain.projects()) : null].filter((m) => m !== null);
  for (const m of messages) await notifier(m.titre, m.texte);
  await db.query("INSERT INTO etat (cle, valeur) VALUES ('rappel', $1) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur", [repere]);
  return messages.length > 0;
}

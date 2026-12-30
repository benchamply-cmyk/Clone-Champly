import { BrainError } from "./erreurs.js";
import { norm } from "./projets.js";
import type { Referentiel } from "./referentiel.js";

/*
 * « /t appeler Léa demain » devient « Tâche : appeler Léa demain », puis suit le chemin normal.
 * Les raccourcis sont écrits dans des documents, pas ici : referentiel/commandes.md, et « Mes raccourcis » dans le dossier de Ben.
 */
export interface Raccourci { nom: string; suite: boolean; phrase: string }

/** Lignes « | `/t …` | `Tâche : …` | ». Les trois points marquent la place de ce que Ben écrit après. */
export function lireRaccourcis(contenu: string): Raccourci[] {
  // Un exemple dans un bloc de code n'est pas un raccourci.
  return [...contenu.replace(/^\s*```[\s\S]*?^\s*```/gm, "").matchAll(/^\|\s*`\/([\p{L}\p{N}-]+)(\s+(?:…|\.\.\.))?`\s*\|\s*`([^`]+)`\s*\|/gmu)].map(([, nom, suite, phrase]) => ({
    nom: norm(nom),
    suite: Boolean(suite),
    phrase: phrase.replace("...", "…"),
  }));
}

async function tous(ref: Referentiel): Promise<Raccourci[]> {
  const docs = await ref.liste();
  const siens = docs.find((d) => d.chemin.startsWith("documents/") && norm(d.titre) === "mes raccourcis" && !d.erreur && !d.remplace_par);
  const lus = await Promise.all([siens?.chemin, "fourni/commandes.md"].filter((c) => c !== undefined).map(async (c) => lireRaccourcis((await ref.lire(c)).contenu)));
  // Les siens d'abord : à nom égal, c'est le choix de Ben qui compte.
  return lus.flat().filter((r, i, liste) => liste.findIndex((x) => x.nom === r.nom && x.suite === r.suite) === i);
}

const ecrit = (r: Raccourci) => `/${r.nom}${r.suite ? " …" : ""}`;

/** Rend la phrase à exécuter, ou la liste des raccourcis pour « / » seul. Tout autre message ressort inchangé. */
export async function deplier(message: string, ref?: Referentiel): Promise<{ phrase: string } | { liste: string }> {
  const m = message.match(/^\s*\/([\p{L}\p{N}-]*)(?:\s+([\s\S]*\S))?\s*$/u);
  if (!m || !ref) return { phrase: message };
  const raccourcis = await tous(ref);
  if (!m[1]) return { liste: ["Tes raccourcis :", ...raccourcis.map((r) => `• ${ecrit(r)} : ${r.phrase}`)].join("\n") };
  const memes = raccourcis.filter((r) => r.nom === norm(m[1]));
  if (!memes.length) throw new BrainError(`Je ne connais pas le raccourci « /${m[1]} ». Écris « / » pour voir la liste.`, 404);
  const r = memes.find((x) => x.suite === Boolean(m[2]));
  if (!r) throw new BrainError(m[2] ? `« ${ecrit(memes[0])} » s'écrit seul, sans rien après.` : `Il manque la suite : ${ecrit(memes[0])}`);
  // Une fonction, pour qu'un « $& » dans le texte de Ben reste tel quel.
  return { phrase: r.phrase.replace("…", () => m[2] ?? "") };
}

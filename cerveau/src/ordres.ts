import type { NewMemory, TaskInput } from "./brain.js";

// Les phrases que BenLeClone exécute telles quelles, sans modèle de langage.

/** « Retiens que… », « Retiens cette décision : … » : exécuté tel quel, sans passer par le modèle. */
export function ordreDirect(texte: string) {
  const m = texte.match(/^\s*retiens(?:\s+(?:bien\s+)?(?:que\s+|qu['’]\s*)|(?:\s+(?:cette|ce|ma|mon|la|le))?(?:\s+(décision|préférence|fait|procédure|note))?\s*:\s*)(\S[\s\S]*)$/i);
  if (!m) return null;
  const contenu = m[2].trim();
  return { type: (m[1]?.toLowerCase() ?? "note") as NewMemory["type"], contenu: contenu[0].toUpperCase() + contenu.slice(1) };
}

/** « Annule », « Annule la dernière action » : rien d'autre, pour ne pas confondre avec une phrase. */
export const ordreAnnuler = (texte: string) => /^\s*annuler?(?:\s+(?:ça|cela|(?:la|ma)\s+dernière\s+action))?[\s.!]*$/i.test(texte);

/** « Prochain pas de Flemme : appeler Léa. » */
export function ordrePas(texte: string) {
  const m = texte.match(/^\s*prochain\s+pas\s+(?:(?:de\s+la|de|du|pour|sur)\s+|d['’]\s*)?(?:projet\s+)?([^:\n]+?)\s*:\s*(\S[\s\S]*)$/i);
  return m && { projet: m[1], pas: m[2].trim() };
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** « Tâche : appeler Léa pour demain » : compris sans modèle. `aujourdhui` au format AAAA-MM-JJ. */
export function ordreTache(texte: string, aujourdhui: string): TaskInput | null {
  const m = texte.match(/^\s*(?:(?:ajoute|crée|note|nouvelle)\s+)?(?:une\s+)?t[âa]che\s*:\s*(\S[\s\S]*)$/i);
  if (!m) return null;
  const titre = m[1].trim().replace(/[.\s]+$/, "");
  const q = titre.match(/^(.*?\S)[\s,]+(?:(?:pour|avant|d'ici)\s+(?:le\s+)?)?(aujourd['’]hui|après-demain|demain|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi|(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?|\d{4}-\d{2}-\d{2})$/i);
  if (!q) return { titre };
  const base = new Date(`${aujourdhui}T00:00:00Z`);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const plus = (n: number) => iso(new Date(base.getTime() + n * 86_400_000));
  const mot = q[2].toLowerCase().replace("’", "'");
  let echeance: string;
  if (mot === "aujourd'hui") echeance = plus(0);
  else if (mot === "demain") echeance = plus(1);
  else if (mot === "après-demain") echeance = plus(2);
  else if (JOURS.includes(mot)) echeance = plus((JOURS.indexOf(mot) - base.getUTCDay() + 7) % 7 || 7);
  else if (q[3]) {
    const [j, mois] = [q[3].padStart(2, "0"), q[4].padStart(2, "0")];
    echeance = `${q[5] ?? base.getUTCFullYear()}-${mois}-${j}`;
    if (!q[5] && echeance < aujourdhui) echeance = `${base.getUTCFullYear() + 1}-${mois}-${j}`; // déjà passé : l'an prochain
  } else echeance = mot;
  // 31/02 ou 45/13 : on garde le texte entier plutôt qu'inventer une date.
  const d = new Date(`${echeance}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || iso(d) !== echeance ? { titre } : { titre: q[1], echeance };
}

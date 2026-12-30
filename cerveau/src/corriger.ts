import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BrainError } from "./erreurs.js";
import { ecrireNeuf, frDate, versionDe } from "./fichiers.js";

/** Fautes sans ambiguïté : le mot de gauche n'existe pas en français. Ce n'est pas un correcteur d'orthographe complet. */
const MOTS = new Map(Object.entries({
  acceuil: "accueil", acceuillir: "accueillir", addresse: "adresse", ammélioration: "amélioration", apperçu: "aperçu", appeller: "appeler", biensur: "bien sûr", cauchemard: "cauchemar",
  définitivment: "définitivement", dévelloper: "développer", dévellopement: "développement", developpement: "développement", language: "langage", malgrés: "malgré", parmis: "parmi", professionel: "professionnel",
  professionelle: "professionnelle", quelquechose: "quelque chose", rythmne: "rythme", bibliotheque: "bibliothèque", necessaire: "nécessaire", interressant: "intéressant", événnement: "événement",
}));

export interface Correction { texte: string; changements: string[] }

/** Corrige la forme, jamais le fond. Le code, les liens et les tableaux gardent leur mise en page. */
export function corrigerTexte(texte: string): Correction {
  const compte = new Map<string, number>();
  const noter = (quoi: string) => compte.set(quoi, (compte.get(quoi) ?? 0) + 1);
  const francais = (texte.match(/(?<!\p{L})(le|la|les|des|est|et|pour|une|dans)(?!\p{L})/giu) ?? []).length > (texte.match(/\b(the|and|of|is|to|for|with)\b/gi) ?? []).length * 2;
  const retouche = (s: string) => {
    let t = s.replace(/(?<=\S) {2,}(?=\S)/g, () => (noter("espaces en trop"), " "));
    if (!francais) return t;
    t = t.replace(/(?<=[\p{L}\p{N})»*]) ?([;!?])(?=\s|$|\*)/gu, (m, p) => (m === `\u00a0${p}` ? m : (noter("espace avant « ; ! ? : »"), `\u00a0${p}`)));
    t = t.replace(/(?<=[\p{L}\p{N})»*]) ?:(?=\s|$)/gu, () => (noter("espace avant « ; ! ? : »"), "\u00a0:"));
    t = t.replace(/« ?(?=\S)/g, (m) => (m === "«\u00a0" ? m : (noter("espace dans les guillemets"), "«\u00a0"))).replace(/(?<=[^\s\u00a0]) ?»/g, () => (noter("espace dans les guillemets"), "\u00a0»"));
    t = t.replace(/\.{3}(?!\.)/g, () => (noter("points de suspension"), "…"));
    t = t.replace(/(?<!\p{L})(le|la|les|un|une|des|du|et|à|que|pour|dans|sur|avec) \1(?!\p{L})/giu, (_m, mot) => (noter("mot répété"), mot));
    return t.replace(/\p{L}+/gu, (mot) => {
      const bon = MOTS.get(mot.toLowerCase());
      if (!bon) return mot;
      noter(`« ${mot.toLowerCase()} » → « ${bon} »`);
      return mot[0] === mot[0].toUpperCase() ? bon[0].toUpperCase() + bon.slice(1) : bon;
    });
  };
  let code = false;
  const lignes = texte.replace(/\r\n/g, "\n").split("\n").map((l) => {
    if (/^\s*(```|~~~)/.test(l)) {
      code = !code;
      return l;
    }
    if (code || /^( {4}|\t)/.test(l) || /^\s*\|[\s:|-]+\|?\s*$/.test(l)) return l;
    const finale = l.replace(/[ \t]+$/, (m) => (m === "  " ? m : (noter("espaces en fin de ligne"), "")));
    // On ne touche ni au code, ni aux adresses.
    return finale.split(/(`[^`]*`|\]\([^)]*\)|https?:\/\/\S+)/).map((bout, i) => (i % 2 ? bout : retouche(bout))).join("");
  });
  const sortie = lignes.join("\n").replace(/\n{4,}/g, () => (noter("lignes vides en trop"), "\n\n\n"));
  return { texte: sortie, changements: [...compte].map(([quoi, n]) => `${quoi}${n > 1 ? ` (${n})` : ""}`) };
}

/** Passe le document à la version suivante : titre, bloc de tête et historique, s'ils existent. */
export function monterVersion(texte: string, avant: string, apres: string, jour: string, raison: string): string {
  const v = avant.replace(".", "\\.");
  let t = texte.replace(new RegExp(`^(# .*— v)${v}(?=\\s|$)`, "m"), `$1${apres}`);
  t = t.replace(new RegExp(`^\\| \\*\\*${v}\\*\\* \\| [^|]*\\|`, "m"), `| **${apres}** | ${frDate(jour)} |`);
  const ligne = `| ${apres} | ${frDate(jour)} | ${raison.replaceAll("|", "/")} |`;
  const table = /(^#+ Historique\s*\n\s*\|[^\n]*\n\s*\|[-:| ]+\|?[ \t]*\n)/m;
  // Une fonction : un « $ » dans la raison reste tel quel.
  return table.test(t) ? t.replace(table, (m) => `${m}${ligne}\n`) : `${t.trimEnd()}\n\n## Historique\n\n| Version | Date | Changements |\n|---|---|---|\n${ligne}\n`;
}

/** Écrit la version corrigée à côté de l'original, qui n'est jamais modifié. */
export async function corrigerFichier(dossier: string, chemin: string, jour: string, remplacer?: { quoi: string; par: string }) {
  if (!dossier || !chemin.startsWith("documents/")) throw new BrainError("Je ne corrige que les fichiers de ton dossier documents.");
  if (chemin.startsWith("documents/chats/")) throw new BrainError("Un chat est une trace : je ne le corrige pas.");
  if (!/\.(md|txt)$/i.test(chemin)) throw new BrainError("Je ne sais corriger que les fichiers .md et .txt.");
  const fichier = join(dossier, chemin.slice("documents/".length));
  const original = (await readFile(fichier, "utf8")).replace(/^\uFEFF/, "");
  let c: Correction;
  if (remplacer) {
    const n = original.split(remplacer.quoi).length - 1;
    if (!n) throw new BrainError(`« ${remplacer.quoi} » n'est pas dans ce document.`, 404);
    c = { texte: original.replaceAll(remplacer.quoi, () => remplacer.par), changements: [`« ${remplacer.quoi} » remplacé par « ${remplacer.par} » (${n})`] };
  } else c = corrigerTexte(original);
  if (!c.changements.length) return null;
  const { majeure, mineure } = versionDe(chemin);
  const [avant, apres] = [`${majeure}.${mineure}`, `${majeure}.${mineure + 1}`];
  const nouveau = chemin.includes(` — v${avant}`) ? chemin.replace(` — v${avant}`, ` — v${apres}`) : chemin.replace(/(\.\w+)$/, ` — v${apres}$1`);
  const texte = /\.md$/i.test(chemin) ? monterVersion(c.texte, avant, apres, jour, `${remplacer ? "Modification" : "Corrections de forme"} : ${c.changements.join(", ")}`) : c.texte;
  await ecrireNeuf(join(dirname(fichier), nouveau.split("/").at(-1)!), texte);
  return { chemin: nouveau, version: apres, changements: c.changements };
}

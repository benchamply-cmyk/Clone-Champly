import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BrainError } from "./erreurs.js";
import { frDate, nomSur } from "./fichiers.js";
import { findSecret } from "./secrets.js";

/*
 * Les chats lus en entier. Chacun est un fichier texte dans documents/chats : Ben peut l'ouvrir, le déplacer ou l'effacer,
 * et il part dans la sauvegarde chiffrée avec le reste.
 */
export interface Chat { titre: string; date?: string; url?: string; resume?: string; messages: { qui: string; texte: string }[] }

/** Un secret collé dans un chat ne doit pas être recopié : sa ligne est masquée. */
const masquer = (texte: string) => texte.split("\n").map((l) => (findSecret(l) ? "[ligne masquée : elle ressemble à un secret]" : l)).join("\n");

const marque = (cle: string) => createHash("sha256").update(cle).digest("hex").slice(0, 8);

/** Ben efface le souvenir d'un chat : sa copie complète part avec. */
export async function retirerChat(dossier: string, url: string) {
  const sous = join(dossier, "chats");
  for (const f of await readdir(sous).catch(() => [])) if (f.endsWith(`(${marque(url)}).md`)) await rm(join(sous, f));
}

/** Un chat repris plus long remplace sa copie ; plus court ou identique, on garde ce qu'on a. */
export async function garderChat(dossier: string, c: Chat): Promise<"ajouté" | "mis à jour" | "déjà là"> {
  if (!dossier) throw new BrainError("Aucun dossier documents n'est réglé sur cette installation.", 503);
  const sous = join(dossier, "chats");
  await mkdir(sous, { recursive: true, mode: 0o700 });
  const id = marque(c.url ?? `${c.titre}\n${c.messages[0]?.texte.slice(0, 500)}`);
  const texte = masquer(
    [
      `# ${c.titre.replace(/\s+/g, " ").trim() || "Sans titre"}`,
      `Chat${c.date ? ` du ${frDate(c.date)}` : ""}, ${c.messages.length} message(s).${c.url ? ` Source : ${c.url}` : ""}`,
      ...(c.resume ? ["## Résumé", c.resume.replace(/^#+ (.+)$/gm, "**$1**")] : []),
      "## Échange",
      ...c.messages.flatMap((m) => [`### ${m.qui}`, m.texte.trim()]),
    ].join("\n\n"),
  ) + "\n";
  if (findSecret(texte)) throw new BrainError("Ce chat contient un secret que je ne sais pas masquer.", 422);
  const ancien = (await readdir(sous)).find((f) => f.endsWith(`(${id}).md`));
  if (ancien && (await readFile(join(sous, ancien), "utf8")).length >= texte.length) return "déjà là";
  const fichier = join(sous, ancien ?? `${c.date?.slice(0, 10) ?? "sans date"} ${nomSur(c.titre).slice(0, 70).trim()} (${id}).md`);
  await writeFile(`${fichier}.tmp`, texte, { mode: 0o600 });
  await rename(`${fichier}.tmp`, fichier);
  return ancien ? "mis à jour" : "ajouté";
}

const propre = (l: string) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "").replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
const DECISION = /(?<!\p{L})(go merge|décision|décidé|valid[ée]e?s?|on (?:garde|part sur|prend|abandonne|arrête)|je (?:choisis|prends|garde|décide)|ok pour|finalement|on fait)(?!\p{L})/iu;
const A_FAIRE = /(reste(?:nt)? à faire|à faire|prochaines? (?:étapes?|actions?)|(?:décisions?|actions?|points?) en attente|il te reste|à toi de|todo|next steps?)/i;

/** Ce qu'on peut tirer d'un chat sans IA : ce que Ben a tranché, et les listes « à faire » de la fin. Des pistes, pas une vérité. */
export function analyser(contenu: string) {
  const [tete, echange = ""] = contenu.split(/^## Échange$/m);
  const messages = [...echange.matchAll(/^### (.+)\n\n([\s\S]*?)(?=\n\n### (?:Ben|Claude|Page)\n|(?![\s\S]))/gm)].map((m) => ({ qui: m[1], texte: m[2].trim() }));
  const deBen = messages.filter((m) => m.qui === "Ben");
  const uniques = (l: string[]) => [...new Map(l.map((x) => [x.toLowerCase(), x])).values()];
  // Un long message est surtout du texte collé : les choix de Ben tiennent en peu de mots.
  const decisions = deBen.filter((m) => m.texte.length < 800).flatMap((m) => m.texte.split(/\n+|(?<=[.!])\s+/)).filter((l) => !/^\s*(#|✔|✓|>|\[)/.test(l)).map(propre).filter((l) => l.length > 3 && l.length < 250 && !/\?\s*$/.test(l) && DECISION.test(l));
  const aFaire: string[] = [];
  for (const m of messages.filter((x) => x.qui !== "Ben").slice(-3)) {
    let dedans = false;
    for (const l of m.texte.split("\n")) {
      const puce = /^\s*(?:[-*•]|\d+[.)])\s+/.test(l);
      if (/^\s*[-*]\s+\[ \]\s/.test(l) || (dedans && puce && !/^\s{2,}/.test(l))) aFaire.push(propre(l));
      else if (!puce && l.trim()) dedans = A_FAIRE.test(l) && l.length < 120;
    }
  }
  return {
    resume: tete.split(/^## Résumé$/m)[1]?.trim() ?? "",
    messages: messages.length,
    demande: propre(deBen[0]?.texte ?? "").slice(0, 400),
    fin: propre(deBen.at(-1)?.texte ?? "").slice(0, 300),
    decisions: uniques(decisions).slice(-10),
    aFaire: uniques(aFaire.filter((x) => x.length > 5).map((x) => x.slice(0, 300))).slice(-10),
  };
}

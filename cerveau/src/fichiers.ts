import { mkdir, open, readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { BrainError } from "./erreurs.js";

/*
 * Les fichiers que BenLeClone écrit dans le dossier de Ben. Règle unique : il ajoute, il ne remplace jamais.
 * Une correction ou une mise à jour est toujours un nouveau fichier, avec un numéro de version au-dessus.
 */
const VERSION = / — v(\d+)\.(\d+)(?= |\.|$)/;

/** « a/FLE — Plan — v1.10 — INT.md » : même clé que la v1.2, version comparable. Sans numéro, c'est la 1.0. */
export function versionDe(chemin: string) {
  const m = basename(chemin).match(VERSION);
  return { cle: chemin.replace(VERSION, "").replace(/ — (INT|EXT)(?=\.\w+$)/, ""), majeure: Number(m?.[1] ?? 1), mineure: Number(m?.[2] ?? 0) };
}
export const plusRecent = (a: string, b: string) => {
  const [x, y] = [versionDe(a), versionDe(b)];
  return x.majeure - y.majeure || x.mineure - y.mineure || Number(VERSION.test(a)) - Number(VERSION.test(b));
};

export const nomSur = (s: string) => s.normalize("NFC").replace(/[\\/:*?"<>|#\p{Cc}]+/gu, " ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 100).trim() || "Sans titre";
export const frDate = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
/** Une case de tableau tient sur une ligne et ne casse pas les colonnes. */
export const cellule = (x: unknown) => String(x ?? "").replace(/\s+/g, " ").replaceAll("|", "/").trim();
export const tableau = (tete: string[], lignes: unknown[][]) => [`| ${tete.join(" | ")} |`, `|${tete.map(() => "---").join("|")}|`, ...lignes.map((l) => `| ${l.map(cellule).join(" | ")} |`)].join("\n");

/** Écrit un fichier qui n'existe pas encore. */
export async function ecrireNeuf(fichier: string, contenu: string) {
  const h = await open(fichier, "wx", 0o600).catch((err) => {
    throw err.code === "EEXIST" ? new BrainError("Ce fichier existe déjà : je ne le remplace pas.", 409) : err;
  });
  try {
    await h.writeFile(contenu);
  } finally {
    await h.close();
  }
}

export interface Document { code: string; titre: string; concerne: string; corps: string; changement: string }

/** Range un document produit : « CODE — Titre — vX.Y — INT.md », avec son bloc de version et son historique. */
export async function ecrireDocument(dossier: string, d: Document, aujourdhui: string): Promise<{ chemin: string; version: string }> {
  if (!dossier) throw new BrainError("Aucun dossier documents n'est réglé sur cette installation.", 503);
  const sous = join(dossier, "crees");
  await mkdir(sous, { recursive: true, mode: 0o700 });
  const debut = `${nomSur(d.code)} — ${nomSur(d.titre)}`;
  const cle = versionDe(`${debut}.md`).cle.toLowerCase();
  const avant = (await readdir(sous)).map((f) => f.normalize("NFC")).filter((f) => versionDe(f).cle.toLowerCase() === cle).sort(plusRecent).at(-1);
  const v = avant && versionDe(avant);
  const version = v ? `${v.majeure}.${v.mineure + 1}` : "1.0";
  const passe = avant ? ((await readFile(join(sous, avant), "utf8")).split(/^## Historique$/m).at(-1)!.match(/^\| \d+\.\d+ \|.*$/gm) ?? []) : [];
  const nom = `${debut} — v${version} — INT.md`;
  await ecrireNeuf(
    join(sous, nom),
    [
      `# ${cellule(d.code)} — ${cellule(d.titre)} — v${version} — INT`,
      tableau(["Version", "Date", "Concerne"], [[`**${version}**`, frDate(aujourdhui), d.concerne]]),
      d.corps.trim().replace(/[ \t]+$/gm, ""),
      "## Historique",
      [tableau(["Version", "Date", "Changements"], [[version, frDate(aujourdhui), v ? d.changement : "Première version"]]), ...passe].join("\n"),
    ].join("\n\n") + "\n",
  );
  return { chemin: `documents/crees/${nom}`, version };
}

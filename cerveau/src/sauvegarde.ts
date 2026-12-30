import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { exporter, importer } from "./copie.js";
import { embarquee, migrate, type Db } from "./db.js";
import { BrainError } from "./erreurs.js";

/*
 * Sauvegarde hors du Mac : la mémoire et le dossier documents, chiffrés AVANT d'être écrits sur un disque externe
 * ou dans le dossier de Google Drive. BenLeClone ne se connecte pas à Google : c'est l'app Drive qui envoie le fichier.
 *
 * Fichier : marque, empreinte du code, nonce | AES-256-GCM(gzip(contenu)) | sceau.
 * Contenu : suite de [longueur][en-tête JSON][octets], terminée par une longueur nulle.
 */
const MARQUE = Buffer.from("BLCS1\n");
const ENTETE = MARQUE.length + 8 + 12;
const SCEAU = 16;
const GARDEES = 14;
const SOUS_DOSSIER = "BenLeClone";
const NOM = /^benleclone-\d{4}-\d\d-\d\d\.blcs$/;
const MEMOIRE = "memoire.json";
const JOUR = 86_400_000;

// Sans I, L, O ni U : un code recopié à la main reste lisible.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export function ecrireCode(cle: Buffer): string {
  let bits = "";
  for (const o of cle) bits += o.toString(2).padStart(8, "0");
  const lettres = bits.match(/.{1,5}/g)!.map((b) => ALPHABET[parseInt(b.padEnd(5, "0"), 2)]).join("");
  return `BLCS-${lettres.match(/.{4}/g)!.join("-")}`;
}
export function lireCode(texte: string): Buffer {
  const lettres = texte.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^BLCS/, "").replaceAll("O", "0").replace(/[IL]/g, "1");
  if (!new RegExp(`^[${ALPHABET}]{52}$`).test(lettres)) throw new BrainError("Ce n'est pas un code de secours complet : il commence par BLCS, suivi de 13 groupes de 4 caractères.");
  const bits = [...lettres].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from(bits.slice(0, 256).match(/.{8}/g)!.map((b) => parseInt(b, 2)));
}
/** Permet de dire « mauvais code » plutôt que « fichier abîmé ». La clé fait 256 bits au hasard : son empreinte n'aide pas à la trouver. */
const empreinte = (cle: Buffer) => createHash("sha256").update("benleclone-sauvegarde").update(cle).digest().subarray(0, 8);

async function* fichiers(dossier: string): AsyncGenerator<string> {
  for (const e of await readdir(dossier, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    if (e.isDirectory()) yield* fichiers(join(dossier, e.name));
    else if (e.isFile()) yield join(dossier, e.name);
  }
}

function* entete(chemin: string, taille: number) {
  const texte = Buffer.from(JSON.stringify({ chemin, taille }));
  const longueur = Buffer.alloc(4);
  longueur.writeUInt32BE(texte.length);
  yield longueur;
  yield texte;
}

async function* contenu(db: Db, documents: string): AsyncGenerator<Buffer> {
  const memoire = Buffer.from(JSON.stringify(await exporter(db)));
  yield* entete(MEMOIRE, memoire.length);
  yield memoire;
  if (documents && (await stat(documents).catch(() => null))?.isDirectory())
    for await (const f of fichiers(documents)) {
      const h = await open(f, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null);
      if (!h) continue; // effacé ou illisible entre-temps
      try {
        const { size } = await h.stat();
        yield* entete(`documents/${relative(documents, f).split(sep).join("/")}`, size);
        let lus = 0;
        if (size) for await (const bloc of h.createReadStream({ end: size - 1, autoClose: false })) { lus += bloc.length; yield bloc; }
        if (lus !== size) throw new Error(`${basename(f)} a changé pendant la copie.`);
      } finally {
        await h.close();
      }
    }
  yield Buffer.alloc(4);
}

export async function chiffrer(db: Db, documents: string, cle: Buffer, fichier: string) {
  const nonce = randomBytes(12);
  const debut = Buffer.concat([MARQUE, empreinte(cle), nonce]);
  const c = createCipheriv("aes-256-gcm", cle, nonce).setAAD(debut);
  await pipeline(
    Readable.from(contenu(db, documents), { objectMode: false }),
    createGzip(),
    async function* (source: AsyncIterable<Buffer>) {
      yield debut;
      for await (const bloc of source) yield c.update(bloc);
      yield c.final();
      yield c.getAuthTag();
    },
    createWriteStream(fichier, { mode: 0o600, flush: true }),
  );
}

/** Déchiffre vers `sortie`. Se termine sans erreur seulement si le fichier est intact, du premier au dernier octet. */
async function dechiffrer(fichier: string, cle: Buffer, sortie: Writable) {
  const h = await open(fichier).catch((err) => {
    throw new BrainError(expliquer(err));
  });
  let taille: number;
  const debut = Buffer.alloc(ENTETE);
  const sceau = Buffer.alloc(SCEAU);
  try {
    taille = (await h.stat()).size;
    if (taille < ENTETE + SCEAU) throw new BrainError("Ce fichier n'est pas une sauvegarde de Ben Le Clone.");
    await h.read(debut, 0, ENTETE, 0);
    await h.read(sceau, 0, SCEAU, taille - SCEAU);
  } finally {
    await h.close();
  }
  if (!debut.subarray(0, MARQUE.length).equals(MARQUE)) throw new BrainError("Ce fichier n'est pas une sauvegarde de Ben Le Clone.");
  if (!debut.subarray(MARQUE.length, MARQUE.length + 8).equals(empreinte(cle))) throw new BrainError("Ce code n'ouvre pas cette sauvegarde : elle a été faite avec un autre code.");
  const d = createDecipheriv("aes-256-gcm", cle, debut.subarray(-12), { authTagLength: SCEAU }).setAAD(debut).setAuthTag(sceau);
  try {
    if (taille === ENTETE + SCEAU) d.final();
    else await pipeline(createReadStream(fichier, { start: ENTETE, end: taille - SCEAU - 1 }), d, sortie);
  } catch (err) {
    if ((err as { code?: string }).code) throw new BrainError(expliquer(err));
    throw new BrainError("Cette sauvegarde est abîmée ou incomplète. Essaie celle d'un autre jour.");
  }
}
const verifier = (fichier: string, cle: Buffer) => dechiffrer(fichier, cle, new Writable({ write: (_b, _e, fini) => fini() }));

/** Un chemin venu d'une sauvegarde reste toujours dans le dossier où on l'écrit. */
export function cheminSur(chemin: string): string[] {
  const parties = chemin.split("/");
  if (!parties.length || parties.some((p) => !p || p === "." || p === ".." || /[\0\\]/.test(p))) throw new BrainError("Cette sauvegarde contient un chemin interdit.");
  return parties;
}

/** Déchiffre, vérifie, puis seulement extrait, dans un dossier temporaire effacé à la fin. */
async function extraire<T>(fichier: string, cle: Buffer, dans: string, travail: (dossier: string, chemins: string[]) => Promise<T>): Promise<T> {
  await mkdir(dans, { recursive: true, mode: 0o700 });
  const dossier = await mkdtemp(join(dans, ".sauvegarde-"));
  try {
    const clair = join(dossier, "contenu.gz");
    await dechiffrer(fichier, cle, createWriteStream(clair, { mode: 0o600 }));
    const source = createReadStream(clair).pipe(createGunzip())[Symbol.asyncIterator]();
    let tampon: Buffer = Buffer.alloc(0);
    // Au plus `n` octets : les gros fichiers passent par morceaux.
    const lire = async (n: number): Promise<Buffer> => {
      if (!tampon.length) {
        const { done, value } = await source.next();
        if (done) throw new BrainError("Sauvegarde incomplète.");
        tampon = value;
      }
      const bout = tampon.subarray(0, n);
      tampon = tampon.subarray(bout.length);
      return bout;
    };
    const exact = async (n: number) => {
      const morceaux: Buffer[] = [];
      for (let reste = n; reste; ) {
        const b = await lire(reste);
        morceaux.push(b);
        reste -= b.length;
      }
      return Buffer.concat(morceaux);
    };
    const chemins: string[] = [];
    for (;;) {
      const longueur = (await exact(4)).readUInt32BE();
      if (!longueur) break;
      const { chemin, taille } = JSON.parse((await exact(longueur)).toString("utf8"));
      const cible = join(dossier, "fichiers", ...cheminSur(chemin));
      await mkdir(dirname(cible), { recursive: true, mode: 0o700 });
      const h = await open(cible, "wx", 0o600);
      try {
        for (let reste = taille; reste; ) {
          const b = await lire(reste);
          await h.writeFile(b);
          reste -= b.length;
        }
      } finally {
        await h.close();
      }
      chemins.push(chemin);
    }
    return await travail(join(dossier, "fichiers"), chemins);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

/** La seule preuve qu'une sauvegarde est bonne : la recharger vraiment, dans une base jetable. */
export function essayer(fichier: string, cle: Buffer, dans: string) {
  return extraire(fichier, cle, dans, async (dossier, chemins) => {
    const base = await embarquee(join(dossier, "essai"));
    try {
      await migrate(base);
      const bilan = await importer(base, JSON.parse(await readFile(join(dossier, MEMOIRE), "utf8")));
      return { bilan, documents: chemins.length - 1 };
    } finally {
      await base.close();
    }
  });
}

/** Recharge tout sur une installation vide. Un document déjà présent n'est jamais remplacé. */
export function restaurer(fichier: string, cle: Buffer, db: Db, dans: string, documents: string) {
  return extraire(fichier, cle, dans, async (dossier, chemins) => {
    const bilan = await importer(db, JSON.parse(await readFile(join(dossier, MEMOIRE), "utf8")));
    const gardes: string[] = [];
    const siens = chemins.filter((c) => c.startsWith("documents/"));
    if (siens.length && !documents) throw new BrainError("Mémoire rechargée, mais aucun dossier documents n'est réglé (DOCUMENTS_DIR).");
    for (const c of siens) {
      const cible = join(documents, ...cheminSur(c).slice(1));
      await mkdir(dirname(cible), { recursive: true, mode: 0o700 });
      await copyFile(join(dossier, c), cible, constants.COPYFILE_EXCL).catch((err) => {
        if (err.code !== "EEXIST") throw err;
        gardes.push(c);
      });
    }
    return { bilan, documents: siens.length - gardes.length, gardes };
  });
}

function expliquer(err: unknown): string {
  const code = (err as { code?: string }).code;
  if (code === "EPERM" || code === "EACCES") return "macOS refuse l'accès à ce dossier : voir « Sauvegarde refusée » dans l'aide";
  if (code === "ENOSPC" || code === "EDQUOT") return "plus de place sur la destination";
  if (code === "EROFS") return "ce disque est en lecture seule : son format n'est sans doute pas compatible Mac";
  if (code === "ENOENT") return "fichier ou dossier introuvable";
  return err instanceof Error ? err.message : String(err);
}

/** Le dossier que l'app Google Drive synchronise. BenLeClone n'y met que des fichiers déjà chiffrés. */
export async function dossierDrive(racine = join(homedir(), "Library/CloudStorage")): Promise<string> {
  const comptes = (await readdir(racine).catch((err) => {
    if (err.code === "ENOENT") return [] as string[];
    throw new BrainError(expliquer(err));
  })).filter((d) => d.startsWith("GoogleDrive"));
  const trouves: string[] = [];
  for (const c of comptes)
    for (const nom of ["Mon Drive", "My Drive"]) if ((await stat(join(racine, c, nom)).catch(() => null))?.isDirectory()) trouves.push(join(racine, c, nom));
  if (!trouves.length) throw new BrainError("Dossier Google Drive introuvable. Installe l'app « Google Drive pour ordinateur », connecte-toi, puis relance. Sinon, donne le chemin du dossier.");
  if (trouves.length > 1) throw new BrainError(`Plusieurs comptes Google Drive. Relance avec le chemin voulu, entre guillemets :\n  ${trouves.join("\n  ")}`);
  return trouves[0];
}

interface Destination { dossier: string; depuis: string; reussie?: string; erreur?: string }
interface Reglage { code: string; destinations: Destination[] }
export interface Resultat { nom: string; etat: "faite" | "déjà faite" | "absente" | "échec"; detail?: string }

const estDrive = (d: string) => d.includes("/CloudStorage/GoogleDrive");
export const nomDestination = (d: string) => (estDrive(d) ? "Google Drive" : d.startsWith("/Volumes/") ? `disque ${d.split("/")[2]}` : d);

export class Sauvegardes {
  private readonly fichier: string;
  private enCours: Promise<unknown> = Promise.resolve();
  constructor(private readonly db: Db, private readonly donnees: string, private readonly documents: string, private readonly timezone = "Europe/Paris") {
    this.fichier = join(donnees, "sauvegarde.json");
  }

  private async lire(): Promise<Reglage | null> {
    const texte = await readFile(this.fichier, "utf8").catch((err) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    return texte && JSON.parse(texte);
  }
  // Hors de la base : le code ne part donc ni dans les copies, ni dans les sauvegardes qu'il ouvre.
  private async ecrire(r: Reglage) {
    await writeFile(`${this.fichier}.tmp`, JSON.stringify(r, null, 2), { mode: 0o600 });
    await rename(`${this.fichier}.tmp`, this.fichier);
  }

  async code(): Promise<string | null> {
    return (await this.lire())?.code ?? null;
  }
  /** Après une restauration : la nouvelle installation continue avec le même code. */
  async adopter(cle: Buffer) {
    if (!(await this.lire())) await this.ecrire({ code: ecrireCode(cle), destinations: [] });
  }

  /** `nouveau` : le code vient d'être créé, il faut le ranger. */
  async ajouter(chemin: string): Promise<{ dossier: string; nouveau: boolean }> {
    const dossier = resolve(chemin);
    if (!(await disponible(dossier))) throw new BrainError(`Dossier introuvable, ou disque non branché : ${dossier}`);
    const chezLui = resolve(this.donnees, "..");
    if (dossier === chezLui || dossier.startsWith(chezLui + sep)) throw new BrainError("Choisis un dossier hors de Ben Le Clone : une copie au même endroit ne protège de rien.");
    const avant = await this.lire();
    const r = avant ?? { code: ecrireCode(randomBytes(32)), destinations: [] };
    if (!r.destinations.some((d) => d.dossier === dossier)) r.destinations.push({ dossier, depuis: new Date().toISOString() });
    await this.ecrire(r);
    return { dossier, nouveau: !avant };
  }

  async oublier(chemin: string): Promise<string> {
    const r = await this.lire();
    const d = r?.destinations.find((x) => x.dossier === resolve(chemin) || nomDestination(x.dossier).toLowerCase() === chemin.toLowerCase() || (chemin.toLowerCase() === "drive" && estDrive(x.dossier)));
    if (!r || !d) throw new BrainError(`Destination inconnue. Actuelles : ${r?.destinations.map((x) => x.dossier).join(", ") || "aucune"}`);
    await this.ecrire({ ...r, destinations: r.destinations.filter((x) => x !== d) });
    return d.dossier;
  }

  /** Une copie par jour et par destination, dès qu'elle est là. `forcer` refait celle du jour. */
  passer(forcer = false, maintenant = new Date()): Promise<Resultat[]> {
    const travail = this.enCours.then(() => this.copier(forcer, maintenant));
    this.enCours = travail.catch(() => {});
    return travail;
  }

  private async copier(forcer: boolean, maintenant: Date): Promise<Resultat[]> {
    const r = await this.lire();
    if (!r) return [];
    const jour = maintenant.toLocaleDateString("sv-SE", { timeZone: this.timezone });
    const resultats: Resultat[] = [];
    for (const d of r.destinations) {
      const nom = nomDestination(d.dossier);
      try {
        if (!(await disponible(d.dossier))) {
          resultats.push({ nom, etat: "absente" });
          continue;
        }
        const dossier = join(d.dossier, SOUS_DOSSIER);
        const fichier = join(dossier, `benleclone-${jour}.blcs`);
        if (!forcer && !d.erreur && (await stat(fichier).catch(() => null))) {
          resultats.push({ nom, etat: "déjà faite" });
          continue;
        }
        await mkdir(dossier, { recursive: true });
        const provisoire = `${fichier}.tmp`;
        const cle = lireCode(r.code);
        try {
          await chiffrer(this.db, this.documents, cle, provisoire);
          await verifier(provisoire, cle); // relue en entier avant de remplacer quoi que ce soit
          await rename(provisoire, fichier);
        } finally {
          await rm(provisoire, { force: true }).catch(() => {});
        }
        const copies = (await readdir(dossier)).filter((f) => NOM.test(f)).sort();
        for (const f of copies.slice(0, -GARDEES)) await rm(join(dossier, f));
        d.reussie = maintenant.toISOString();
        delete d.erreur;
        resultats.push({ nom, etat: "faite", detail: fichier });
      } catch (err) {
        d.erreur = expliquer(err);
        resultats.push({ nom, etat: "échec", detail: d.erreur });
      }
    }
    if (resultats.some((x) => x.etat === "faite" || x.etat === "échec")) await this.ecrire(r);
    return resultats;
  }

  /** Une sauvegarde qui s'arrête sans bruit est pire que pas de sauvegarde : on le dit. */
  async alertes(maintenant = new Date()): Promise<string[]> {
    return ((await this.lire())?.destinations ?? []).flatMap((d) => {
      const nom = nomDestination(d.dossier);
      if (d.erreur) return [`${nom} : ${d.erreur}`];
      const jours = Math.floor((maintenant.getTime() - Date.parse(d.reussie ?? d.depuis)) / JOUR);
      // Un disque externe n'est pas toujours branché ; Drive devrait l'être tous les jours.
      return jours >= (estDrive(d.dossier) ? 3 : 14) ? [`${nom} : pas de copie depuis ${jours} jours`] : [];
    });
  }

  /** La copie la plus récente parmi les destinations présentes. */
  async plusRecente(): Promise<string | null> {
    const trouvees: string[] = [];
    for (const d of (await this.lire())?.destinations ?? []) {
      if (!(await disponible(d.dossier).catch(() => false))) continue;
      const dossier = join(d.dossier, SOUS_DOSSIER);
      trouvees.push(...(await readdir(dossier).catch(() => [])).filter((f) => NOM.test(f)).map((f) => join(dossier, f)));
    }
    return trouvees.sort((a, b) => basename(a).localeCompare(basename(b))).at(-1) ?? null;
  }
}

/** Un disque débranché peut laisser un dossier vide à son nom : y écrire remplirait le Mac en croyant sauvegarder. */
export async function disponible(dossier: string): Promise<boolean> {
  const present = async (d: string) =>
    stat(d).catch((err) => {
      if (["ENOENT", "ENOTDIR", "ENXIO", "EIO"].includes(err.code)) return null;
      throw err;
    });
  const s = await present(dossier);
  if (!s?.isDirectory()) return false;
  if (!dossier.startsWith("/Volumes/")) return true;
  return s.dev !== (await present("/Volumes"))?.dev;
}

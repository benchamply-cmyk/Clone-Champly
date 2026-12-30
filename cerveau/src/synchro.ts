import { execFileSync, spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { toBuffer } from "qrcode";
import { z } from "zod";
import { BrainError, STATUTS_PROJET, STATUTS_TACHE, TYPES, type Brain } from "./brain.js";
import type { Db } from "./db.js";
import { schemas } from "./schemas.js";

export const PORT_SYNCHRO = 8788;

/*
 * Le téléphone parle au Mac sur le Wi-Fi, donc sur un réseau que d'autres peuvent écouter.
 * Tout le contenu est chiffré (AES-256-GCM) avec une clé échangée une seule fois, par QR code.
 * Savoir chiffrer avec cette clé EST l'authentification ; la réponse est liée à la demande précise.
 */
export function sceller(clair: string, cle: Buffer, contexte: string): string {
  const nonce = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle, nonce).setAAD(Buffer.from(contexte));
  return Buffer.concat([nonce, c.update(clair, "utf8"), c.final(), c.getAuthTag()]).toString("base64");
}
export function ouvrir(boite: string, cle: Buffer, contexte: string): string {
  const b = Buffer.from(boite, "base64");
  if (b.length < 28) throw new Error("boîte trop courte");
  const d = createDecipheriv("aes-256-gcm", cle, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(contexte)).setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString("utf8");
}
export const contexteDemande = (id: string) => `benleclone-1:demande:${id}`;
export const contexteReponse = (id: string, demande: string) => `benleclone-1:reponse:${id}:${createHash("sha256").update(demande).digest("hex")}`;

/** L'adresse du Mac sur le réseau local, stable même quand son adresse IP change. */
export function adresseLocale(): string {
  let nom = hostname().split(".")[0];
  if (process.platform === "darwin") nom = execFileSync("/usr/sbin/scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim();
  return `http://${nom.toLowerCase()}.local:${PORT_SYNCHRO}`;
}

/** Crée l'accès d'un iPhone et renvoie le lien à afficher en QR code. Tant que l'iPhone ne s'est jamais présenté, redonne le même. */
export async function lierIphone(db: Db, nom: string, adresse: string): Promise<string> {
  const lien = (id: string, cle: Buffer) => `benleclone://lier?${new URLSearchParams({ a: adresse, i: id, c: cle.toString("base64url") })}`;
  const [attendu] = await db.query("SELECT id, cle_synchro FROM clients WHERE nom = $1 AND cle_synchro IS NOT NULL AND vu_le IS NULL AND revoque_le IS NULL", [nom]);
  if (attendu) return lien(attendu.id, Buffer.from(attendu.cle_synchro, "base64"));
  const cle = randomBytes(32);
  // cle_hash au hasard : cet accès ne peut pas servir sur la page ni sur l'API, seulement pour la synchronisation.
  const [{ id }] = await db.query(
    "INSERT INTO clients (nom, cle_hash, droits, cle_synchro) VALUES ($1,$2,ARRAY['lecture','ecriture'],$3) RETURNING id",
    [nom, randomBytes(32).toString("hex"), cle.toString("base64")],
  );
  return lien(id, cle);
}

/** Une vraie image : les caractères du Terminal, espacés et sur fond gris, sont souvent illisibles pour l'appareil photo. */
export const imageQr = (lien: string) => toBuffer(lien, { width: 900, margin: 4, errorCorrectionLevel: "M" });

/** Ouvre l'image dans Aperçu (Mac), puis l'efface au bout de cinq minutes : elle contient la clé. */
export async function montrerQr(lien: string): Promise<void> {
  const dossier = await mkdtemp(join(tmpdir(), "benleclone-"));
  const image = join(dossier, "scanne-moi.png");
  await writeFile(image, await imageQr(lien), { mode: 0o600 });
  spawn("/bin/sh", ["-c", 'sleep 300; rm -f "$1"; rmdir "$2"', "sh", image, dossier], { detached: true, stdio: "ignore" }).unref();
  execFileSync("/usr/bin/open", ["-a", "Preview", image]);
}
export const iphoneLie = async (db: Db) => (await db.query("SELECT 1 FROM clients WHERE cle_synchro IS NOT NULL AND revoque_le IS NULL LIMIT 1")).length > 0;

const base = { id: z.uuid() };
const operation = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("retenir"), cible: z.uuid(), contenu: schemas.memoire.shape.contenu, genre: z.enum(TYPES).optional(), projet: schemas.memoire.shape.projet }),
  z.object({ ...base, action: z.literal("corriger"), cible: z.uuid(), contenu: schemas.correction.shape.contenu }),
  z.object({ ...base, action: z.literal("tache"), cible: z.uuid(), titre: schemas.tache.shape.titre, projet: schemas.tache.shape.projet, echeance: schemas.tache.shape.echeance }),
  z.object({ ...base, action: z.literal("maj_tache"), cible: z.uuid(), statut: z.enum(STATUTS_TACHE).optional(), echeance: schemas.majTache.shape.echeance }),
  z.object({ ...base, action: z.literal("projet"), projet: schemas.projet.shape.nom, statut: z.enum(STATUTS_PROJET).optional(), prochain_pas: schemas.projet.shape.prochain_pas }),
]);
const demande = z.object({ operations: z.array(z.looseObject(base)).max(2000) });

async function appliquer(brain: Brain, o: z.infer<typeof operation>, client: string): Promise<void> {
  if (o.action === "retenir") await brain.remember({ contenu: o.contenu, type: o.genre, projet: o.projet }, client, o.cible);
  else if (o.action === "corriger") await brain.correct(o.cible, o.contenu, client);
  else if (o.action === "tache") await brain.addTask({ titre: o.titre, projet: o.projet, echeance: o.echeance }, client, o.cible);
  else if (o.action === "maj_tache") await brain.updateTask(o.cible, { statut: o.statut, echeance: o.echeance });
  else await brain.saveProject({ nom: o.projet, statut: o.statut, prochain_pas: o.prochain_pas });
}

/** Applique ce que le téléphone a noté, puis lui rend toute la mémoire à jour. */
export async function synchroniser(db: Db, brain: Brain, client: string, entree: unknown) {
  const { operations } = demande.parse(entree);
  const refus: { id: string; erreur: string }[] = [];
  for (const brute of operations) {
    const [deja] = await db.query("SELECT erreur FROM operations WHERE id = $1", [brute.id]);
    let erreur: string | null = deja?.erreur ?? null;
    if (!deja) {
      try {
        await appliquer(brain, operation.parse(brute), client);
      } catch (err) {
        // Une action refusée (mot de passe, souvenir disparu) est rendue au téléphone. Une vraie panne arrête tout : il réessaiera.
        if (err instanceof BrainError) erreur = err.message;
        else if (err instanceof z.ZodError) erreur = `Action invalide : ${err.issues[0].message}`;
        else throw err;
      }
      await db.query("INSERT INTO operations (id, client, erreur) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [brute.id, client, erreur]);
    }
    if (erreur) refus.push({ id: brute.id, erreur });
  }
  return { refus, instantane: await brain.snapshot() };
}

/** Une porte à part pour le réseau local : ni page, ni API, une seule route, entièrement chiffrée. */
export async function buildSynchro(db: Db, brain: Brain, logger = false) {
  const app = Fastify({ logger, bodyLimit: 8 * 1024 * 1024 });
  await app.register(rateLimit, { max: 60, timeWindow: "1 minute" });
  const enveloppe = z.object({ id: z.uuid(), boite: z.string().max(8 * 1024 * 1024) });
  let file: Promise<unknown> = Promise.resolve();
  app.post("/synchro", async (req, reply) => {
    const refuser = () => reply.code(403).send({ erreur: "Accès refusé." });
    const lu = enveloppe.safeParse(req.body);
    if (!lu.success) return refuser();
    const { id, boite } = lu.data;
    const [client] = await db.query("SELECT nom, cle_synchro FROM clients WHERE id = $1 AND cle_synchro IS NOT NULL AND revoque_le IS NULL", [id]);
    if (!client) return refuser();
    const cle = Buffer.from(client.cle_synchro, "base64");
    let entree: unknown;
    try {
      entree = JSON.parse(ouvrir(boite, cle, contexteDemande(id)));
    } catch {
      return refuser();
    }
    await db.query("UPDATE clients SET vu_le = now() WHERE id = $1", [id]);
    // Une synchronisation à la fois : deux envois identiques simultanés ne peuvent pas se doubler.
    const travail = file.then(() => synchroniser(db, brain, client.nom, entree));
    file = travail.catch(() => {});
    return { boite: sceller(JSON.stringify(await travail), cle, contexteReponse(id, boite)) };
  });
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (!err.statusCode || err.statusCode >= 500) req.log.error(err);
    return reply.code(err.statusCode && err.statusCode < 500 ? err.statusCode : 500).send({ erreur: "Synchronisation impossible." });
  });
  return app;
}

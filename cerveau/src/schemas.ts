import { z } from "zod";
import { PRIORITES, STATUTS_PROJET, STATUTS_TACHE, TYPES } from "./brain.js";

/** Formats d'entrée partagés par l'API et le connecteur MCP. */
const id = z.uuid();
const court = z.string().trim().min(1).max(200);
const date = z.iso.date().describe("AAAA-MM-JJ");
const contenu = z.string().trim().min(1).max(8000);

export const schemas = {
  id: z.object({ id }),
  memoire: z.object({
    contenu: contenu.describe("Une seule idée, compréhensible hors contexte, avec les dates en absolu"),
    type: z.enum(TYPES).optional(),
    titre: z.string().max(200).optional(),
    projet: court.optional().describe("Nom du projet ; créé s'il n'existe pas"),
    tags: z.array(z.string().max(50)).max(15).optional(),
    source_url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  }),
  recherche: z.object({
    requete: z.string().trim().min(1).max(500),
    projet: court.optional(),
    type: z.enum(TYPES).optional(),
    limite: z.coerce.number().int().min(1).max(50).optional(),
  }),
  correction: z.object({ contenu }),
  classement: z.object({ projet: court.nullable() }),
  depots: z.object({ depots: z.array(z.string().trim().min(1).max(300)).max(10) }),
  bilan: z.object({ texte: z.string().trim().min(1).max(20000), projet: court.optional(), appliquer: z.boolean().optional() }),
  avis: z.object({ utile: z.boolean() }),
  oubli: z.object({ raison: z.string().trim().min(1).max(500) }),
  decision: z.object({ approuver: z.boolean() }),
  projet: z.object({
    nom: court,
    but: z.string().max(1000).optional(),
    statut: z.enum(STATUTS_PROJET).optional(),
    prochain_pas: z.string().max(500).optional(),
  }),
  discussion: z.object({
    messages: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(20000) }))
      .min(1)
      .max(40)
      .refine((m) => m.at(-1)!.role === "user", "le dernier message doit venir de l'utilisateur"),
  }),
  filtre: z.object({ projet: court.optional() }),
  ecart: z.object({ cle: z.string().regex(/^[0-9a-f]{64}$/) }),
  chat: z.object({
    titre: z.string().max(300),
    url: z.url({ protocol: /^https$/ }).max(500),
    messages: z.array(z.object({ qui: z.enum(["Ben", "Claude", "Page"]), texte: z.string().min(1).max(400_000) })).min(1).max(2000),
  }),
  document: z.object({ chemin: z.string().min(1).max(1000) }),
  lancement: z.object({ chemin: z.string().min(1).max(1000), projet: court.optional() }),
  tache: z.object({
    titre: z.string().trim().min(1).max(500),
    projet: court.optional(),
    echeance: date.optional(),
    priorite: z.enum(PRIORITES).optional(),
  }),
  majTache: z.object({
    titre: z.string().trim().min(1).max(500).optional(),
    projet: court.nullable().optional(),
    statut: z.enum(STATUTS_TACHE).optional(),
    echeance: date.nullable().optional(),
    priorite: z.enum(PRIORITES).optional(),
  }),
  annulation: z.object({ groupe: z.uuid() }),
};

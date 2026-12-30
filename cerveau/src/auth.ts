import { createHash, randomBytes } from "node:crypto";
import type { Db } from "./db.js";

export const DROITS = ["lecture", "ecriture", "admin"] as const;
export type Droit = (typeof DROITS)[number];
export interface Client {
  nom: string;
  droits: Droit[];
}

// Clé aléatoire de 256 bits : un SHA-256 simple suffit, pas besoin de bcrypt.
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export async function createClient(db: Db, nom: string, droits: Droit[]): Promise<string> {
  const key = `blc_${randomBytes(32).toString("base64url")}`;
  await db.query("INSERT INTO clients (nom, cle_hash, droits) VALUES ($1,$2,$3)", [nom, hashKey(key), droits]);
  return key;
}

export async function revokeClient(db: Db, nom: string): Promise<boolean> {
  return (await db.query("UPDATE clients SET revoque_le = now() WHERE nom = $1 AND revoque_le IS NULL RETURNING id", [nom])).length > 0;
}

export async function authenticate(db: Db, header: string | undefined): Promise<Client | null> {
  const key = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return null;
  const [row] = await db.query("UPDATE clients SET vu_le = now() WHERE cle_hash = $1 AND revoque_le IS NULL RETURNING nom, droits", [hashKey(key)]);
  return (row as Client) ?? null;
}

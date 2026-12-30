import { existsSync } from "node:fs";

// Réglages personnels dans un fichier à part, que les mises à jour ne touchent pas.
if (process.env.REGLAGES && existsSync(process.env.REGLAGES)) process.loadEnvFile(process.env.REGLAGES);

export const config = {
  /** Sans DATABASE_URL, la base est embarquée et rangée dans DATA_DIR. */
  databaseUrl: process.env.DATABASE_URL ?? "",
  dataDir: process.env.DATA_DIR ?? "./donnees",
  /** Dossier où Ben dépose ses propres documents ; vide = seulement ceux livrés avec BenLeClone. */
  documentsDir: process.env.DOCUMENTS_DIR ?? "",
  /** App Mac qui lit le Calendrier ; vide = pas d'agenda. */
  agendaApp: process.env.AGENDA_APP ?? "",
  /** Copies quotidiennes au format JSON ; vide = pas de copie. */
  backupDir: process.env.BACKUP_DIR ?? "",
  /** Heures des rappels sur Mac, par exemple « 08:30,18:00 » ; vide = aucun. */
  rappels: process.env.RAPPELS ?? "",
  /** Jour de la notification du bilan de la semaine, au dernier rappel de la journée ; vide = aucune. */
  bilan: process.env.BILAN ?? "vendredi",
  /** Tâches créées par des règles (projet sans prochain pas, silence, PR qui attend). Les routines ne sont pas concernées. */
  automatismes: process.env.AUTOMATISMES !== "non",
  /** Clé GitHub en lecture seule. Sur Mac, elle est plutôt rangée dans DATA_DIR par la commande « github ». */
  githubCle: process.env.GITHUB_CLE ?? "",
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8787),
  modelDir: process.env.MODEL_DIR ?? "./modeles",
  timezone: process.env.TZ_BEN ?? "Europe/Paris",
  /** Modèle de langage local (Ollama). « aucun » : la page répond directement avec ce qu'elle trouve en mémoire. */
  ollamaUrl: process.env.OLLAMA_URL ?? "http://127.0.0.1:11434",
  modele: process.env.MODELE ?? "qwen3.5:2b",
  /** Connecteur pour des IA externes : fermé par défaut, car elles reçoivent les extraits qu'elles consultent. */
  mcp: process.env.MCP_ACTIF === "true",
  /** À activer seulement derrière un proxy ou un tunnel, pour connaître la vraie adresse du client. */
  trustProxy: process.env.TRUST_PROXY === "true",
};

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  port: Number(process.env.PORT ?? 8787),
  modelDir: process.env.MODEL_DIR ?? "./modeles",
  timezone: process.env.TZ_BEN ?? "Europe/Paris",
  /** Modèle de langage local (Ollama). */
  ollamaUrl: process.env.OLLAMA_URL ?? "http://127.0.0.1:11434",
  modele: process.env.MODELE ?? "qwen3.5:2b",
  /** Connecteur pour des IA externes : fermé par défaut, car elles reçoivent les extraits qu'elles consultent. */
  mcp: process.env.MCP_ACTIF === "true",
  /** À activer seulement derrière un proxy ou un tunnel, pour connaître la vraie adresse du client. */
  trustProxy: process.env.TRUST_PROXY === "true",
};
if (!config.databaseUrl) throw new Error("Variable manquante : DATABASE_URL");

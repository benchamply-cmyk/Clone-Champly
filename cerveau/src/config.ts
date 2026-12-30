export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  port: Number(process.env.PORT ?? 8787),
  modelDir: process.env.MODEL_DIR ?? "./modeles",
  timezone: process.env.TZ_BEN ?? "Europe/Paris",
  /** À activer seulement derrière un proxy ou un tunnel, pour connaître la vraie adresse du client. */
  trustProxy: process.env.TRUST_PROXY === "true",
};
if (!config.databaseUrl) throw new Error("Variable manquante : DATABASE_URL");

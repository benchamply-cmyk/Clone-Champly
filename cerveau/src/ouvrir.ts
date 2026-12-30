import { config } from "./config.js";
import { embarquee, migrate, postgres } from "./db.js";

export async function ouvrirBase() {
  const db = config.databaseUrl ? postgres(config.databaseUrl) : await embarquee(config.dataDir);
  await migrate(db);
  return db;
}

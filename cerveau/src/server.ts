import { buildApp } from "./app.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { migrate, postgres } from "./db.js";
import { localEmbedder, noEmbedder } from "./embed.js";

const db = postgres(config.databaseUrl);
await migrate(db);
const brain = new Brain(db, noEmbedder, config.timezone);
const app = await buildApp(db, brain, { logger: true, trustProxy: config.trustProxy });
await app.listen({ port: config.port, host: "0.0.0.0" });

// Le modèle se charge en arrière-plan : la mémoire marche tout de suite, par mots, puis aussi par sens.
async function loadModel(): Promise<void> {
  try {
    brain.embedder = await localEmbedder(config.modelDir);
    app.log.info(`Recherche par sens active, ${await brain.backfill()} souvenir(s) complété(s)`);
  } catch (err) {
    app.log.warn(`Modèle indisponible, nouvel essai dans 10 min : ${err instanceof Error ? err.message : err}`);
    setTimeout(loadModel, 10 * 60_000).unref();
  }
}
void loadModel();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => db.close()).then(() => process.exit(0)));
}

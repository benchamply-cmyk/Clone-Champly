import { Agent } from "./agent.js";
import { buildApp } from "./app.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { migrate, postgres } from "./db.js";
import { localEmbedder, noEmbedder } from "./embed.js";

const db = postgres(config.databaseUrl);
await migrate(db);
const brain = new Brain(db, noEmbedder, config.timezone);
const agent = new Agent(brain, config.ollamaUrl, config.modele, config.timezone);
const app = await buildApp(db, brain, { logger: true, trustProxy: config.trustProxy, mcp: config.mcp, agent });
await app.listen({ port: config.port, host: "0.0.0.0" });

// Chargement en arrière-plan : la mémoire marche tout de suite, par mots, puis aussi par sens.
void localEmbedder(config.modelDir)
  .then(async (embedder) => {
    brain.embedder = embedder;
    app.log.info(`Recherche par sens active, ${await brain.backfill()} souvenir(s) complété(s)`);
  })
  .catch((err: Error) => app.log.warn(`Recherche par mots seulement (modèle non installé) : ${err.message}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close().then(() => db.close()).then(() => process.exit(0)));
}

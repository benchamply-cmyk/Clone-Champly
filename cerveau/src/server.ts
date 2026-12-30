import { Agent } from "./agent.js";
import { buildApp } from "./app.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { copieDuJour } from "./copie.js";
import { actualiser, GitHub, lireCle } from "./github.js";
import { ouvrirBase } from "./ouvrir.js";
import { lireHeures, notifierMac, rappeler } from "./rappels.js";
import { buildSynchro, iphoneLie, PORT_SYNCHRO } from "./synchro.js";
import { localEmbedder, noEmbedder } from "./embed.js";

const db = await ouvrirBase();
const brain = new Brain(db, noEmbedder, config.timezone);
const agent = new Agent(brain, config.ollamaUrl, config.modele, config.timezone);
const app = await buildApp(db, brain, { logger: true, trustProxy: config.trustProxy, mcp: config.mcp, agent });
await app.listen({ port: config.port, host: config.host });

// Le réseau local n'est ouvert que si un iPhone a été lié (commande « iphone »).
const synchro = (await iphoneLie(db)) ? await buildSynchro(db, brain, true) : null;
await synchro?.listen({ port: PORT_SYNCHRO, host: "0.0.0.0" }).catch((err: Error) => app.log.error(`Synchronisation iPhone impossible : ${err.message}`));

// Chargement en arrière-plan : la mémoire marche tout de suite, par mots, puis aussi par sens.
void localEmbedder(config.modelDir)
  .then(async (embedder) => {
    brain.embedder = embedder;
    app.log.info(`Recherche par sens active, ${await brain.backfill()} souvenir(s) complété(s)`);
  })
  .catch((err: Error) => app.log.warn(`Recherche par mots seulement (modèle non installé) : ${err.message}`));

if (config.backupDir) {
  const copier = () => void copieDuJour(db, config.backupDir).catch((err: Error) => app.log.error(`Copie de sécurité échouée : ${err.message}`));
  copier();
  // Toutes les heures : un ordinateur portable dort souvent, une minuterie de 24 h raterait des jours.
  setInterval(copier, 60 * 60_000).unref();
}

// GitHub, seulement si Ben a donné une clé : lecture au démarrage puis toutes les heures.
const suivreCode = async () => {
  try {
    const cle = await lireCle();
    if (!cle) return;
    const { lus, erreurs } = await actualiser(db, new GitHub(cle));
    if (lus || erreurs.length) app.log.info(`GitHub : ${lus} dépôt(s) lu(s), ${erreurs.length} en erreur`);
  } catch (err) {
    app.log.error(`Lecture de GitHub échouée : ${err instanceof Error ? err.message : err}`);
  }
};
void suivreCode();
setInterval(suivreCode, 60 * 60_000).unref();

if (config.rappels && process.platform === "darwin") {
  const heures = lireHeures(config.rappels);
  let enCours = false;
  setInterval(async () => {
    if (enCours) return;
    enCours = true;
    try {
      if (await rappeler(db, brain, heures, config.timezone, notifierMac)) app.log.info("Rappel envoyé");
    } catch (err) {
      app.log.error(`Rappel échoué : ${err instanceof Error ? err.message : err}`);
    } finally {
      enCours = false;
    }
  }, 60_000).unref();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void Promise.all([app.close(), synchro?.close()]).then(() => db.close()).then(() => process.exit(0)));
}

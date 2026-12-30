import { Agenda } from "./agenda.js";
import { Agent } from "./agent.js";
import { buildApp } from "./app.js";
import { Automatismes } from "./automatismes.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { copieDuJour } from "./copie.js";
import { actualiser, GitHub, lireCle } from "./github.js";
import { ouvrirBase } from "./ouvrir.js";
import { lireHeures, lireJour, notifierMac, rappeler, rappelerBilan } from "./rappels.js";
import { Referentiel } from "./referentiel.js";
import { Sauvegardes } from "./sauvegarde.js";
import { buildSynchro, iphoneLie, PORT_SYNCHRO } from "./synchro.js";
import { Verificateur } from "./verifier.js";
import { localEmbedder, noEmbedder } from "./embed.js";

const db = await ouvrirBase();
const brain = new Brain(db, noEmbedder, config.timezone);
const ref = new Referentiel(db, () => brain.embedder, config.documentsDir);
const auto = new Automatismes(db, brain, config.automatismes);
const verif = new Verificateur(db, brain);
const sauvegardes = new Sauvegardes(db, config.dataDir, config.documentsDir, config.timezone);
const agenda = new Agenda(db, config.dataDir, config.agendaApp, config.timezone);
const agent = new Agent(brain, config.ollamaUrl, config.modele, config.timezone, { ref, auto, verif, sauvegardes, agenda });
const app = await buildApp(db, brain, { logger: true, trustProxy: config.trustProxy, mcp: config.mcp, agent, ref, auto, verif });
await app.listen({ port: config.port, host: config.host });

// Le réseau local n'est ouvert que si un iPhone a été lié (commande « iphone »).
const synchro = (await iphoneLie(db)) ? await buildSynchro(db, brain, true) : null;
await synchro?.listen({ port: PORT_SYNCHRO, host: "0.0.0.0" }).catch((err: Error) => app.log.error(`Synchronisation iPhone impossible : ${err.message}`));

// Le référentiel suit les fichiers : au démarrage, puis chaque minute.
const suivreDocuments = async () => {
  try {
    const { lus, retires } = await ref.actualiser();
    if (lus || retires) app.log.info(`Référentiel : ${lus} document(s) lu(s), ${retires} retiré(s)`);
    await ref.completer();
  } catch (err) {
    app.log.error(`Lecture des documents échouée : ${err instanceof Error ? err.message : err}`);
  }
};
let lecture = suivreDocuments();
setInterval(() => (lecture = lecture.then(suivreDocuments)), 60_000).unref();

// Chargement en arrière-plan : la mémoire marche tout de suite, par mots, puis aussi par sens.
void localEmbedder(config.modelDir)
  .then(async (embedder) => {
    brain.embedder = embedder;
    app.log.info(`Recherche par sens active, ${await brain.backfill()} souvenir(s) complété(s)`);
    lecture = lecture.then(suivreDocuments);
  })
  .catch((err: Error) => app.log.warn(`Recherche par mots seulement (modèle non installé) : ${err.message}`));

// Routines et règles : au démarrage, puis toutes les cinq minutes (un Mac dort, une échéance manquée est rattrapée).
let automatique: Promise<void> = Promise.resolve();
const passerAutomatismes = () =>
  (automatique = automatique.then(async () => {
    try {
      await brain.journal.purger();
      const { routines, creees, resolues } = await auto.passer();
      if (routines || creees || resolues) app.log.info(`Automatismes : ${routines + creees} tâche(s) créée(s), ${resolues} retirée(s)`);
    } catch (err) {
      app.log.error(`Automatismes en échec : ${err instanceof Error ? err.message : err}`);
    }
  }));
void passerAutomatismes();
setInterval(passerAutomatismes, 5 * 60_000).unref();

if (config.backupDir) {
  const copier = () => void copieDuJour(db, config.backupDir).catch((err: Error) => app.log.error(`Copie de sécurité échouée : ${err.message}`));
  copier();
  // Toutes les heures : un ordinateur portable dort souvent, une minuterie de 24 h raterait des jours.
  setInterval(copier, 60 * 60_000).unref();
}

// Hors du Mac, seulement si Ben a choisi une destination. Toutes les dix minutes : un disque externe ne reste pas branché longtemps.
const sauvegarder = async () => {
  try {
    for (const r of await sauvegardes.passer()) if (r.etat === "faite" || r.etat === "échec") app.log[r.etat === "faite" ? "info" : "error"](`Sauvegarde ${r.nom} : ${r.etat}${r.etat === "échec" ? `, ${r.detail}` : ""}`);
  } catch (err) {
    app.log.error(`Sauvegarde hors du Mac échouée : ${err instanceof Error ? err.message : err}`);
  }
};
void sauvegarder();
setInterval(sauvegarder, 10 * 60_000).unref();

// L'agenda, seulement si Ben a choisi des calendriers. Relu aussi à la demande.
const suivreAgenda = () => void agenda.actualiser().then((lu) => lu?.erreur && app.log.error(`Agenda : ${lu.erreur}`), (err: Error) => app.log.error(`Agenda : ${err.message}`));
suivreAgenda();
setInterval(suivreAgenda, 30 * 60_000).unref();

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
  const jourBilan = lireJour(config.bilan);
  let enCours = false;
  setInterval(async () => {
    if (enCours) return;
    enCours = true;
    try {
      if (await rappeler(db, brain, heures, config.timezone, notifierMac, new Date(), () => sauvegardes.alertes())) app.log.info("Rappel envoyé");
      if (jourBilan !== null && (await rappelerBilan(db, brain, jourBilan, heures, config.timezone, notifierMac))) app.log.info("Bilan envoyé");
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

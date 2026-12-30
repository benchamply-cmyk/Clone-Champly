import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { createClient, DROITS, revokeClient, type Droit } from "./auth.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { exporter, importer } from "./copie.js";
import { garderCle, GitHub, oublierCle, verifierCle } from "./github.js";
import { toString as qrcode } from "qrcode";
import { ouvrirBase } from "./ouvrir.js";
import { notifierMac, resume } from "./rappels.js";
import { adresseLocale, lierIphone, montrerQr } from "./synchro.js";
import { noEmbedder } from "./embed.js";
import { importClaude, lireExport, lireFiche } from "./import-claude.js";

const AIDE = `Commandes :
  cle <nom> <droits>       créer une clé (droits séparés par des virgules : ${DROITS.join(",")})
  revoquer <nom>           couper l'accès d'un client
  clients                  lister les clients
  import-claude <fichiers> importer un export Claude (.zip ou .json) ; ajouter --essai pour compter sans rien écrire
  rappel                   envoyer tout de suite une notification d'essai (Mac)
  iphone <nom>             lier un iPhone : affiche un QR code à scanner (relançable tant qu'il n'est pas lié)
  github                   connecter GitHub (clé en lecture seule, saisie masquée)
  github-oublier           effacer la clé GitHub de cette machine
  exporter <fichier>       copier toute la mémoire dans un fichier JSON
  importer <fichier>       recharger une copie dans une installation vide`;

/** Lit une ligne sans l'afficher : une clé ne doit rester ni à l'écran, ni dans l'historique du Terminal. */
async function saisirCache(question: string): Promise<string> {
  process.stdout.write(question);
  const muet = new Writable({ write: (_b, _e, fini) => fini() });
  const rl = createInterface({ input: process.stdin, output: muet, terminal: Boolean(process.stdin.isTTY) });
  try {
    return (await new Promise<string>((ok) => rl.once("line", ok).once("close", () => ok("")))).trim();
  } finally {
    rl.close();
    console.log();
  }
}

const [commande, a, b] = process.argv.slice(2);
const db = await ouvrirBase().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
try {
  if (commande === "cle" && a && b) {
    const droits = b.split(",") as Droit[];
    if (droits.some((d) => !DROITS.includes(d))) throw new Error(`Droits possibles : ${DROITS.join(", ")}`);
    console.log(`Clé de « ${a} », affichée une seule fois :\n${await createClient(db, a, droits)}`);
  } else if (commande === "revoquer" && a) {
    console.log((await revokeClient(db, a)) ? "Accès coupé." : "Client inconnu ou déjà révoqué.");
  } else if (commande === "clients") {
    console.table(await db.query("SELECT nom, array_to_string(droits, ',') AS droits, vu_le, revoque_le FROM clients ORDER BY nom"));
  } else if (commande === "import-claude" && a) {
    const args = process.argv.slice(3);
    const trouve = await lireExport(args.filter((f) => f !== "--essai"));
    const fiches = trouve.fiches.map(lireFiche);
    const projets = [...trouve.projets.filter((p) => p.name.trim() && !p.is_starter_project).map((p) => p.name), ...fiches.filter((f) => f.projet).map((f) => f.nom)];
    console.log(`Trouvé : ${trouve.chats.length} chat(s), ${fiches.length + trouve.memoires.length} fiche(s) de mémoire, ${projets.length} projet(s)${projets.length ? ` : ${projets.join(", ")}` : ""}.`);
    if (trouve.inconnus.length) console.log(`Format non reconnu, laissé de côté : ${trouve.inconnus.length} fichier(s), dont\n  ${trouve.inconnus.slice(0, 10).join("\n  ")}`);
    if (args.includes("--essai")) console.log("Essai : rien n'a été enregistré.");
    else console.log("Importé :", await importClaude(new Brain(db, noEmbedder, config.timezone), trouve), "\nLa recherche par sens se complète au prochain démarrage du serveur.");
  } else if (commande === "rappel") {
    const jour = new Date().toLocaleDateString("sv-SE", { timeZone: config.timezone });
    const message = resume(await new Brain(db, noEmbedder, config.timezone).tasks(), jour);
    await notifierMac(message?.titre ?? "Ben Le Clone", message?.texte ?? "Les rappels fonctionnent. Rien pour aujourd'hui.");
    console.log("Notification envoyée. Si rien ne s'affiche : Réglages Système > Notifications > Éditeur de script > Autoriser.");
  } else if (commande === "iphone" && a) {
    const lien = await lierIphone(db, a, adresseLocale());
    if (process.platform === "darwin") {
      await montrerQr(lien);
      console.log("Le QR code s'ouvre dans Aperçu. Scanne-le avec l'appareil photo de l'iPhone, puis ferme la fenêtre : il contient la clé.");
    } else console.log(`${await qrcode(lien, { type: "terminal" })}\nScanne ce code avec l'appareil photo de l'iPhone, puis efface l'écran : il contient la clé.`);
    console.log(`Rien ne se passe ? Relance la même commande : elle redonne le même code.\nPour couper cet iPhone plus tard : revoquer ${a}`);
  } else if (commande === "github") {
    const cle = await saisirCache("Colle ta clé GitHub (rien ne s'affiche), puis Entrée : ");
    verifierCle(cle);
    const depots = await new GitHub(cle).depots();
    await garderCle(cle);
    console.log(`GitHub connecté. Dépôts lisibles avec cette clé :\n  ${depots.join("\n  ") || "aucun"}\nChoisis ceux à suivre dans la page : Projets > Ouvrir > Dépôts GitHub.`);
  } else if (commande === "github-oublier") {
    await oublierCle();
    console.log("Clé effacée de cette machine. Supprime-la aussi sur GitHub.");
  } else if (commande === "exporter" && a) {
    await writeFile(a, JSON.stringify(await exporter(db)), { mode: 0o600, flag: "wx" });
    console.log(`Mémoire copiée dans ${a}`);
  } else if (commande === "importer" && a) {
    console.log("Importé :", await importer(db, JSON.parse(await readFile(a, "utf8"))));
  } else {
    console.log(AIDE);
    process.exitCode = 1;
  }
} catch (err) {
  const code = (err as { code?: string }).code;
  if (code === "23505" && (commande === "cle" || commande === "iphone")) console.error(`Le nom « ${a} » a déjà servi, même s'il est coupé : choisis-en un autre, par exemple « ${a}2 ».`);
  else if (code === "EEXIST") console.error(`Le fichier ${a} existe déjà : choisis un autre nom.`);
  else console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.close();
}

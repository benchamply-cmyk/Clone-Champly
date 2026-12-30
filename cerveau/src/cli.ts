import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { createClient, DROITS, revokeClient, type Droit } from "./auth.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { exporter, importer } from "./copie.js";
import { garderCle, GitHub, oublierCle, verifierCle } from "./github.js";
import { toString as qrcode } from "qrcode";
import { dossierDrive, essayer, lireCode, nomDestination, restaurer, Sauvegardes, type Resultat } from "./sauvegarde.js";
import { ouvrirBase } from "./ouvrir.js";
import { notifierMac, resume } from "./rappels.js";
import { adresseLocale, lierIphone, montrerQr } from "./synchro.js";
import { noEmbedder } from "./embed.js";
import { garderChats, importClaude, lireExport, lireFiche } from "./import-claude.js";

const AIDE = `Commandes :
  cle <nom> <droits>       créer une clé (droits séparés par des virgules : ${DROITS.join(",")})
  revoquer <nom>           couper l'accès d'un client
  clients                  lister les clients
  import-claude <fichiers> importer un export Claude (.zip ou .json) ; ajouter --essai pour compter sans rien écrire
  rappel                   envoyer tout de suite une notification d'essai (Mac)
  iphone <nom>             lier un iPhone : affiche un QR code à scanner (relançable tant qu'il n'est pas lié)
  github                   connecter GitHub (clé en lecture seule, saisie masquée)
  github-oublier           effacer la clé GitHub de cette machine
  sauvegarde-vers <lieu>   sauvegarder chaque jour, chiffré, vers « drive » ou un dossier de disque externe
  sauvegarde               sauvegarder tout de suite vers toutes les destinations
  sauvegarde-code          copier le code de secours dans le presse-papiers
  sauvegarde-essai         vérifier ton code et recharger la dernière sauvegarde dans une base jetable
  sauvegarde-oublier <lieu> ne plus sauvegarder vers cette destination (les fichiers y restent)
  restaurer <fichier.blcs> recharger une sauvegarde chiffrée dans une installation vide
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

/** Jamais à l'écran sur Mac : une sortie de Terminal se copie et se colle trop facilement. */
function donnerCode(code: string) {
  if (process.platform !== "darwin") return console.log(`Code de secours, à ranger dans ton gestionnaire de mots de passe :\n${code}`);
  execFileSync("/usr/bin/pbcopy", { input: code });
  console.log("Le code de secours est dans le presse-papiers. Colle-le MAINTENANT dans ton gestionnaire de mots de passe.\nSans lui, personne ne peut ouvrir tes sauvegardes, même toi.");
}
function montrerResultats(resultats: Resultat[]) {
  for (const r of resultats) console.log(`${r.etat === "faite" ? "✓" : "⚠"} ${r.nom} : ${r.etat}${r.detail ? `\n  ${r.detail}` : ""}`);
  if (resultats.some((r) => r.etat === "échec")) process.exitCode = 1;
}

const [commande, a, b] = process.argv.slice(2);
const db = await ouvrirBase().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
const sauvegardes = new Sauvegardes(db, config.dataDir, config.documentsDir, config.timezone);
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
    else {
      const brain = new Brain(db, noEmbedder, config.timezone);
      console.log("Importé :", await importClaude(brain, trouve));
      if (config.documentsDir) console.log("Chats gardés en entier :", await garderChats(brain, trouve.chats, config.documentsDir));
      console.log("La recherche par sens se complète au prochain démarrage du serveur.");
    }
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
  } else if (commande === "sauvegarde-vers" && a) {
    const lieu = process.argv.slice(3).join(" "); // « /Volumes/Mon Disque » sans guillemets
    const { dossier, nouveau } = await sauvegardes.ajouter(lieu.toLowerCase() === "drive" ? await dossierDrive() : lieu);
    if (process.platform === "darwin" && nomDestination(dossier) === dossier) console.log("Attention : ce dossier semble être sur ce Mac. S'il est perdu ou volé, la copie l'est aussi.");
    montrerResultats(await sauvegardes.passer(true));
    if (nouveau) donnerCode((await sauvegardes.code())!);
    console.log("Ensuite, vérifie que tout se recharge : sauvegarde-essai");
  } else if (commande === "sauvegarde") {
    const resultats = await sauvegardes.passer(true);
    if (!resultats.length) throw new Error("Aucune destination. Choisis-en une avec sauvegarde-vers.");
    montrerResultats(resultats);
  } else if (commande === "sauvegarde-code") {
    const code = await sauvegardes.code();
    if (!code) throw new Error("Pas encore de code : il est créé avec la première destination (sauvegarde-vers).");
    donnerCode(code);
  } else if (commande === "sauvegarde-oublier" && a) {
    console.log(`Plus de sauvegarde vers ${await sauvegardes.oublier(process.argv.slice(3).join(" "))}. Les fichiers déjà copiés y restent.`);
  } else if (commande === "sauvegarde-essai") {
    const fichier = a ?? (await sauvegardes.plusRecente());
    if (!fichier) throw new Error("Aucune sauvegarde trouvée : branche le disque, ou lance d'abord sauvegarde.");
    console.log(`Essai de ${fichier}`);
    // Le code tapé, pas celui du Mac : c'est lui qui servira le jour où le Mac aura disparu.
    const cle = lireCode(await saisirCache("Colle ton code de secours depuis ton gestionnaire (rien ne s'affiche), puis Entrée : "));
    const { bilan, documents } = await essayer(fichier, cle, config.dataDir);
    console.log(`✓ Cette sauvegarde se recharge : ${bilan.memoires} souvenir(s), ${bilan.taches} tâche(s), ${bilan.projets} projet(s), ${documents} document(s). Ta mémoire actuelle n'a pas été touchée.`);
  } else if (commande === "restaurer" && a) {
    const cle = lireCode(await saisirCache("Colle ton code de secours (rien ne s'affiche), puis Entrée : "));
    const { bilan, documents, gardes } = await restaurer(a, cle, db, config.dataDir, config.documentsDir);
    await sauvegardes.adopter(cle);
    console.log(`✓ Rechargé : ${bilan.memoires} souvenir(s), ${bilan.taches} tâche(s), ${bilan.projets} projet(s), ${documents} document(s).`);
    if (gardes.length) console.log(`Déjà présents, non remplacés :\n  ${gardes.join("\n  ")}`);
    console.log("Choisis à nouveau où sauvegarder avec sauvegarde-vers : le code reste le même.");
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

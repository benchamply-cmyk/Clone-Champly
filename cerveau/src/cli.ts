import { readFile } from "node:fs/promises";
import { createClient, DROITS, revokeClient, type Droit } from "./auth.js";
import { Brain } from "./brain.js";
import { config } from "./config.js";
import { migrate, postgres } from "./db.js";
import { noEmbedder } from "./embed.js";
import { importClaude } from "./import-claude.js";

const AIDE = `Commandes :
  cle <nom> <droits>       créer une clé (droits séparés par des virgules : ${DROITS.join(",")})
  revoquer <nom>           couper l'accès d'un client
  clients                  lister les clients
  import-claude <fichier>  importer l'inventaire des chats (conversations.json)`;

const [commande, a, b] = process.argv.slice(2);
const db = postgres(config.databaseUrl);
try {
  await migrate(db);
  if (commande === "cle" && a && b) {
    const droits = b.split(",") as Droit[];
    if (droits.some((d) => !DROITS.includes(d))) throw new Error(`Droits possibles : ${DROITS.join(", ")}`);
    console.log(`Clé de « ${a} », affichée une seule fois :\n${await createClient(db, a, droits)}`);
  } else if (commande === "revoquer" && a) {
    console.log((await revokeClient(db, a)) ? "Accès coupé." : "Client inconnu ou déjà révoqué.");
  } else if (commande === "clients") {
    console.table(await db.query("SELECT nom, array_to_string(droits, ',') AS droits, vu_le, revoque_le FROM clients ORDER BY nom"));
  } else if (commande === "import-claude" && a) {
    console.log(await importClaude(new Brain(db, noEmbedder), JSON.parse(await readFile(a, "utf8"))));
    console.log("Redémarrer le serveur pour calculer la recherche par sens de ces souvenirs.");
  } else {
    console.log(AIDE);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.close();
}

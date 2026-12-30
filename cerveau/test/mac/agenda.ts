// À lancer sur un vrai Mac, avec l'accès au Calendrier accordé à l'app (voir .github/workflows/mac.yml).
import assert from "node:assert/strict";
import { join } from "node:path";
import { Agenda } from "../../src/agenda.js";
import { embarquee, migrate } from "../../src/db.js";

const racine = process.argv[2];
const db = await embarquee(join(racine, "donnees", "base"));
await migrate(db);
const agenda = new Agenda(db, join(racine, "donnees"), join(racine, "Agenda Ben Le Clone.app"));
const tous = await agenda.calendriers();
console.log(tous.map((c) => `${c.nom} (${c.compte})`));
const n = tous.findIndex((c) => c.nom === "Essai suivi") + 1;
assert.ok(n > 0 && tous.some((c) => c.nom === "Essai ignoré"));
await agenda.choisir([n]);
const { jours, erreur } = (await agenda.parJour())!;
assert.equal(erreur, undefined);
const vus = [...jours].flatMap(([j, l]) => l.map((e) => `${j} ${agenda.enClair(e, j)} [${e.calendrier}]`));
console.log(vus);
assert.ok(vus.some((v) => v.includes("Réunion d'essai, Lyon")));
assert.ok(vus.some((v) => v.includes("Toute la journée : Journée d'essai")));
assert.ok(vus.filter((v) => v.includes("Répétée")).length >= 3, "un rendez-vous répété doit apparaître chaque jour");
assert.ok(!vus.some((v) => v.includes("Privé")));
await db.close();
console.log("Agenda lu sur un vrai Mac.");

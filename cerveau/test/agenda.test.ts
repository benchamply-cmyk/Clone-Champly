import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agenda, type RendezVous } from "../src/agenda.js";
import { Agent } from "../src/agent.js";
import { Brain } from "../src/brain.js";
import { exporter } from "../src/copie.js";
import { embarquee, migrate, type Db } from "../src/db.js";
import { noEmbedder } from "../src/embed.js";
import { Referentiel } from "../src/referentiel.js";
import { ordreSecretaire, planifier } from "../src/secretaire.js";

const dossier = mkdtempSync(join(tmpdir(), "blc-agenda-"));
const app = join(dossier, "Agenda.app");
let db: Db, brain: Brain, agenda: Agenda, agent: Agent;
const calendriers = [{ id: "z", nom: "Perso", compte: "iCloud" }, { id: "a", nom: "Anniversaires", compte: "Autre" }];
let mac: { acces?: string; muet?: boolean; evenements: (RendezVous & { cal: string })[]; demandes: string[][] };

/** À la place de l'app Mac : lit la demande et répond, comme macos/agenda.js. */
const fauxMac = async () => {
  const d = JSON.parse(readFileSync(join(dossier, "agenda", "demande.json"), "utf8"));
  mac.demandes.push(d.calendriers);
  if (mac.muet) return;
  const evenements = mac.evenements.filter((e) => d.calendriers.includes(e.cal) && e.fin > d.debut && e.debut < d.fin).map(({ cal: _, ...e }) => e);
  writeFileSync(join(dossier, "agenda", "reponse.json"), JSON.stringify({ id: d.id, acces: mac.acces ?? "ok", ...(!mac.acces && { calendriers, evenements }) }));
};
const dire = async (texte: string, droits = ["lecture", "ecriture"]) => {
  let sortie = "";
  for await (const e of agent.discuter([{ role: "user", content: texte }], { nom: "ben", droits } as any, new AbortController().signal)) if ("texte" in e) sortie += `${e.type === "ecrit" ? "✓ " : ""}${e.texte}\n`;
  return sortie;
};
/** Un rendez-vous à heure de Paris, `dans` jours après aujourd'hui. */
const rdv = (titre: string, dans: number, de: number, a: number, extra: object = {}) => {
  const utc = Date.parse(brain.today()) / 1000 + dans * 86_400;
  const base = [1, 2].map((h) => utc - h * 3600).find((s) => new Date(s * 1000).toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).endsWith("00:00:00"))!;
  return { titre, debut: base + de * 3600, fin: base + a * 3600, journee: false, libre: false, lieu: "", calendrier: "Perso", cal: "z", ...extra };
};

before(async () => {
  db = await embarquee(join(dossier, "base"));
  await migrate(db);
  writeFileSync(app, "");
  brain = new Brain(db, noEmbedder);
  agenda = new Agenda(db, dossier, app, "Europe/Paris", fauxMac);
  const ref = new Referentiel(db, () => noEmbedder, join(dossier, "documents"));
  await ref.actualiser();
  agent = new Agent(brain, "http://127.0.0.1:1", "aucun", "Europe/Paris", { ref, agenda });
});
beforeEach(async () => {
  await db.query("TRUNCATE memoires, taches, projets, etat CASCADE");
  mac = { evenements: [], demandes: [] };
});
after(async () => {
  await db.close();
  rmSync(dossier, { recursive: true, force: true });
});

test("phrases de l'agenda", () => {
  const cas: [string, object | null][] = [
    ["Mes calendriers ?", { quoi: "calendriers" }],
    ["Suis les calendriers 1, 3 et 4", { quoi: "suivre", numeros: [1, 3, 4] }],
    ["Suis le calendrier 2", { quoi: "suivre", numeros: [2] }],
    ["Ne suis plus mon agenda", { quoi: "sansAgenda" }],
    ["Mon agenda ?", { quoi: "agenda", quand: "semaine" }],
    ["Mes rendez-vous de demain", { quoi: "agenda", quand: "demain" }],
    ["Mon agenda aujourd’hui", { quoi: "agenda", quand: "jour" }],
    ["Prépare mon prochain rendez-vous", { quoi: "preparer" }],
    ["Prépare mon rendez-vous avec Léa", { quoi: "preparer", sujet: "Léa" }],
    ["Mon agenda est trop chargé", null],
  ];
  for (const [phrase, attendu] of cas) assert.deepEqual(ordreSecretaire(phrase), attendu, phrase);
});

test("seuls les calendriers choisis sont lus, et rien ne part dans les copies", async () => {
  mac.evenements = [rdv("Dentiste", 1, 9, 10.5, { lieu: "Rue Haute\n75001 Paris" }), rdv("Fête secrète", 1, 12, 13, { cal: "a" })];
  await assert.rejects(dire("Mon agenda ?"), /aucun calendrier/);
  assert.deepEqual(mac.demandes, []); // rien n'est lu tant que Ben n'a pas choisi
  assert.match(await dire("Mes calendriers ?"), /1\. Anniversaires \(Autre\)\n• 2\. Perso \(iCloud\)/);
  assert.deepEqual(mac.demandes, [[]]);
  await assert.rejects(dire("Suis les calendriers 2", ["lecture"]), /ne peut pas écrire/);
  await assert.rejects(dire("Suis les calendriers 9"), /pas de calendrier n° 9/);
  assert.match(await dire("Suis les calendriers 2"), /✓ Calendriers suivis : Perso[\s\S]*09:00 – 10:30 : Dentiste, Rue Haute\n/);
  assert.deepEqual(mac.demandes.at(-1), ["z"]);
  assert.match(await dire("Mes calendriers ?"), /Perso \(iCloud\), suivi/);
  assert.doesNotMatch(await dire("Mon agenda demain"), /secrète/);
  assert.match(await dire("Mon agenda aujourd'hui"), /Aucun rendez-vous/);
  assert.doesNotMatch(JSON.stringify(await exporter(db)), /Dentiste/);
  assert.equal(existsSync(join(dossier, "agenda", "reponse.json")), false);
  assert.match(await dire("Ne suis plus mon agenda"), /oublié/);
  assert.equal((await db.query("SELECT 1 FROM etat WHERE cle LIKE 'agenda%'")).length, 0);
});

test("autorisation refusée, en attente ou app muette : dit clairement, sans rendez-vous périmés", async () => {
  mac.evenements = [rdv("Dentiste", 1, 9, 10)];
  await dire("Suis les calendriers 2");
  mac.acces = "refuse";
  assert.match((await agenda.actualiser())!.erreur!, /Confidentialité/);
  await assert.rejects(dire("Mon agenda ?"), /Confidentialité/);
  assert.match(await dire("Point du jour"), /⚠ Agenda/);
  await brain.addTask({ titre: "Libre" } as any, "ben");
  assert.match(await dire("Planning ?"), /Agenda non pris en compte/);
  mac.acces = "attente";
  await assert.rejects(dire("Mes calendriers ?"), /attend ta réponse/);
  mac = { evenements: [], demandes: [], muet: true };
  await assert.rejects(dire("Mes calendriers ?"), /n'a pas répondu/);
  await assert.rejects(new Agenda(db, dossier, "", "Europe/Paris", fauxMac).calendriers(), /que sur Mac/);
});

test("heures prises et planning : les rendez-vous prennent la place des tâches", async () => {
  const j = (n: number) => new Date(Date.parse(brain.today()) + n * 86_400_000).toISOString().slice(0, 10);
  const h = (...e: RendezVous[]) => agenda.heuresPrises(e, j(1));
  assert.equal(h(rdv("a", 1, 9, 11), rdv("b", 1, 10, 12), rdv("nuit", 1, 20, 23)), 3);
  assert.equal(h(rdv("libre", 1, 9, 11, { libre: true })), 0);
  assert.equal(h(rdv("congé", 1, 0, 24, { journee: true })), 11);
  assert.equal(h(rdv("anniversaire", 1, 0, 24, { journee: true, libre: true })), 0);
  assert.equal(h(rdv("Noël", 1, 0, 24, { journee: true, libre: true, calendrier: "Jours fériés en France" })), 11);
  assert.equal(h(rdv("voyage", 0, 22, 34)), 2); // finit à 10 h le lendemain
  const t = (titre: string) => ({ id: titre, titre, projet: null, echeance: null, en_retard: false, priorite: "moyenne", reports: 0 });
  // Le 04/01/2027 est un lundi : 4 h prises, une seule place sur trois ; le mardi est plein.
  const p = planifier(["a", "b", "c"].map(t), [], "2027-01-04", 3, (x) => (x === "2027-01-04" ? 4 : x === "2027-01-05" ? 11 : 0));
  assert.deepEqual(p.jours.map((x) => [x.jour, x.taches.length]), [["2027-01-04", 1], ["2027-01-06", 2]]);
  // Sur plusieurs jours : présent chaque jour, sans déborder après minuit.
  mac.evenements = [rdv("Salon", 1, 0, 48, { journee: true })];
  await dire("Suis les calendriers 2");
  assert.deepEqual([...(await agenda.parJour())!.jours.keys()], [j(1), j(2)]);
});

test("point du jour et préparation d'un rendez-vous", async () => {
  mac.evenements = [rdv("Réunion toiture", 0, 0, 23.99), rdv("Point avec Léa", 2, 14, 15)];
  await dire("Suis les calendriers 2");
  assert.match(await dire("Point du jour"), /Rendez-vous :\n• 00:00 – 23:59 : Réunion toiture/);
  await brain.remember({ contenu: "Le budget de la toiture est de 9000 € TTC" }, "ben");
  assert.match(await dire("Prépare mon prochain rendez-vous"), /Réunion toiture[\s\S]*budget de la toiture/);
  assert.match(await dire("Prépare mon rendez-vous avec Léa"), /14:00 – 15:00 : Point avec Léa/);
  assert.match(await dire("Prépare mon rendez-vous avec Zorro"), /Aucun rendez-vous à venir sur/);
});

test("l'app Mac ne contient aucune écriture dans le Calendrier", () => {
  const code = readFileSync(new URL("../macos/agenda.js", import.meta.url), "utf8");
  assert.doesNotMatch(code, /saveEvent|removeEvent|saveCalendar|removeCalendar|commit/);
});

test("base dans un dossier au nom très long : un seul programme à la fois", async () => {
  const long = join(dossier, "a".repeat(80), "b".repeat(40));
  const base = await embarquee(long);
  await assert.rejects(embarquee(long), /déjà ouvert/);
  await base.close();
  await (await embarquee(long)).close();
});

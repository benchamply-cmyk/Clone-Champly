import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent } from "../src/agent.js";
import { buildApp } from "../src/app.js";
import { createClient } from "../src/auth.js";
import { Automatismes, echeanceArrivee, enClair, ordreRoutine } from "../src/automatismes.js";
import { Brain } from "../src/brain.js";
import { avancement } from "../src/avancement.js";
import { classer, ordreLancer, ordreMontrer, reconnaitre } from "../src/competences.js";
import { exporter } from "../src/copie.js";
import { embarquee, migrate, type Db } from "../src/db.js";
import { noEmbedder } from "../src/embed.js";
import { lireJour, rappelerBilan } from "../src/rappels.js";
import { ordreAnnuler, ordreDirect, ordrePas, ordreTache } from "../src/ordres.js";
import { decouper, etapes, Referentiel } from "../src/referentiel.js";
import { ordreSecretaire } from "../src/secretaire.js";
import { deplier, lireRaccourcis } from "../src/raccourcis.js";
import { valeurs, Verificateur } from "../src/verifier.js";

const dossier = mkdtempSync(join(tmpdir(), "blc-ref-"));
const docs = join(dossier, "documents");
let db: Db, brain: Brain, ref: Referentiel, auto: Automatismes, verif: Verificateur, agent: Agent;

/** Un PDF minimal d'une page, écrit à la main. */
function pdf(texte: string): Buffer {
  const flux = `BT /F1 12 Tf 50 700 Td (${texte}) Tj ET`;
  const objets = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${flux.length}>>\nstream\n${flux}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let s = "%PDF-1.4\n";
  const positions = objets.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(s, "latin1");
}
const discuter = async (texte: string, droits = ["lecture", "ecriture"]) => {
  const sortie = { texte: "", ecrits: [] as string[] };
  for await (const e of agent.discuter([{ role: "user", content: texte }] as any, { nom: "ben", droits } as any, new AbortController().signal)) {
    if (e.type === "texte") sortie.texte += e.texte;
    if (e.type === "ecrit") sortie.ecrits.push(e.texte);
  }
  return sortie;
};
const vieillir = (table: string, ou: string) => db.query(`UPDATE ${table} SET maj_le = now() - interval '30 days' WHERE ${ou}`);

before(async () => {
  db = await embarquee(join(dossier, "base"));
  await migrate(db);
  brain = new Brain(db, noEmbedder);
  ref = new Referentiel(db, () => noEmbedder, docs);
  auto = new Automatismes(db, brain);
  verif = new Verificateur(db, brain);
  agent = new Agent(brain, "http://127.0.0.1:1", "aucun", "Europe/Paris", { ref, auto, verif });
  await ref.actualiser();
});
beforeEach(() => db.query("TRUNCATE memoires, taches, projets, routines, automatismes, ecarts_ignores CASCADE"));
after(async () => {
  await db.close();
  rmSync(dossier, { recursive: true, force: true });
});

test("référentiel : les fichiers livrés sont lisibles et leurs étapes valides", async () => {
  const liste = await ref.liste();
  assert.equal(liste.filter((d) => d.genre === "compétence").length, 10);
  assert.deepEqual(liste.filter((d) => d.erreur || !d.resume), []);
  assert.ok(liste.some((d) => d.titre === "Plan d'action"));
  for (const d of liste.filter((x) => x.genre === "compétence")) assert.ok((await ref.lire(d.chemin)).etapes.length >= 4, d.titre);
  assert.deepEqual(etapes("- [ ] Un (J+3)\n- [x] fait\n* [ ] **Deux**\n```text\n- [ ] exemple\n```"), [{ titre: "Un", jours: 3 }, { titre: "Deux" }]);
  assert.deepEqual(decouper("T", "intro\n## A\n```\n# pas un titre\n```\n## B\nx").map((p) => p.titre), ["T", "T › A", "T › B"]);
  const long = decouper("T", "mot ".repeat(2000));
  assert.ok(long.length > 5 && long.every((p) => p.contenu.length <= 1201));
});

test("dossier du projet : skills, phrases et numéros conformes au programme et au plan", async () => {
  const dossierProjet = await ref.trouver("Dossier du projet");
  const partie = (n: number) => dossierProjet!.contenu.split(/^## /m).find((p: string) => p.startsWith(`${n}. `));
  const liste = (await ref.liste()).filter((d) => d.chemin.startsWith("fourni/"));
  const catalogue = (await ref.trouver("Skills de Ben Le Clone"))!.contenu;
  const commandes = (await ref.trouver("Commandes et raccourcis"))!.contenu;
  const skills = [...catalogue.matchAll(/^\| S\d+ \| (.+?) \| .+ \| (\d+) \|$/gm)].map((m) => [m[1], Number(m[2])]);
  const reels = await Promise.all(liste.filter((d) => d.genre === "compétence").map(async (d) => [d.titre, (await ref.lire(d.chemin)).etapes.length]));
  assert.deepEqual(skills.sort(), reels.sort());
  for (const d of liste.filter((x) => x.chemin.includes("/connaissances/"))) assert.ok(partie(5).includes(d.titre), d.titre);
  for (const [titre] of reels) assert.ok(partie(5).includes(titre), titre);
  const phrases = [...commandes.split("## 2. ")[1].split("## 3. ")[0].matchAll(/^\| `(.+?)` \|/gm)].map((m) => m[1]);
  assert.ok(phrases.length > 10);
  for (const p of phrases)
    assert.ok(ordreDirect(p) || ordreTache(p, "2026-12-30") || ordreRoutine(p) || ordrePas(p) || ordreAnnuler(p) || reconnaitre(p) || ordreLancer(p, []) || ordreSecretaire(p) || ordreMontrer(p), p);
  const cli = readFileSync(new URL("../src/cli.ts", import.meta.url), "utf8");
  const auTerminal = [...commandes.split("## 5. ")[1].matchAll(/^\| `([a-z-]+)[^`]*` \|/gm)].map((m) => m[1]);
  assert.deepEqual(auTerminal.sort(), [...new Set([...cli.matchAll(/commande === "([a-z-]+)"/g)].map((m) => m[1]))].sort());
  const guide = readFileSync(new URL("../MODE-EMPLOI.md", import.meta.url), "utf8").split(/^## /m);
  for (const [, c, n] of commandes.matchAll(/^\| `([a-z-]+)[^`]*` \| .+ \| (\d) \|$/gm))
    assert.match(guide.find((g) => g.startsWith(`${n}. `))!, new RegExp(`benleclone ${c}(?![a-z-])`), `${c} absente de la partie ${n}`);
  // Chaque fonction à venir est à un seul endroit du dossier, et citée dans une étape du plan.
  const numeros = [...partie(6).matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1])).sort((a, b) => a - b);
  assert.deepEqual(numeros, [4, 5, 6, 8, 9, 10, 11, 12, 13, 14]);
  const etapesPlan = (await ref.trouver("Plan d'action"))!.contenu.split("## Les étapes")[1].split("## Règles")[0];
  for (const n of numeros) assert.match(etapesPlan, new RegExp(`Contenu.*\\b${n}\\b`), `fonction ${n} absente du plan`);
  assert.equal(dossierProjet!.contenu.match(/— v([\d.]+) — INT/)[1], dossierProjet!.contenu.split("## Historique")[1].match(/^\| ([\d.]+) \|/m)[1]);
});

test("raccourcis : chacun mène à un ordre compris, ceux de Ben passent devant", async () => {
  await brain.saveProject({ nom: "Flemme", statut: "en cours" });
  const livres = lireRaccourcis((await ref.lire("fourni/commandes.md")).contenu);
  assert.equal(livres.length, 31);
  assert.ok(!livres.some((r) => r.nom === "achat"), "un exemple ne doit pas devenir un raccourci");
  for (const r of livres) {
    const p = r.phrase.replace("…", "Préparer une réunion");
    assert.ok(ordreDirect(p) || ordreTache(p, "2026-12-30") || ordreAnnuler(p) || reconnaitre(p) || ordreLancer(p, []) || ordreMontrer(p) || ordreSecretaire(p) || /^(Mes projets|Où en est)/.test(p), p);
    assert.equal(r.suite, r.phrase.includes("…"), r.nom);
  }
  assert.deepEqual((await discuter("/t appeler Léa après-demain #Flemme")).ecrits.map((e) => e.replace(/\d{4}-\d\d-\d\d/, "DATE")), ["Tâche ajoutée : appeler Léa · DATE · Flemme"]);
  assert.deepEqual((await discuter("/D on garde $& tel quel")).ecrits, ["Retenu : On garde $& tel quel"]);
  assert.deepEqual((await discuter("/a il ne comprend pas « mes rendez-vous »")).ecrits, ["Tâche ajoutée : Amélioration : il ne comprend pas « mes rendez-vous »"]);
  assert.match((await discuter("/tâches")).texte, /appeler Léa/);
  assert.match((await discuter("/projet Flemme")).texte, /Flemme/);
  assert.match((await discuter("/aide")).texte, /Raccourcis/);
  assert.match((await discuter("/")).texte, /\/t ….*Tâche/);
  assert.equal((await discuter("/lance amélioration continue")).ecrits.length, 6);
  await assert.rejects(discuter("/annule"), /Rien à annuler/); // compris ; le journal, lui, est tenu par l'API
  await assert.rejects(discuter("/zzz"), /ne connais pas le raccourci/);
  await assert.rejects(discuter("/t"), /manque la suite/);
  await assert.rejects(discuter("/jour demain"), /s'écrit seul/);
  await assert.rejects(discuter("/t écrire", ["lecture"]), /ne peut pas écrire/);
  assert.deepEqual(await deplier("/Users/ben/notes est où ?", ref), { phrase: "/Users/ben/notes est où ?" });

  mkdirSync(docs, { recursive: true });
  writeFileSync(join(docs, "mes-raccourcis.md"), "# Mes raccourcis\n\n| Raccourci | Phrase |\n|---|---|\n| `/achat ...` | `Tâche : acheter ... #Flemme` |\n| `/t …` | `Tâche : ma façon, …` |\n");
  await ref.actualiser();
  assert.deepEqual((await discuter("/achat du pain")).ecrits, ["Tâche ajoutée : acheter du pain · Flemme"]);
  assert.deepEqual(await deplier("/t x", ref), { phrase: "Tâche : ma façon, x" });
  rmSync(join(docs, "mes-raccourcis.md"));
  await ref.actualiser();
});

test("référentiel : suit le dossier de Ben, sans en sortir ni lire de secret", async () => {
  mkdirSync(join(docs, "site"), { recursive: true });
  writeFileSync(join(dossier, "dehors.md"), "# Dehors\n\nhors du dossier");
  symlinkSync(join(dossier, "dehors.md"), join(docs, "lien.md"));
  writeFileSync(join(docs, ".cache.md"), "caché");
  writeFileSync(join(docs, "site", "charte.md"), "# Charte\n\nLa teinte dominante est ocre.");
  writeFileSync(join(docs, "acces.txt"), "mot de passe : azerty123");
  writeFileSync(join(docs, "devis.pdf"), pdf("Le devis de la toiture est valable trente jours"));
  writeFileSync(join(docs, "casse.pdf"), "pas un pdf");
  writeFileSync(join(docs, "image.png"), "x");
  assert.deepEqual(await ref.actualiser(), { lus: 4, retires: 0 });
  assert.deepEqual(await ref.actualiser(), { lus: 0, retires: 0 });
  const siens = (await ref.liste()).filter((d) => d.chemin.startsWith("documents/"));
  assert.deepEqual(siens.map((d) => d.chemin).sort(), ["documents/acces.txt", "documents/casse.pdf", "documents/devis.pdf", "documents/site/charte.md"]);
  const secret = await ref.lire("documents/acces.txt");
  assert.match(secret.erreur, /secret/);
  assert.equal(secret.contenu, "");
  assert.equal((await ref.lire("documents/casse.pdf")).erreur, "Fichier illisible.");
  await assert.rejects(ref.lire("documents/../../dehors.md"), /introuvable/);
  assert.match((await discuter("Quelle est la teinte dominante ?")).texte, /Dans tes documents[\s\S]*Charte[\s\S]*ocre/);
  assert.match((await discuter("Le devis de la toiture ?")).texte, /trente jours/);
  assert.doesNotMatch((await discuter("Recette des crêpes")).texte, /documents/);
  writeFileSync(join(docs, "site", "charte.md"), "# Charte\n\nLa teinte dominante est maintenant le turquoise.");
  rmSync(join(docs, "acces.txt"));
  rmSync(join(docs, "casse.pdf"));
  assert.deepEqual(await ref.actualiser(), { lus: 1, retires: 2 });
  assert.match((await discuter("teinte dominante")).texte, /turquoise/);
  rmSync(join(docs, "site"), { recursive: true });
  rmSync(join(docs, "devis.pdf"));
  await ref.actualiser();
});

test("compétences : lancer crée les tâches une fois, avec dates, projet et droit d'écrire", async () => {
  await brain.saveProject({ nom: "Phare", statut: "en cours" });
  assert.deepEqual(ordreLancer("Lance la compétence « Préparer une réunion » pour phare.", await brain.projects()), { nom: "Préparer une réunion", projet: "Phare" });
  await assert.rejects(discuter("Lance préparer une réunion pour Phare", ["lecture"]), /ne peut pas écrire/);
  const un = await discuter("Lance préparer une réunion pour Phare");
  assert.equal(un.ecrits.length, 5);
  assert.match(un.ecrits[0], new RegExp(`${brain.today()} · Phare$`));
  const deux = await discuter("Lance la préparation d'une réunion #Phare").catch((e) => e);
  assert.match(deux.message, /Skills \?/);
  assert.match((await discuter("Lance préparer réunion #Phare")).texte, /0 étape\(s\).*5 déjà/);
  assert.equal((await brain.tasks("Phare")).length, 5);
  await assert.rejects(discuter("Lance un projet"), /Plusieurs/);
  assert.match((await discuter("Montre préparer une réunion")).texte, /Compte rendu type/);
  assert.match((await discuter("Skills ?")).texte, /Clore un projet[\s\S]*Lance/);
});

test("point du jour, priorités et bilan de la semaine", async () => {
  assert.deepEqual(["Point du jour", "Bilan de la semaine", "Par quoi je commence ?", "Que dois-je faire aujourd'hui ?", "Mes routines ?", "Vérifie mes infos", "Vérifie que le ciel est bleu", "Le bilan de Léa"].map(reconnaitre), ["jour", "semaine", "commencer", "commencer", "routines", "verification", "affirmation", null]);
  await brain.saveProject({ nom: "Phare", statut: "en cours", prochain_pas: "peindre" });
  await brain.addTask({ titre: "Sans date" } as any, "ben");
  await brain.addTask({ titre: "Vieille", echeance: "2020-01-01", projet: "Phare" } as any, "ben");
  const faite = await brain.addTask({ titre: "Finie" } as any, "ben");
  await brain.updateTask(faite.id, { statut: "terminée" });
  await brain.remember({ contenu: "On garde la lanterne rouge", type: "décision" } as any, "ben");
  assert.deepEqual(classer(await brain.tasks(), await brain.projects(), brain.today()).map((x) => x.tache.titre), ["Vieille", "Sans date"]);
  assert.match((await discuter("Par quoi je commence ?")).texte, /^Commence par : Vieille \(Phare\)\nPourquoi : en retard/);
  assert.match((await discuter("Point du jour")).texte, /En retard :\n• Vieille/);
  const bilan = (await discuter("Bilan de la semaine")).texte;
  assert.match(bilan, /1 tâche\(s\) terminée\(s\), 3 ajoutée/);
  assert.match(bilan, /• Finie[\s\S]*• On garde la lanterne rouge[\s\S]*À débloquer[\s\S]*Vieille[\s\S]*1 tâche\(s\) sans date/);
});

test("où j'en suis : fait, suite, blocages et une seule tâche à la fois", async () => {
  assert.deepEqual(["Où j'en suis ?", "Où en sont mes projets ?", "Vue d'ensemble", "Où j'en suis sur chaque projet", "Où en est Phare ?", "Où en suis-je ?"].map(reconnaitre), ["avancement", "avancement", "avancement", "avancement", null, "avancement"]);
  await brain.saveProject({ nom: "Phare", statut: "en cours", prochain_pas: "peindre" });
  const digue = await brain.saveProject({ nom: "Digue", statut: "en cours", prochain_pas: "mesurer" });
  await brain.saveProject({ nom: "Grenier", statut: "en pause" });
  const vieille = await brain.addTask({ titre: "Vieille", echeance: "2020-01-01", priorite: "haute", projet: "Phare" } as any, "ben");
  const faite = await brain.addTask({ titre: "Plan tracé", projet: "Digue" } as any, "ben");
  await brain.updateTask(faite.id, { statut: "terminée" });
  const recente = new Date().toISOString();
  await brain.setRepos(digue.id, ["ben/digue"]);
  await db.query("UPDATE depots SET etat = $1 WHERE nom = 'ben/digue'", [JSON.stringify({ pr: [], commits: [], issues: 0, pousse: recente, fusionnees: [{ numero: 7, titre: "Écluse", le: recente }, { numero: 2, titre: "Ancienne", le: "2020-01-01T00:00:00Z" }] })]);
  const vu = await avancement(brain);
  assert.deepEqual(vu.projets.map((p) => [p.nom, p.etat, p.suite, p.faits]), [["Phare", "à débloquer", "peindre", []], ["Digue", "avance", "mesurer", ["Plan tracé", "PR n° 7 : Écluse"]]]);
  assert.deepEqual([vu.maintenant!.tache.titre, vu.finies, vu.autres.map((p) => p.nom)], ["Vieille", 1, ["Grenier"]]);
  // Le premier geste, commencé, passe devant la grosse tâche en retard.
  const geste = await brain.addTask({ titre: "Sortir le pinceau", echeance: brain.today(), priorite: "haute", projet: "Phare" } as any, "ben");
  await brain.updateTask(geste.id, { statut: "en cours" });
  await db.query("UPDATE taches SET reports = 4 WHERE id = $1", [vieille.id]);
  assert.equal((await avancement(brain)).maintenant!.tache.titre, "Sortir le pinceau");
  assert.match((await discuter("/ou")).texte, /^Maintenant : Sortir le pinceau \(Phare\)\nPourquoi : .*déjà commencée[\s\S]*Digue : avance\n• Fait en 7 jours : Plan tracé ; PR n° 7 : Écluse\n• Ensuite : mesurer[\s\S]*En pause : Grenier$/);
});

test("routines : phrases, échéances, pas d'empilement", async () => {
  assert.deepEqual(["Chaque lundi : bilan", "tous les jours : marcher", "Chaque jour ouvré : relire", "Le 31 de chaque mois : payer", "Le 1er du mois : trier", "Chaque semaine : ranger"].map((t) => ordreRoutine(t)?.regle), ["sem:1", "jour", "ouvre", "mois:31", "mois:1", "sem:1"]);
  assert.equal(ordreRoutine("Chaque lundi je cours"), null);
  assert.equal(ordreRoutine("Le 45 de chaque mois : x"), null);
  assert.equal(enClair("mois:1"), "le 1er de chaque mois");
  // Le 30/12/2026 est un mercredi.
  assert.deepEqual(["jour", "sem:1", "sem:3", "mois:31", "mois:5"].map((r) => echeanceArrivee(r, "2026-12-30")), ["2026-12-30", "2026-12-28", "2026-12-30", "2026-11-30", "2026-12-05"]);
  assert.equal(echeanceArrivee("ouvre", "2026-12-27"), "2026-12-25");
  assert.equal(echeanceArrivee("mois:31", "2027-02-28"), "2027-02-28");

  assert.deepEqual((await discuter("Tous les jours : arroser")).ecrits, ["Routine ajoutée : arroser · chaque jour"]);
  assert.deepEqual((await brain.tasks()).map((t) => t.titre), ["arroser"]);
  await assert.rejects(discuter("Chaque jour : arroser"), /existe déjà/);
  assert.equal((await auto.passer()).routines, 0);
  const lendemain = () => db.query("UPDATE routines SET derniere = derniere - 1");
  await lendemain();
  assert.equal((await auto.passer()).routines, 0); // la précédente est encore ouverte
  await brain.updateTask((await brain.tasks())[0].id, { statut: "terminée" });
  await lendemain();
  assert.equal((await auto.passer()).routines, 1);
  assert.match((await discuter("Mes routines ?")).texte, /arroser : chaque jour/);
  await auto.arreter((await auto.liste())[0].id);
  assert.equal((await auto.liste()).length, 0);
});

test("règles : une tâche par situation, retirée quand c'est réglé, jamais imposée deux fois", async () => {
  const p = await brain.saveProject({ nom: "Phare", statut: "en cours" });
  await brain.saveProject({ nom: "Dort", statut: "en pause" });
  assert.deepEqual(await auto.passer(), { routines: 0, creees: 1, resolues: 0 });
  assert.deepEqual(await auto.passer(), { routines: 0, creees: 0, resolues: 0 });
  assert.equal((await brain.tasks())[0].titre, "Définir le prochain pas de Phare");
  // Réglé autrement : la tâche s'en va.
  await brain.saveProject({ nom: "Phare", prochain_pas: "peindre" });
  assert.equal((await auto.passer()).resolues, 1);
  assert.equal((await brain.tasks()).length, 0);
  // Silence de 14 jours : la tâche automatique ne compte pas comme une activité.
  await vieillir("projets", "true");
  assert.equal((await auto.passer()).creees, 1);
  assert.equal((await auto.passer()).resolues, 0);
  const [t] = await brain.tasks();
  assert.match(t.titre, /^Décider pour Phare/);
  // Ben l'abandonne : on n'insiste pas.
  await brain.updateTask(t.id, { statut: "abandonnée" });
  await vieillir("taches", "true");
  assert.equal((await auto.passer()).creees, 0);
  // Au plus cinq à la fois, et rien si c'est éteint.
  for (let i = 0; i < 8; i++) await brain.saveProject({ nom: `P${i}`, statut: "en cours" });
  assert.equal((await new Automatismes(db, brain, false).passer()).creees, 0);
  assert.equal((await auto.passer()).creees, 5);
  assert.ok(p);
});

test("vérification croisée : valeurs comparées, sources citées, projets séparés", async () => {
  const v = (t: string) => Object.fromEntries([...valeurs(t).valeurs].map(([k, x]) => [k, [...x]]));
  assert.deepEqual(v("Le 1er mars 2027 à 9h30, 4 000 € HT, 20 % en v2.1, lundi, 3 lots"), { date: ["01/03/2027"], heure: ["09:30"], montant: ["4000"], pourcentage: ["20"], version: ["2.1"], jour: ["lundi"], nombre: ["3"] });
  assert.deepEqual(v("2027-03-12"), v("12/03/2027"));
  assert.deepEqual(v("vers le 3/4 janvier 2027").date, ["04/01/2027"]);

  mkdirSync(docs, { recursive: true });
  writeFileSync(join(docs, "contrat.md"), "# Contrat\n\nLe lancement du site est prévu le 12 mars 2027.\nLe budget du site est de 4 000 € HT.");
  await ref.actualiser();
  await brain.saveProject({ nom: "Phare", statut: "en cours" });
  await brain.saveProject({ nom: "Serre", statut: "en pause" });
  const dire = (contenu: string, projet?: string) => brain.remember({ contenu, type: "fait", projet } as any, "ben");
  await dire("Le lancement du site est prévu le 19 mars 2027");
  await dire("Le budget du site est de 4000 euros HT");
  await dire("La réunion de chantier est le mardi", "Phare");
  await dire("La réunion de chantier est le jeudi", "Serre");
  await dire("Léa aime le thé vert");
  const ecarts = await verif.ecarts();
  assert.deepEqual(ecarts.map((e) => [e.genre, e.sources.map((s) => s.nom).sort()]), [["contradiction", ["Document « Contrat »", "Souvenir"]]]);
  assert.match(ecarts[0].constat, /date : 1[29]\/03\/2027 ou 1[29]\/03\/2027/);
  assert.match((await discuter("Vérifie mes infos")).texte, /1 point\(s\)[\s\S]*12 mars[\s\S]*19 mars|1 point\(s\)[\s\S]*19 mars[\s\S]*12 mars/);
  assert.match((await discuter("Vérifie que le lancement du site est prévu le 12 mars")).texte, /se contredisent[\s\S]*D'accord[\s\S]*Contrat[\s\S]*Pas d'accord[\s\S]*19 mars/);
  assert.match((await discuter("Vérifie que le budget du site est de 5 000 €")).texte, /^Tes sources disent autre chose/);
  assert.match((await discuter("Vérifie que Paul habite Lyon")).texte, /^Aucune de tes sources/);
  // « C'est normal » ne revient pas, sauf si le texte change.
  await verif.ignorer(ecarts[0].cle);
  assert.equal((await verif.ecarts()).length, 0);
  writeFileSync(join(docs, "contrat.md"), "# Contrat\n\nLe lancement du site est prévu le 15 avril 2027.");
  await ref.actualiser();
  assert.equal((await verif.ecarts()).length, 1);
  rmSync(join(docs, "contrat.md"));
  await ref.actualiser();
});

test("vérification croisée : négation, périmé, incohérences, souvenirs à ranger", async () => {
  await brain.saveProject({ nom: "Phare", statut: "en cours", prochain_pas: "Peindre la porte" });
  await brain.addTask({ titre: "Peindre la porte", projet: "Phare" } as any, "ben");
  await brain.updateTask((await brain.tasks())[0].id, { statut: "terminée" });
  await brain.saveProject({ nom: "Serre", statut: "terminé" });
  await brain.addTask({ titre: "Arroser", projet: "Serre" } as any, "ben");
  const dire = (contenu: string) => brain.remember({ contenu, type: "fait" } as any, "ben");
  await dire("Marc mange du poisson");
  await dire("Marc ne mange pas de poisson");
  await dire("Livraison des volets prévue le 3 février 2021");
  await dire("Il a acheté son vélo le 3 février 2021");
  await dire("La lampe de Phare est rouge");
  const e = await verif.ecarts();
  assert.deepEqual(e.map((x) => x.genre), ["contradiction", "incohérence", "incohérence", "périmé"]);
  assert.match(e[3].sources[0].texte, /volets/);
  assert.deepEqual((await verif.aRanger()).map((r) => [r.texte, r.projet]), [["La lampe de Phare est rouge", "Phare"]]);
});

test("annuler : la dernière demande, en entier, jamais ce qui a changé depuis", async () => {
  await db.query("TRUNCATE actions");
  const pour = <T>(f: () => Promise<T>, qui = "ben") => brain.journal.pour(qui, f);
  const annuler = () => brain.journal.annuler("ben").then((r) => r.libelle);
  const etat = async () => (await exporter(db));
  const contenu = async () => { const { historique, le, ...reste } = await etat(); return JSON.stringify(reste); };
  await brain.saveProject({ nom: "Phare", statut: "en cours", prochain_pas: "peindre" });
  const t = await brain.addTask({ titre: "Peindre", projet: "Phare", echeance: "2027-01-05" }, "ben");
  const m = await brain.remember({ contenu: "La porte est verte", tags: ["a", "b"] }, "ben");
  await assert.rejects(annuler(), /Rien à annuler/); // hors d'une demande, rien n'est noté
  const gestes: [string, () => Promise<unknown>, RegExp][] = [
    ["terminer", () => brain.updateTask(t.id, { statut: "terminée" }), /Tâche terminée : Peindre/],
    ["modifier", () => brain.updateTask(t.id, { titre: "Vernir", projet: null, echeance: null, priorite: "haute" }), /Tâche modifiée : Vernir/],
    ["projet créé au passage", () => brain.addTask({ titre: "Neuf", projet: "Inconnu" }, "ben"), /Tâche ajoutée : Neuf$/],
    ["corriger", () => brain.correct(m.id, "La porte est bleue", "ben"), /Correction/],
    ["ranger", () => brain.file(m.id, "Autre", "ben"), /rangé dans Autre/],
    ["retenir", () => brain.remember({ contenu: "Nouveau souvenir" }, "ben"), /Souvenir : Nouveau/],
    ["projet", () => brain.saveProject({ nom: "phare", statut: "en pause", prochain_pas: "" }), /Projet modifié : Phare/],
    ["routine", () => auto.ajouter("arroser", "jour"), /arroser/],
    ["liste d'étapes", () => discuter("Lance préparer une réunion"), /\(et 4 de plus\)/],
  ];
  const avant = await contenu();
  for (const [nom, geste, libelle] of gestes) {
    await pour(geste);
    assert.notEqual(await contenu(), avant, nom);
    assert.match(await annuler(), libelle, nom);
    assert.equal(await contenu(), avant, nom);
  }
  // Plusieurs d'affilée se défont dans l'ordre inverse.
  await pour(() => brain.updateTask(t.id, { echeance: "2027-02-01" }));
  await pour(() => brain.updateTask(t.id, { statut: "terminée" }));
  await annuler();
  assert.equal((await brain.tasks())[0].reports, 1);
  assert.match((await discuter("Annule")).ecrits[0], /^Annulé : Tâche modifiée/);
  assert.equal(await contenu(), avant);
  await assert.rejects(discuter("Annule la dernière action", ["lecture"]), /ne peut pas écrire/);
  // Chacun les siennes ; et rien si la ligne a bougé entre-temps.
  await pour(() => brain.updateTask(t.id, { titre: "Par le lecteur" }), "autre");
  await assert.rejects(annuler(), /Rien à annuler/);
  await pour(() => brain.updateTask(t.id, { titre: "Par Ben" }));
  await brain.updateTask(t.id, { statut: "en cours" });
  await assert.rejects(annuler(), /changé depuis/);
  assert.equal((await brain.tasks())[0].titre, "Par Ben");
  // Oubli accepté, puis annulé : la proposition revient.
  await brain.proposeForget(m.id, "vieux", "ia");
  await pour(async () => brain.decide((await brain.proposals())[0].id, true, "ben"));
  assert.equal((await brain.proposals()).length, 0);
  await annuler();
  assert.deepEqual([(await brain.proposals()).length, ((await brain.read(m.id)) as any).statut], [1, "active"]);
  // Un effacement est définitif : il ne laisse aucun texte, et « Annule » ne défait pas autre chose à sa place.
  await pour(() => brain.correct(m.id, "La porte est rouge", "ben"));
  await pour(() => brain.erase(m.id));
  assert.doesNotMatch(JSON.stringify(await db.query("SELECT * FROM actions")), /porte/);
  await assert.rejects(annuler(), /définitif/);
  await db.query("UPDATE actions SET le = now() - interval '2 days'");
  await brain.journal.purger();
  assert.equal((await db.query("SELECT 1 FROM actions")).length, 0);
});

test("bilan du vendredi : une fois, au dernier créneau, rattrapé jusqu'au lundi", async () => {
  assert.deepEqual([lireJour("Vendredi "), lireJour("")], [5, null]);
  assert.throws(() => lireJour("vendredit"), /BILAN/);
  await db.query("DELETE FROM etat WHERE cle = 'bilan'");
  const envois: string[] = [];
  const passer = (iso: string) => rappelerBilan(db, brain, 5, ["08:30", "18:00"], "Europe/Paris", async (_t, x) => void envois.push(x), new Date(iso));
  assert.equal(await passer("2026-12-26T09:00:00Z"), false); // installé un samedi : pas de bilan rétroactif
  assert.equal(await passer("2027-01-01T16:59:00Z"), false); // vendredi, 17 h 59 à Paris
  assert.equal(await passer("2027-01-01T17:00:00Z"), true);
  assert.equal(await passer("2027-01-02T09:00:00Z"), false);
  assert.equal(await passer("2027-01-11T07:00:00Z"), true); // le Mac dormait : lundi matin
  assert.equal(await passer("2027-01-21T07:00:00Z"), false); // jeudi suivant : trop tard
  assert.equal(envois.length, 2);
  assert.match(envois[0], /0 tâche\(s\) terminée\(s\), 0 en retard/);
});

test("page et droits : référentiel, vérification et routines ; copie complète", async () => {
  const app = await buildApp(db, brain, { agent, ref, auto, verif });
  const lecteur = { authorization: `Bearer ${await createClient(db, "l", ["lecture"])}` };
  const ben = { authorization: `Bearer ${await createClient(db, "b", ["lecture", "ecriture"])}` };
  const appel = (method: any, u: string, headers: any, payload?: any) => app.inject({ method, url: u, headers, payload });
  assert.equal((await appel("GET", "/api/documents", {})).statusCode, 401);
  const [doc] = (await appel("GET", "/api/documents", lecteur)).json();
  assert.equal((await appel("GET", `/api/documents/lire?chemin=${encodeURIComponent(doc.chemin)}`, lecteur)).json().titre, doc.titre);
  assert.equal((await appel("GET", "/api/documents/lire?chemin=../package.json", lecteur)).statusCode, 404);
  for (const [m, u] of [["POST", "/api/documents/lancer"], ["POST", "/api/documents/relire"], ["POST", "/api/verification/ignorer"], ["DELETE", "/api/routines/00000000-0000-4000-8000-000000000000"]])
    assert.equal((await appel(m, u, lecteur)).statusCode, 403, u);
  assert.equal((await appel("POST", "/api/documents/lancer", ben, { chemin: doc.chemin })).json().taches.length > 3, true);
  // « Lancer » se défait d'un seul clic, et pas par un autre.
  const { derniere } = (await appel("GET", "/api/annuler", ben)).json();
  assert.equal((await appel("GET", "/api/annuler", lecteur)).statusCode, 403);
  assert.equal((await appel("POST", "/api/annuler", ben, { groupe: "00000000-0000-4000-8000-000000000000" })).statusCode, 409);
  assert.equal((await appel("POST", "/api/annuler", ben, { groupe: derniere.groupe })).statusCode, 200);
  assert.equal((await brain.tasks()).length, 0);
  assert.deepEqual((await appel("GET", "/api/verification", lecteur)).json(), { ecarts: [], a_ranger: [] });
  await auto.ajouter("trier", "mois:1");
  assert.equal((await exporter(db)).routines.length, 1);
  await app.close();
});

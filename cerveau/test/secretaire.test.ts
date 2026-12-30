import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent } from "../src/agent.js";
import { buildApp } from "../src/app.js";
import { createClient } from "../src/auth.js";
import { Brain } from "../src/brain.js";
import { analyser, garderChat } from "../src/chats.js";
import { corrigerTexte, monterVersion } from "../src/corriger.js";
import { embarquee, migrate, type Db } from "../src/db.js";
import { noEmbedder } from "../src/embed.js";
import { ecrireNeuf, plusRecent, versionDe } from "../src/fichiers.js";
import { garderChats, importClaude } from "../src/import-claude.js";
import { Referentiel } from "../src/referentiel.js";
import { ordreSecretaire, planifier } from "../src/secretaire.js";
import { Verificateur } from "../src/verifier.js";

const dossier = mkdtempSync(join(tmpdir(), "blc-sec-"));
const docs = join(dossier, "documents");
let db: Db, brain: Brain, ref: Referentiel, verif: Verificateur, agent: Agent;
const dire = async (texte: string, droits = ["lecture", "ecriture"]) => {
  const sortie = { texte: "", ecrits: [] as string[] };
  await brain.journal.pour("ben", async () => {
    for await (const e of agent.discuter([{ role: "user", content: texte }], { nom: "ben", droits } as any, new AbortController().signal)) {
      if (e.type === "texte") sortie.texte += e.texte;
      if (e.type === "ecrit") sortie.ecrits.push(e.texte);
    }
  });
  return sortie;
};
const deposer = async (nom: string, texte: string) => {
  mkdirSync(docs, { recursive: true });
  writeFileSync(join(docs, nom), texte);
  await ref.actualiser();
};
const lire = (chemin: string) => readFileSync(join(dossier, chemin), "utf8");
const uuid = "11111111-1111-1111-1111-111111111111";
const chat = (extra: any[] = []) => ({
  uuid, name: "Salon de Lyon", created_at: "2026-12-01T10:00:00Z", summary: "**Vue**\n\nBen prépare un salon.",
  chat_messages: [
    { sender: "human", content: [{ type: "text", text: "Aide-moi à préparer le salon" }] },
    { sender: "assistant", content: [{ type: "thinking", text: "secret de fabrication" }, { type: "text", text: "Voici un plan avec une case :\n- [ ] Exemple\n\nmot de passe : azerty123" }] },
    { sender: "human", content: [{ type: "text", text: "On garde le stand de 9 m². Combien ça coûte ?" }] },
    { sender: "assistant", content: [{ type: "text", text: "Très bien.\n\n**Reste à faire :**\n1. Réserver le **stand**\n2. Imprimer les affiches\n\nBonne journée.\n- pas une tâche" }] },
    ...extra,
  ],
});

before(async () => {
  db = await embarquee(join(dossier, "base"));
  await migrate(db);
  brain = new Brain(db, noEmbedder);
  ref = new Referentiel(db, () => noEmbedder, docs);
  verif = new Verificateur(db, brain);
  agent = new Agent(brain, "http://127.0.0.1:1", "aucun", "Europe/Paris", { ref, verif });
});
beforeEach(async () => {
  await db.query("TRUNCATE memoires, taches, projets, actions, effaces CASCADE");
  rmSync(docs, { recursive: true, force: true });
  await ref.actualiser();
});
after(async () => {
  await db.close();
  rmSync(dossier, { recursive: true, force: true });
});

test("phrases du secrétaire", () => {
  const cas: [string, object | null][] = [
    ["Mes tâches ?", { quoi: "taches" }],
    ["Liste mes tâches pour Flemme", { quoi: "taches", sujet: "Flemme" }],
    ["Mes chats ?", { quoi: "chats" }],
    ["Lis le chat 2", { quoi: "lire", chat: "2" }],
    ["Résume le dernier chat", { quoi: "lire", chat: "1" }],
    ["Cherche dans mes chats : logo", { quoi: "chercher", texte: "logo" }],
    ["Ajoute les tâches du chat « Salon »", { quoi: "ajouter", chat: "Salon" }],
    ["Planning de la semaine", { quoi: "planning", max: 3, appliquer: false }],
    ["Applique le planning avec 5 tâches par jour", { quoi: "planning", max: 5, appliquer: true }],
    ["Fais un audit", { quoi: "audit" }],
    ["Audit de Flemme", { quoi: "audit", sujet: "Flemme" }],
    ["Audite mes documents", { quoi: "audit", sujet: "mes documents" }],
    ["Crée un plan d’action pour Flemme", { quoi: "creer", type: "plan d'action", sujet: "Flemme" }],
    ["Crée un planning", { quoi: "creer", type: "planning" }],
    ["Crée une fiche projet pour Flemme", { quoi: "creer", type: "fiche projet", sujet: "Flemme" }],
    ["Crée un compte rendu du chat 1", { quoi: "creer", type: "compte rendu", sujet: "1" }],
    ["Crée un document sur le salon de Lyon", { quoi: "creer", type: "document", sujet: "salon de Lyon" }],
    ["Corrige devis salon", { quoi: "corriger", document: "devis salon" }],
    ["Corrige devis : remplace « mars » par « avril »", { quoi: "corriger", document: "devis", remplacer: { quoi: "mars", par: "avril" } }],
    ["Crée une tâche : appeler Léa", null],
    ["Le planning de Léa est serré", null],
    ["Auditorium de Lyon", null],
  ];
  for (const [phrase, attendu] of cas) assert.deepEqual(ordreSecretaire(phrase), attendu, phrase);
});

test("chats : copie complète, secret masqué, lecture, tâches ajoutées sur demande et annulables", async () => {
  assert.deepEqual(await garderChats(brain, [chat()], docs), { ajoutes: 1, mis_a_jour: 0, deja_la: 0, ecartes: 0, refuses: 0 });
  assert.equal((await garderChats(brain, [chat()], docs)).deja_la, 1);
  assert.equal((await garderChats(brain, [chat([{ sender: "human", text: "Encore une question" }])], docs)).mis_a_jour, 1);
  const [fichier] = readdirSync(join(docs, "chats"));
  const texte = lire(`documents/chats/${fichier}`);
  assert.match(texte, /ligne masquée/);
  assert.doesNotMatch(texte, /azerty|fabrication/);
  await ref.actualiser();
  assert.equal((await ref.lire(`documents/chats/${fichier}`)).genre, "chat"); // malgré la case à cocher
  assert.match((await dire("Mes chats ?")).texte, /1\. Salon de Lyon \(01\/12\/2026\)/);
  const lu = (await dire("Lis le chat salon")).texte;
  assert.match(lu, /Tu demandais : Aide-moi[\s\S]*choix repérés :\n• On garde le stand de 9 m²\.[\s\S]*Reste à faire[^\n]*\n• Exemple\n• Réserver le stand\n• Imprimer les affiches\n\n/);
  assert.doesNotMatch(lu, /pas une tâche/);
  assert.equal((await brain.tasks()).length, 0);
  assert.match((await dire("Cherche dans mes chats : affiches")).texte, /Salon de Lyon/);
  await assert.rejects(dire("Ajoute les tâches du chat 1", ["lecture"]), /ne peut pas écrire/);
  assert.deepEqual((await dire("Ajoute les tâches du chat 1")).ecrits, ["Tâche ajoutée : Exemple", "Tâche ajoutée : Réserver le stand", "Tâche ajoutée : Imprimer les affiches"]);
  assert.match((await dire("Ajoute les tâches du chat 1")).texte, /0 tâche.*3 déjà/);
  await dire("Annule");
  assert.equal((await brain.tasks()).length, 0);
  await assert.rejects(dire("Lis le chat inconnu"), /Mes chats/);
  assert.deepEqual(analyser("texte libre").aFaire, []);
});

test("chats : un chat effacé emporte sa copie et ne revient ni par l'import, ni par l'extension", async () => {
  const cle = await createClient(db, "ben", ["lecture", "ecriture", "admin"]);
  const app = await buildApp(db, brain, { ref });
  const appel = (method: "POST" | "DELETE", url: string, payload?: object) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${cle}` } });
  const envoi = { titre: "Depuis la page", url: `https://claude.ai/chat/${uuid}`, messages: [{ qui: "Ben", texte: "Bonjour" }, { qui: "Claude", texte: "Bonjour !" }] };
  assert.equal((await appel("POST", "/api/chats", { ...envoi, url: "file:///etc/passwd" })).statusCode, 400);
  assert.deepEqual((await appel("POST", "/api/chats", envoi)).json(), { etat: "ajouté", messages: 2 });
  await appel("POST", "/api/chats", envoi);
  // L'export complet remplace la version lue dans la page, sans créer un deuxième souvenir.
  await importClaude(brain, { fiches: [], projets: [], memoires: [], chats: [chat()] });
  assert.equal((await garderChats(brain, [chat()], docs)).mis_a_jour, 1);
  const lignes = await db.query("SELECT id FROM memoires WHERE type = 'conversation'");
  assert.equal(lignes.length, 1);
  assert.equal((await appel("DELETE", `/api/memoires/${lignes[0].id}`)).statusCode, 200);
  assert.deepEqual(readdirSync(join(docs, "chats")), []);
  assert.equal((await garderChats(brain, [chat()], docs)).ecartes, 1);
  assert.equal((await appel("POST", "/api/chats", envoi)).statusCode, 409);
  await app.close();
});

test("tâches et planning : jours ouvrés, charge limitée, dates de Ben respectées", async () => {
  await brain.saveProject({ nom: "Flemme", statut: "en cours" });
  await brain.saveProject({ nom: "Dodo", statut: "en pause" });
  const t = (titre: string, echeance?: string, projet = "Flemme") => ({ id: titre, titre, projet, echeance, en_retard: Boolean(echeance && echeance < "2027-01-01"), priorite: "moyenne", reports: 0 });
  // Le 01/01/2027 est un vendredi.
  const p = planifier([t("retard", "2026-12-01"), t("samedi", "2027-01-02"), t("a"), t("b"), t("dort", undefined, "Dodo")], await brain.projects(), "2027-01-01", 2);
  assert.deepEqual(p.jours.map((j) => [j.jour, j.taches.map((x) => `${x.tache.titre}${x.place ? "*" : ""}`)]), [["2027-01-01", ["retard*", "a*"]], ["2027-01-02", ["samedi"]], ["2027-01-04", ["b*"]]]);
  assert.equal(p.pause, 1);

  await brain.addTask({ titre: "Vieille", echeance: "2020-01-01", projet: "Flemme" } as any, "ben");
  await brain.addTask({ titre: "Libre" } as any, "ben");
  assert.match((await dire("Mes tâches ?")).texte, /2 tâche\(s\)[\s\S]*En retard :\n• 01\/01 : Vieille \(Flemme\)[\s\S]*Sans date[^\n]*\n• Libre/);
  assert.match((await dire("Mes tâches pour Flemme ?")).texte, /1 tâche\(s\) ouverte\(s\) pour Flemme/);
  await assert.rejects(dire("Mes tâches pour Zorro ?"), /ne connais pas de projet/);
  assert.match((await dire("Planning ?")).texte, /Vieille \(Flemme\) \(proposé\)[\s\S]*agenda/);
  assert.equal((await brain.tasks()).filter((x) => x.en_retard).length, 1);
  await assert.rejects(dire("Applique le planning", ["lecture"]), /ne peut pas écrire/);
  assert.equal((await dire("Applique le planning")).ecrits.length, 2);
  assert.ok((await brain.tasks()).every((x) => x.echeance && !x.en_retard));
  await dire("Annule");
  assert.deepEqual((await brain.tasks()).map((x) => [x.titre, Boolean(x.echeance), x.reports]), [["Vieille", true, 0], ["Libre", false, 0]]);
});

test("documents créés : nom, version suivante, jamais d'écrasement, ni skill ni source de vérification", async () => {
  await brain.saveProject({ nom: "Flemme", statut: "en cours", but: "Ouvrir au printemps", prochain_pas: "Appeler Léa" });
  await brain.addTask({ titre: "Choisir | un nom", projet: "Flemme" } as any, "ben");
  await brain.remember({ contenu: "On garde le logo vert", type: "décision", projet: "Flemme" } as any, "ben");
  await assert.rejects(dire("Crée un plan d'action pour Flemme", ["lecture"]), /ne peut pas écrire/);
  const chemin = "documents/crees/FLE — Plan d'action Flemme — v1.0 — INT.md";
  assert.deepEqual((await dire("Crée un plan d'action pour Flemme")).ecrits, [`Document créé : ${chemin}`]);
  const un = lire(chemin);
  assert.match(un, /^# FLE — Plan d'action Flemme — v1\.0 — INT\n\n\| Version[\s\S]*Ouvrir au printemps[\s\S]*\| 1 \| Appeler Léa \|[\s\S]*\| 2 \| Choisir \/ un nom \| \d\d\/\d\d\/\d{4} \(proposé\)[\s\S]*On garde le logo vert[\s\S]*## Historique[\s\S]*\| 1\.0 \|.*Première version/);
  await dire("Crée un plan d'action pour Flemme");
  assert.equal(lire(chemin), un);
  const deux = lire(chemin.replace("v1.0", "v1.1"));
  assert.deepEqual([...deux.split("## Historique")[1].matchAll(/^\| (\d\.\d) \|/gm)].map((m) => m[1]), ["1.1", "1.0"]);
  assert.match((await dire("Montre Plan d'action Flemme")).texte, /v1\.1/); // la dernière version seulement
  // « Annule » ne défait pas l'action d'avant à la place du fichier.
  await assert.rejects(dire("Annule"), /n'efface pas tes fichiers/);
  assert.equal((await brain.tasks()).length, 1);

  for (const phrase of ["Crée un planning", "Crée un audit", "Crée une fiche projet pour Flemme", "Crée un document sur le logo", "Crée un plan d'action"]) assert.equal((await dire(phrase)).ecrits.length, 1, phrase);
  assert.match(lire("documents/crees/BEN — Logo — v1.0 — INT.md"), /On garde le logo vert/);
  assert.ok((await ref.liste()).filter((d) => d.chemin.startsWith("documents/crees/")).every((d) => d.genre === "document" && !d.erreur));
  assert.deepEqual((await verif.ecarts()).filter((e) => e.genre === "contradiction"), []);
  await assert.rejects(dire("Crée une fiche projet pour Zorro"), /ne connais pas de projet/);
  await assert.rejects(dire("Crée un document"), /sujet/);
  await assert.rejects(ecrireNeuf(join(dossier, chemin), "x"), /ne le remplace pas/);
  assert.ok(plusRecent("a — v1.10 — INT.md", "a — v1.9 — INT.md") > 0);
  assert.deepEqual(versionDe("x/note.md"), { cle: "x/note.md", majeure: 1, mineure: 0 });
  assert.equal(versionDe("x/note — v1.1.md").cle, "x/note.md");
});

test("compte rendu d'un chat", async () => {
  await garderChats(brain, [chat()], docs);
  await ref.actualiser();
  const { ecrits } = await dire("Crée un compte rendu du chat 1");
  const texte = lire(ecrits[0].replace("Document créé : ", ""));
  assert.match(texte, /Ben prépare un salon[\s\S]*On garde le stand[\s\S]*- Réserver le stand[\s\S]*https:\/\/claude\.ai\/chat\//);
});

test("correction : forme seulement, original intact, code et liens préservés", async () => {
  const { texte, changements } = corrigerTexte("Le  devis de la la salle est prêt : on part ? Et l'acceuil pour les gens...\n`a  :b ?` https://x.fr/a?b=c !\n```\nx  = 1 ;\n```\n| a | b |\n|---|---|");
  assert.equal(texte, "Le devis de la salle est prêt\u00a0: on part\u00a0? Et l'accueil pour les gens…\n`a  :b ?` https://x.fr/a?b=c !\n```\nx  = 1 ;\n```\n| a | b |\n|---|---|");
  assert.ok(changements.length >= 5);
  assert.deepEqual(corrigerTexte(texte).changements, []); // relancer ne change plus rien
  assert.deepEqual(corrigerTexte("The room is ready for you! Is it?").changements, []);
  assert.match(monterVersion("# A — B — v1.2 — INT\n\n| **1.2** | 01/01/2026 | x |\n\n## Historique\n\n| Version | Date | Changements |\n|---|---|---|\n| 1.2 | 01/01/2026 | avant |\n", "1.2", "1.3", "2026-12-30", "coût $& | fin"), /v1\.3 — INT[\s\S]*\*\*1\.3\*\* \| 30\/12\/2026 \| x[\s\S]*---\|\n\| 1\.3 \| 30\/12\/2026 \| coût \$& \/ fin \|\n\| 1\.2 /);

  const original = "# Devis salon\n\nLe prix de la salle est de 500 € . Livraison prévue le 01/01/2020 !\nà compléter\n\nmars, puis mars";
  await deposer("devis.md", original);
  await assert.rejects(dire("Corrige devis salon", ["lecture"]), /ne peut pas écrire/);
  const r = await dire("Corrige devis salon");
  assert.deepEqual(r.ecrits, ["Version corrigée : documents/devis — v1.1.md"]);
  assert.match(r.texte, /HT ou TTC[\s\S]*passée/);
  assert.equal(lire("documents/devis.md"), original);
  await dire("Corrige devis salon : remplace « mars » par « avril »");
  assert.match(lire("documents/devis — v1.2.md"), /avril, puis avril[\s\S]*\| 1\.2 \|.*\n\| 1\.1 \|/);
  await assert.rejects(dire("Corrige devis salon : remplace « juin » par « juillet »"), /n'est pas dans/);
  await assert.rejects(dire("Corrige Commandes et raccourcis"), /dossier documents/);
  assert.equal(readdirSync(docs).length, 3);
});

test("audit : classe ce qui manque, par projet, par document ou partout", async () => {
  await brain.saveProject({ nom: "Flemme", statut: "en cours" });
  await brain.saveProject({ nom: "Phare", statut: "en cours", but: "Éclairer", prochain_pas: "Peindre" });
  await brain.addTask({ titre: "Vieille", echeance: "2020-01-01", projet: "Phare" } as any, "ben");
  await deposer("devis.md", "# Devis\n\nPrix : 500 €");
  await deposer("copie.md", "# Devis\n\nPrix : 500 €");
  const tout = (await dire("Audit")).texte;
  assert.match(tout, /À traiter d'abord :\n• En retard[^\n]*Vieille[\s\S]*À compléter[\s\S]*Flemme : pas de prochain pas[\s\S]*Flemme : aucun but[\s\S]*Même contenu/);
  const flemme = (await dire("Audit de Flemme")).texte;
  assert.match(flemme, /^Audit de Flemme/);
  assert.doesNotMatch(flemme, /Vieille|Devis/);
  assert.match((await dire("Audit de mes documents")).texte, /sans HT ni TTC[\s\S]*2 fichier\(s\) sans nom/);
  await assert.rejects(dire("Audit de Zorro"), /ni projet ni document/);
  assert.equal(existsSync(join(docs, "crees")), false); // lire un audit n'écrit rien
});

test("un chat sans lien garde un seul fichier", async () => {
  const c = { titre: "a/b: <c>", messages: [{ qui: "Ben", texte: "Bonjour" }] };
  assert.equal(await garderChat(docs, c), "ajouté");
  assert.equal(await garderChat(docs, c), "déjà là");
  assert.match(readdirSync(join(docs, "chats"))[0], /^sans date a b c \([0-9a-f]{8}\)\.md$/);
});

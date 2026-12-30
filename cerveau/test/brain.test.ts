import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent } from "../src/agent.js";
import { buildApp } from "../src/app.js";
import { createClient, revokeClient } from "../src/auth.js";
import { Brain } from "../src/brain.js";
import { copieDuJour, exporter, importer } from "../src/copie.js";
import { embarquee, migrate, postgres, type Db } from "../src/db.js";
import { noEmbedder, type Embedder } from "../src/embed.js";
import { actualiser, GitHub, nomDepot, verifierCle } from "../src/github.js";
import { importClaude, lireExport, lireFiche, morceaux } from "../src/import-claude.js";
import { ordreDirect, ordrePas, ordreTache } from "../src/ordres.js";
import { etiquette, lireBilan, projetCite } from "../src/projets.js";
import { lireHeures, rappeler, resume } from "../src/rappels.js";
import { findSecret } from "../src/secrets.js";
import { buildSynchro, contexteDemande, contexteReponse, imageQr, iphoneLie, lierIphone, ouvrir, sceller } from "../src/synchro.js";

// TEST_DATABASE_URL : vrai PostgreSQL + pgvector (base vide). Sinon, PostgreSQL embarqué.
const dossier = mkdtempSync(join(tmpdir(), "blc-"));
const testDb = async (): Promise<Db> => (process.env.TEST_DATABASE_URL ? postgres(process.env.TEST_DATABASE_URL) : embarquee(join(dossier, "a")));

// Faux modèle : « vélo » et « bicyclette » ont le même sens, le reste est ailleurs.
const fakeEmbedder: Embedder = {
  ready: () => true,
  embed: async (text) => {
    const v = new Array(384).fill(0);
    if (/vélo|bicyclette/i.test(text)) v[0] = 1;
    else for (const c of text) v[1 + (c.codePointAt(0)! * 7) % 383] += 1;
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  },
};

// Faux Ollama : rejoue les réponses prévues et garde les demandes reçues.
const scenario: object[][] = [];
const recu: any[] = [];
let ollama: Server;

let db: Db, brain: Brain, app: Awaited<ReturnType<typeof buildApp>>, url: string;
const keys: Record<string, string> = {};
before(async () => {
  db = await testDb();
  await migrate(db);
  await migrate(db); // relançable
  brain = new Brain(db, fakeEmbedder);
  ollama = createServer(async (req, res) => {
    let corps = "";
    for await (const c of req) corps += c;
    recu.push(JSON.parse(corps));
    const flux = (scenario.shift() ?? []).map((m) => JSON.stringify({ message: m })).join("\n") + "\n";
    // Coupé n'importe où, même au milieu d'une ligne ou d'un accent.
    const octets = Buffer.from(flux);
    for (let i = 0; i < octets.length; i += 7) res.write(octets.subarray(i, i + 7));
    res.end();
  });
  await new Promise<void>((ok) => ollama.listen(0, "127.0.0.1", ok));
  const agent = new Agent(brain, `http://127.0.0.1:${(ollama.address() as any).port}`, "essai");
  app = await buildApp(db, brain, { mcp: true, agent });
  url = await app.listen({ port: 0, host: "127.0.0.1" });
  keys.lecteur = await createClient(db, "lecteur", ["lecture"]);
  keys.claude = await createClient(db, "claude", ["lecture", "ecriture"]);
  keys.ben = await createClient(db, "ben", ["lecture", "ecriture", "admin"]);
});
after(async () => {
  await app.close();
  ollama.close();
  await db.close();
  rmSync(dossier, { recursive: true, force: true });
});

async function call(who: string, method: string, path: string, body?: unknown) {
  const res = await fetch(url + path, {
    method,
    headers: { ...(keys[who] && { authorization: `Bearer ${keys[who]}` }), ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as any };
}

test("accès : clé obligatoire, droits respectés, révocation immédiate", async () => {
  assert.equal((await call("personne", "GET", "/api/contexte")).status, 401);
  assert.equal((await call("personne", "GET", "/sante")).status, 200);
  assert.equal((await call("lecteur", "POST", "/api/memoires", { contenu: "x" })).status, 403);
  assert.equal((await call("claude", "GET", "/api/propositions")).status, 403);
  keys.perdu = await createClient(db, "perdu", ["lecture"]);
  assert.equal((await call("perdu", "GET", "/api/moi")).status, 200);
  await revokeClient(db, "perdu");
  assert.equal((await call("perdu", "GET", "/api/moi")).status, 401);
});

test("retenir, doublon exact, souvenir proche, recherche par mots et par sens", async () => {
  const a = await call("claude", "POST", "/api/memoires", { contenu: "Ben se déplace à vélo.", projet: "Perso", type: "préférence" });
  assert.equal(a.status, 201);
  const again = await call("ben", "POST", "/api/memoires", { contenu: "ben se déplace  à vélo." });
  assert.equal(again.status, 200);
  assert.equal(again.data.id, a.data.id);
  const near = await call("claude", "POST", "/api/memoires", { contenu: "La bicyclette est rouge." });
  assert.equal(near.data.proches[0].id, a.data.id);
  const mots = await call("lecteur", "GET", `/api/memoires?requete=${encodeURIComponent("déplacements")}`);
  assert.equal(mots.data[0].id, a.data.id);
  const sens = await call("lecteur", "GET", `/api/memoires?requete=bicyclette&projet=perso`);
  assert.deepEqual(sens.data.map((m: any) => m.id), [a.data.id]);
});

test("les avis de Ben font remonter un souvenir", async () => {
  const x = await brain.remember({ contenu: "Hébergement alpha chez Netlify" }, "t");
  const y = await brain.remember({ contenu: "Hébergement gamma chez Netlify" }, "t");
  const ids = async () => (await brain.search({ requete: "hébergement netlify" })).map((m) => m.id).filter((i) => i === x.id || i === y.id);
  const last = (await ids())[1];
  for (let i = 0; i < 5; i++) await brain.feedback(last, true);
  assert.equal((await ids())[0], last);
});

test("sans modèle, la recherche par mots marche, puis les vecteurs se complètent", async () => {
  const b = new Brain(db, noEmbedder);
  const { id } = await b.remember({ contenu: "Le parapluie est dans l'entrée" }, "t");
  assert.equal((await b.search({ requete: "parapluies" }))[0].id, id);
  assert.equal((await b.stats()).recherche_par_sens, false);
  b.embedder = fakeEmbedder;
  assert.equal(await b.backfill(), 1);
});

test("corriger garde l'ancienne version", async () => {
  const { id } = await brain.remember({ contenu: "Réunion le lundi" }, "t");
  const { status, data } = await call("claude", "PATCH", `/api/memoires/${id}`, { contenu: "Réunion le mardi" });
  assert.equal(status, 200);
  assert.equal(data.contenu, "Réunion le mardi");
  assert.equal(data.historique.at(-1).avant.contenu, "Réunion le lundi");
  assert.equal((await call("claude", "PATCH", `/api/memoires/${id}`, { contenu: "La bicyclette est rouge." })).status, 409);
});

test("un oubli se propose, seul l'admin le valide ; l'effacement réel est admin", async () => {
  const { id } = await brain.remember({ contenu: "Info périmée unique" }, "t");
  await call("claude", "POST", `/api/memoires/${id}/oubli`, { raison: "périmé" });
  assert.equal((await call("claude", "POST", `/api/memoires/${id}/oubli`, { raison: "encore" })).data.deja_proposee, true);
  const { data } = await call("ben", "GET", "/api/propositions");
  assert.equal(data.length, 1);
  assert.equal((await call("claude", "POST", `/api/propositions/${data[0].id}`, { approuver: true })).status, 403);
  assert.equal((await call("ben", "POST", `/api/propositions/${data[0].id}`, { approuver: true })).status, 200);
  assert.ok(!(await brain.search({ requete: "périmée unique" })).some((m) => m.id === id));
  assert.equal((await call("claude", "DELETE", `/api/memoires/${id}`)).status, 403);
  assert.equal((await call("ben", "DELETE", `/api/memoires/${id}`)).status, 200);
  assert.equal((await call("ben", "GET", `/api/memoires/${id}`)).status, 404);
});

test("secrets refusés, textes ordinaires acceptés", async () => {
  for (const t of ["mot de passe : azerty123", "sk-ant-api03-abcdefghijklmnop", "4242 4242 4242 4242", "FR14 2004 1010 0505 0001 3M02 606", "postgres://ben:secret@hote/db"])
    assert.ok(findSecret(t), t);
  for (const t of ["Changer le mot de passe du wifi demain", "Appeler le 06 12 34 56 78", "PR 129 du 2026-12-30", "https://claude.ai/chat/0b6f2c1e-1111-4222-8333-444455556666"])
    assert.equal(findSecret(t), null, t);
  assert.equal((await call("claude", "POST", "/api/memoires", { contenu: "password=hunter22" })).status, 422);
});

test("tâches : reports comptés, contexte par projet", async () => {
  const { data: t } = await call("claude", "POST", "/api/taches", { titre: "Livrer", projet: "Odyssai", echeance: "2020-01-01", priorite: "haute" });
  const { data: t2 } = await call("claude", "PATCH", `/api/taches/${t.id}`, { echeance: "2020-02-01" });
  assert.equal(t2.reports, 1);
  assert.equal((await call("claude", "PATCH", `/api/taches/${t.id}`, { statut: "en cours" })).data.reports, 1);
  const { data: ctx } = await call("lecteur", "GET", "/api/contexte?projet=odyssai");
  assert.equal(ctx.projets.length, 1);
  assert.equal(ctx.taches[0].en_retard, true);
  assert.equal(ctx.taches[0].echeance instanceof Date || String(ctx.taches[0].echeance).startsWith("2020-02-01"), true);
  assert.equal((await call("claude", "POST", "/api/taches", { titre: "x", echeance: "demain" })).status, 400);
});

test("import Claude : projets, mémoire et chats ; relançable ; formats inconnus laissés de côté", async () => {
  const chat = (uuid: string, text: string, plus = {}) => ({ uuid, name: "Chat", created_at: "2026-01-02T00:00:00Z", chat_messages: [{ sender: "human", text }], ...plus });
  const d = mkdtempSync(join(dossier, "export-"));
  const ecrire = (nom: string, contenu: unknown) => (writeFileSync(join(d, nom), JSON.stringify(contenu)), join(d, nom));
  const fichiers = [
    ecrire("conversations.json", [
      chat("u1", "Aide-moi"), chat("u2", "mdp: azerty99"), chat("u3", " "),
      { ...chat("u4", ""), name: "Budget du Zeppelin", chat_messages: [{ sender: "human", text: "", content: [{ type: "text", text: "Combien ?" }] }] },
      chat("u5", "Plan", { project_uuid: "p1" }),
    ]),
    ecrire("projects.json", [
      { uuid: "p1", name: "Zeppelin", description: "Voler", prompt_template: "Sois bref.", docs: [{ filename: "plan.pdf", content: "x" }] },
      { uuid: "p0", name: "Exemple", is_starter_project: true, docs: [] },
    ]),
    ecrire("memories.json", [{ conversations_memory: "**Travail**\n\nBen construit.\n\n# Goûts\n\nLe bleu.", project_memories: { p1: "Gonflé à l'hélium." } }]),
    ecrire("autre.json", [{ x: 1 }]),
  ];
  assert.equal(spawnSync("zip", ["-qj", join(d, "tout.zip"), ...fichiers]).status, 0);
  const exp = await lireExport([join(d, "tout.zip")]);
  assert.deepEqual([exp.chats.length, exp.projets.length, exp.memoires.length, exp.inconnus], [5, 2, 1, ["tout.zip > autre.json"]]);
  assert.deepEqual(await lireExport(fichiers.slice(0, 1)).then((e) => e.chats), exp.chats);
  assert.deepEqual(await importClaude(brain, exp), { projets_crees: 1, projets_deja_la: 0, importes: 8, mis_a_jour: 0, deja_la: 0, refuses: 1, vides: 1 });
  const z = (await brain.projects()).find((p) => p.nom === "Zeppelin")!;
  assert.deepEqual([z.statut, z.but, z.alertes], ["en pause", "Voler", []]);
  const detail = await brain.project(z.id);
  assert.equal(detail.conversations.length, 2); // indiqué par Claude, ou nom dans le titre
  assert.equal(detail.notes.length, 3);
  await brain.saveProject({ nom: "Zeppelin", statut: "en cours", but: "Voler haut" });
  assert.deepEqual(await importClaude(brain, exp), { projets_crees: 0, projets_deja_la: 1, importes: 0, mis_a_jour: 0, deja_la: 8, refuses: 1, vides: 1 });
  assert.equal((await brain.projects()).find((p) => p.nom === "Zeppelin")!.but, "Voler haut");
  assert.deepEqual(morceaux("# A\n\nun\n\n**B**\n\ndeux"), ["A : un", "B : deux"]);
  assert.ok(morceaux("x".repeat(4000)).every((m) => m.length <= 1500));
});

test("projets : alertes, fiche pour Claude, classement d'un souvenir", async () => {
  const { data: p } = await call("claude", "PUT", "/api/projets", { nom: "Voilier Bleu" });
  await brain.addTask({ titre: "Poncer la coque", projet: "Voilier Bleu", echeance: "2020-01-01" }, "t");
  await db.query("UPDATE projets SET maj_le = now() - interval '20 days' WHERE id = $1", [p.id]);
  await db.query("UPDATE taches SET maj_le = now() - interval '20 days' WHERE projet_id = $1", [p.id]);
  const lu = async () => (await call("lecteur", "GET", `/api/projets/${p.id}`)).data;
  assert.deepEqual((await lu()).alertes, ["1 tâche(s) en retard", "pas de prochain pas", "sans nouvelles depuis 20 jours"]);
  const { id } = await brain.remember({ contenu: "Le mât mesure neuf mètres", type: "décision" }, "t");
  assert.equal((await call("lecteur", "PUT", `/api/memoires/${id}/projet`, { projet: "Voilier Bleu" })).status, 403);
  assert.equal((await call("claude", "PUT", `/api/memoires/${id}/projet`, { projet: "voilier bleu" })).data.projet, "Voilier Bleu");
  assert.equal((await lu()).decisions[0].id, id);
  const fiche = await (await fetch(`${url}/api/projets/${p.id}/fiche`, { headers: { authorization: `Bearer ${keys.lecteur}` } })).text();
  assert.match(fiche, /Poncer la coque, pour le 01\/01\/2020, en retard/);
  assert.match(fiche, /mât mesure neuf/);
  assert.match(fiche, /^Projet : Voilier Bleu$/m);
  assert.equal((await call("claude", "PUT", `/api/memoires/${id}/projet`, { projet: null })).data.projet, null);
  assert.equal((await call("lecteur", "GET", "/api/projets/00000000-0000-4000-8000-000000000000")).status, 404);
});

test("bilan rapporté d'un chat : montré d'abord, appliqué une seule fois", async () => {
  const texte = "```\n**Projet :** Voilier Bleu\nStatut : En cours\n- Prochain pas : acheter la peinture\n- **Décision** : coque en bleu nuit\nTâche : vernir le pont pour le 05/01/2030\nTerminé : poncer la coque\nTerminé : inexistante\nNote : aucune\nVoilà pour aujourd'hui !\n```";
  const envoyer = (plus = {}) => call("claude", "POST", "/api/bilan", { texte, ...plus });
  const vu = await envoyer();
  assert.deepEqual(vu.data.changements, ["Prochain pas : acheter la peinture", "Décision : coque en bleu nuit", "Tâche : vernir le pont (05/01/2030)", "Terminée : Poncer la coque"]);
  assert.equal(vu.data.ignorees.length, 2);
  const titres = async () => (await brain.tasks("Voilier Bleu")).map((t) => t.titre);
  assert.deepEqual(await titres(), ["Poncer la coque"]); // la vérification n'écrit rien
  assert.equal((await envoyer({ appliquer: true })).data.applique, true);
  assert.deepEqual(await titres(), ["vernir le pont"]);
  await envoyer({ appliquer: true });
  assert.deepEqual(await titres(), ["vernir le pont"]);
  const p = (await brain.projects()).find((x) => x.nom === "Voilier Bleu")!;
  assert.deepEqual([p.prochain_pas, p.souvenirs], ["acheter la peinture", 1]);
  assert.equal((await call("lecteur", "POST", "/api/bilan", { texte })).status, 403);
  assert.equal((await call("claude", "POST", "/api/bilan", { texte: "Décision : x" })).status, 400);
  assert.equal((await call("claude", "POST", "/api/bilan", { texte: texte + "\nNote : mot de passe : azerty123", appliquer: true })).status, 422);
  assert.equal(lireBilan("Statut : bof", "2026-12-30", "X").ignorees.length, 1);
});

test("discuter : projets cités, étiquettes, prochain pas", async () => {
  const projets = [{ nom: "Flemme" }, { nom: "Flemme Manager" }, { nom: "Été" }];
  assert.equal(projetCite("Où en est flemme manager ?", projets)?.nom, "Flemme Manager");
  assert.equal(projetCite("Quel flemmard", projets), undefined);
  assert.deepEqual(etiquette("Tâche : appeler Léa pour demain #flemme", projets), { texte: "Tâche : appeler Léa pour demain", projet: "Flemme" });
  assert.deepEqual(etiquette("Retiens que le ticket est #12", projets), { texte: "Retiens que le ticket est #12" });
  assert.deepEqual(ordrePas("Prochain pas de Flemme : appeler Léa"), { projet: "Flemme", pas: "appeler Léa" });
  const seul = new Agent(brain, "http://127.0.0.1:1", "aucun");
  const dire = async (content: string, droits: any = ["lecture", "ecriture"]) => {
    for await (const e of seul.discuter([{ role: "user", content }], { nom: "ben", droits }, new AbortController().signal)) return e as any;
  };
  assert.equal((await dire("Tâche : hisser la voile #voilier bleu")).texte, "Tâche ajoutée : hisser la voile · Voilier Bleu");
  assert.equal((await dire("Prochain pas du projet Voilier Bleu : partir")).type, "ecrit");
  await assert.rejects(dire("Prochain pas de Inconnu : x"), /ne connais pas/);
  await assert.rejects(dire("Prochain pas de Voilier Bleu : x", ["lecture"]), /ne peut pas écrire/);
  assert.match((await dire("Quel est l'état du voilier bleu ?")).texte, /Prochain pas : partir[\s\S]*hisser la voile/);
  assert.doesNotMatch((await dire("Les tâches du voilier bleu ?")).texte, /ficus/);
  assert.match((await dire("Mes projets ?")).texte, /Voilier Bleu \(en cours\) → partir/);
});

test("MCP : outils filtrés par droit, écriture puis recherche", async () => {
  const connect = async (who: string) => {
    const c = new McpClient({ name: "test", version: "1" });
    await c.connect(new StreamableHTTPClientTransport(new URL(url + "/mcp"), { requestInit: { headers: { authorization: `Bearer ${keys[who]}` } } }) as any);
    return c;
  };
  const reader = await connect("lecteur");
  assert.ok(!(await reader.listTools()).tools.some((t) => t.name === "retenir"));
  const claude = await connect("claude");
  assert.equal((await claude.listTools()).tools.length, 12);
  const text = (r: any) => r.content[0].text as string;
  const { id } = JSON.parse(text(await claude.callTool({ name: "retenir", arguments: { contenu: "Décision : tout passe par le cerveau", type: "décision" } })));
  const found = JSON.parse(text(await claude.callTool({ name: "chercher", arguments: { requete: "décision cerveau" } })));
  assert.equal(found[0].id, id);
  assert.equal(found[0].origine, "claude");
  const refused = await claude.callTool({ name: "retenir", arguments: { contenu: "mdp = azerty99" } });
  assert.equal(refused.isError, true);
  await assert.rejects(new McpClient({ name: "x", version: "1" }).connect(new StreamableHTTPClientTransport(new URL(url + "/mcp")) as any));
  await reader.close();
  await claude.close();
});

async function discuter(who: string, texte: string) {
  const res = await fetch(url + "/api/discuter", {
    method: "POST",
    headers: { authorization: `Bearer ${keys[who]}`, "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: texte }] }),
  });
  return (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
}
const outil = (name: string, args: object) => ({ content: "", tool_calls: [{ function: { name, arguments: args } }] });

test("agent local : utilise la mémoire, se corrige, répond au fil de l'eau", async () => {
  recu.length = 0;
  scenario.push([outil("retenir", { contenu: "" })], [outil("retenir", { contenu: "Le cerveau tourne en local", type: "décision" })], [{ content: "C'est " }, { content: "noté, à été." }]);
  const ev = await discuter("claude", "Tout est local maintenant");
  assert.deepEqual(ev.map((e) => e.type), ["ecrit", "texte", "texte", "fin"]);
  assert.equal(ev[2].texte, "noté, à été.");
  assert.match(recu[1].messages.at(-1).content, /arguments invalides/);
  assert.equal((await brain.search({ requete: "cerveau local" }))[0].contenu, "Le cerveau tourne en local");
});

test("agent local : une clé de lecture ne peut rien écrire, même si le modèle essaie", async () => {
  recu.length = 0;
  scenario.push([outil("retenir", { contenu: "Écriture interdite zzz" })], [{ content: "Impossible." }]);
  await discuter("lecteur", "Note ça");
  assert.ok(!recu[0].tools.some((o: any) => o.function.name === "retenir"));
  assert.match(recu[1].messages.at(-1).content, /outil inconnu/);
  assert.equal((await db.query("SELECT 1 FROM memoires WHERE contenu LIKE '%zzz%'")).length, 0);
});

test("agent local : « retiens » n'a pas besoin du modèle, et la mémoire est fournie d'office", async () => {
  assert.deepEqual(ordreDirect("Retiens cette décision : on garde tout"), { type: "décision", contenu: "On garde tout" });
  assert.deepEqual(ordreDirect("retiens que Léa arrive mardi"), { type: "note", contenu: "Léa arrive mardi" });
  assert.equal(ordreDirect("Retiens qu’il pleut")?.contenu, "Il pleut");
  assert.equal(ordreDirect("Tu retiens quoi de moi ?"), null);
  assert.equal(ordreDirect("Retiens-tu mes projets ?"), null);
  recu.length = 0;
  const ev = await discuter("claude", "Retiens que le girafon habite à Nantes");
  assert.deepEqual(ev.map((e) => e.type), ["ecrit", "fin"]);
  assert.equal(recu.length, 0);
  assert.equal((await discuter("lecteur", "Retiens que non")).at(-1).type, "erreur");
  scenario.push([{ content: "À Nantes." }]);
  await discuter("claude", "Où habite le girafon ?");
  assert.match(recu[0].messages.at(-1).content, /girafon habite à Nantes/);
});

test("agent local : une question n'écrit rien, modifier une tâche demande confirmation", async () => {
  recu.length = 0;
  const { id } = await brain.addTask({ titre: "Peindre le portail" }, "t");
  scenario.push([outil("maj_tache", { id, statut: "terminée" })], [{ content: "✓ Fait" }]);
  const q = await discuter("claude", "Et le portail ?");
  assert.deepEqual(q.map((e) => e.type), ["texte", "fin"]);
  assert.equal(q[0].texte, " Fait");
  assert.deepEqual(recu[0].tools.map((o: any) => o.function.name), ["chercher"]);
  scenario.push([outil("maj_tache", { id, statut: "terminée" })], [{ content: "À confirmer." }]);
  const p = await discuter("claude", "J'ai fini le portail.");
  assert.deepEqual(p[0], { type: "proposer", texte: "Peindre le portail → terminée", tache: id, maj: { statut: "terminée" } });
  assert.equal((await brain.tasks()).find((t) => t.id === id)?.statut, "à faire");
});

test("agent local : s'arrête s'il tourne en rond, signale un modèle éteint", async () => {
  recu.length = 0;
  for (let i = 0; i < 6; i++) scenario.push([outil("chercher", { requete: "x" })]);
  assert.equal((await discuter("lecteur", "Boucle")).at(-1).type, "fin");
  assert.equal(recu.length, 4);
  assert.equal(recu[3].tools.length, 0);
  scenario.length = 0;
  const eteint = new Agent(brain, "http://127.0.0.1:1", "essai");
  await assert.rejects(async () => {
    for await (const _ of eteint.discuter([{ role: "user", content: "x" }], { nom: "t", droits: ["lecture"] }, new AbortController().signal));
  }, /ne répond pas/);
});

test("connecteur externe fermé par défaut, interface sans ressource extérieure", async () => {
  const ferme = await buildApp(db, brain);
  assert.equal((await ferme.inject({ method: "POST", url: "/mcp", headers: { authorization: `Bearer ${keys.ben}` } })).statusCode, 404);
  const page = await ferme.inject("/");
  assert.equal(page.statusCode, 200);
  assert.match(page.headers["content-security-policy"] as string, /connect-src 'self'/);
  // Tout ce que la page, le manifeste et la feuille de style citent est bien servi.
  const css = await app.inject({ url: "/identite.css" });
  const manifeste = await app.inject({ url: "/manifest.webmanifest" });
  const cites = [page.body, css.body, manifeste.body].flatMap((t) => [...t.matchAll(/(?:href="|src="|"src": "|url\()(\/[\w.-]+\.\w+)/g)].map((m) => m[1]));
  assert.ok(cites.length >= 12);
  // Une seule vérité pour les couleurs, espaces et arrondis : identite/tokens.json.
  const jetons = JSON.parse(readFileSync(new URL("../../identite/tokens.json", import.meta.url), "utf8"));
  for (const { name, value: v } of [...jetons.color.tokens, ...jetons.spacing.tokens, ...jetons.radius.tokens])
    assert.ok(css.body.includes(`  --${name}: ${typeof v === "string" ? v : `light-dark(${v.clair}, ${v.sombre})`};`), `jeton différent : ${name}`);
  for (const f of new Set(cites)) {
    const r = await app.inject({ url: f });
    assert.equal(r.statusCode, 200, f);
    if (f.endsWith(".png")) assert.equal(r.headers["content-type"], "image/png");
  }
  assert.doesNotMatch(page.body, /https?:\/\//);
  await ferme.close();
});

test("tâches dictées : dates comprises, dates impossibles laissées telles quelles", () => {
  const le = (s: string) => ordreTache(s, "2026-12-30"); // un mercredi
  assert.deepEqual(le("Tâche : appeler Léa pour demain"), { titre: "appeler Léa", echeance: "2026-12-31" });
  assert.deepEqual(le("ajoute une tâche : payer l'eau avant le 05/01."), { titre: "payer l'eau", echeance: "2027-01-05" });
  assert.deepEqual(le("Tâche: sport mercredi"), { titre: "sport", echeance: "2027-01-06" });
  assert.deepEqual(le("Tâche : ranger"), { titre: "ranger" });
  assert.deepEqual(le("Tâche : fêter le 31/02"), { titre: "fêter le 31/02" });
  assert.equal(le("Quelle tâche faire ?"), null);
});

test("sans modèle de langage : répond avec la mémoire elle-même", async () => {
  const seul = new Agent(brain, "http://127.0.0.1:1", "aucun");
  const dire = async (content: string) => {
    const ev = [];
    for await (const e of seul.discuter([{ role: "user", content }], { nom: "ben", droits: ["lecture", "ecriture"] }, new AbortController().signal)) ev.push(e);
    return ev;
  };
  assert.equal((await dire("Tâche : arroser le ficus pour demain"))[0].type, "ecrit");
  assert.match(((await dire("Mes tâches ?"))[0] as any).texte, /arroser le ficus/);
  assert.match(((await dire("Où habite le girafon ?"))[0] as any).texte, /girafon habite à Nantes/);
});

test("copie : tout se recharge ailleurs, refus si l'installation n'est pas vide", async () => {
  const copie = JSON.parse(JSON.stringify(await exporter(db)));
  const autre = await embarquee(join(dossier, "b"));
  await migrate(autre);
  const bilan = await importer(autre, copie);
  assert.ok(bilan.memoires > 5 && bilan.taches > 0 && bilan.historique > 0);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...(await exporter(autre)), le: 0 })), { ...copie, le: 0 });
  await assert.rejects(importer(autre, copie), /déjà des données/);
  const b2 = new Brain(autre, fakeEmbedder);
  assert.equal(await b2.backfill(), copie.memoires.filter((m: any) => m.statut === "active").length);
  await copieDuJour(autre, join(dossier, "copies"));
  assert.equal(readdirSync(join(dossier, "copies")).length, 1);
  await autre.close();
});

test("base embarquée : verrou exclusif, repris après un arrêt brutal, données conservées", async () => {
  const d = join(dossier, "c");
  const un = await embarquee(d);
  await migrate(un);
  await new Brain(un, noEmbedder).remember({ contenu: "Persistant" }, "t");
  await un.close();
  const premier = await embarquee(d);
  await assert.rejects(embarquee(d), /déjà ouvert/);
  await premier.close();
  // Arrêt brutal : un autre programme meurt en laissant son verrou derrière lui.
  spawnSync(process.execPath, ["-e", "require('net').createServer().listen(process.argv[1], () => process.kill(process.pid, 'SIGKILL'))", join(d, "verrou")]);
  assert.ok(readdirSync(d).includes("verrou"));
  const deux = await embarquee(d);
  assert.equal((await new Brain(deux, noEmbedder).search({ requete: "persistant" })).length, 1);
  await deux.close();
});

test("rappels : un par créneau, rien si rien à dire, rattrapage au réveil", async () => {
  const base = await embarquee(join(dossier, "r"));
  await migrate(base);
  const b = new Brain(base, noEmbedder);
  const envois: string[] = [];
  const passer = (iso: string) => rappeler(base, b, lireHeures("18:00, 08:30"), "Europe/Paris", async (t, x) => void envois.push(`${t} | ${x}`), new Date(iso));
  assert.equal(await passer("2026-12-30T08:00:00Z"), false); // 9 h, aucune tâche
  await b.addTask({ titre: "Trier", echeance: "2026-12-31" }, "t");
  await b.addTask({ titre: "Sans date" }, "t");
  assert.equal(await passer("2026-12-31T07:29:00Z"), false); // 8 h 29 à Paris
  assert.equal(await passer("2026-12-31T07:30:00Z"), true);
  assert.equal(await passer("2026-12-31T07:31:00Z"), false);
  assert.equal(await passer("2026-12-31T20:00:00Z"), true); // réveil à 21 h : créneau de 18 h
  assert.equal(await passer("2027-01-02T09:00:00Z"), true);
  assert.deepEqual(envois, ["Ben Le Clone : 1 pour aujourd'hui | Trier", "Ben Le Clone : 1 pour aujourd'hui | Trier", "Ben Le Clone : 1 en retard | Trier"]);
  await b.saveProject({ nom: "Dormeur" });
  envois.length = 0;
  assert.equal(await passer("2027-01-04T08:00:00Z"), true); // lundi matin : tâches, puis projets
  assert.deepEqual(envois, ["Ben Le Clone : 1 en retard | Trier", "Ben Le Clone : 1 projet(s) à relancer | Dormeur : pas de prochain pas"]);
  await base.close();
  assert.match(resume([{ titre: "Gros", echeance: "2026-01-01", reports: 3 }], "2026-01-02")!.texte, /reportée 3 fois/);
  assert.throws(() => lireHeures("8h30"), /format/);
});

test("mode d'emploi : 9 parties, versions cohérentes, commandes réelles, page affichée", async () => {
  const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const guide = lire("MODE-EMPLOI.md");
  const parties = [...guide.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(parties.map((p) => p.split(".")[0]), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Historique"]);
  const titre = guide.match(/^# BLC — .+ — v(\d+\.\d+) — INT$/m)?.[1];
  const tete = guide.match(/^\| \*\*(\d+\.\d+)\*\* \| (\S+) \|/m);
  const versions = [...guide.split("## Historique")[1].matchAll(/^\| (\d+\.\d+) \| (\S+) \|/gm)];
  assert.ok(titre);
  assert.deepEqual([tete?.[1], tete?.[2]], [titre, versions[0][2]]);
  assert.equal(versions[0][1], titre);
  const rang = (v: string) => v.split(".").reduce((n, x) => n * 1000 + Number(x), 0);
  versions.slice(1).forEach((v, i) => assert.ok(rang(v[1]) < rang(versions[i][1]), `version ${v[1]} mal rangée`));
  const cli = lire("src/cli.ts");
  for (const [, c] of guide.matchAll(/BenLeClone\/benleclone (\w[\w-]*)/g)) assert.ok(cli.includes(`commande === "${c}"`), `commande inconnue : ${c}`);
  const page = await fetch(url + "/mode-emploi");
  assert.equal(page.status, 200);
  const html = await page.text();
  for (let i = 1; i <= 10; i++) assert.ok(html.includes(`id="p${i}"`) && html.includes(`href="#p${i}"`));
});

test("GitHub : lecture seule, activité et alertes du projet, erreurs claires, clé hors des copies", async () => {
  const vus: string[] = [];
  let panne = 0;
  const faux = createServer((req, res) => {
    vus.push(`${req.method} ${req.headers.authorization}`);
    if (panne) return void res.writeHead(panne).end("{}");
    const u = req.url!;
    const pr = (number: number, plus = {}) => ({ number, title: `PR ${number}`, draft: false, created_at: "2026-01-01T00:00:00Z", merged_at: null, ...plus });
    if (u.startsWith("/repos/ben/vide/commits")) return void res.writeHead(409).end("{}");
    const corps = u.includes("/commits")
      ? [{ commit: { message: "Ajout du mât\n\ndétails", committer: { date: "2026-02-01T00:00:00Z" } } }]
      : u.includes("state=open") ? [pr(3), pr(4, { draft: true })]
      : u.includes("state=closed") ? [pr(1, { merged_at: "2026-01-02T00:00:00Z" }), pr(2)]
      : { pushed_at: new Date().toISOString(), open_issues_count: 5 };
    res.end(JSON.stringify(corps));
  });
  await new Promise<void>((ok) => faux.listen(0, "127.0.0.1", ok));
  const g = new GitHub("cle-test", `http://127.0.0.1:${(faux.address() as any).port}`);
  try {
    const { data: p } = await call("claude", "PUT", "/api/projets", { nom: "Code", prochain_pas: "x" });
    await db.query("UPDATE projets SET maj_le = now() - interval '30 days' WHERE id = $1", [p.id]);
    const lu = async () => (await call("lecteur", "GET", `/api/projets/${p.id}`)).data;
    assert.deepEqual((await lu()).alertes, ["sans nouvelles depuis 30 jours"]);
    const choisir = (depots: string[], qui = "claude", id = p.id) => call(qui, "PUT", `/api/projets/${id}/depots`, { depots });
    assert.equal((await choisir(["ben/site"], "lecteur")).status, 403);
    assert.equal((await choisir(["pas un depot"])).status, 400);
    assert.equal((await choisir(["https://github.com/ben/site.git", "ben/vide"])).status, 200);
    assert.deepEqual(await actualiser(db, g, p.id), { lus: 2, erreurs: [] });
    const apres = await lu();
    assert.deepEqual(apres.alertes, ["2 PR ouverte(s) depuis plus de 7 jours"]); // une par dépôt, sans les brouillons
    assert.deepEqual([apres.jours_sans_activite, apres.depots[0].etat.issues, apres.depots[0].etat.commits[0].titre], [0, 3, "Ajout du mât"]);
    assert.deepEqual(apres.depots[0].etat.fusionnees.map((x: any) => x.numero), [1]);
    assert.deepEqual(apres.depots[1].etat.commits, []);
    const fiche = await (await fetch(`${url}/api/projets/${p.id}/fiche`, { headers: { authorization: `Bearer ${keys.lecteur}` } })).text();
    assert.match(fiche, /Code \(ben\/site\) :\n- PR n° 3 ouverte le 01\/01\/2026 : PR 3/);
    assert.ok(vus.every((v) => v === "GET Bearer cle-test"));

    panne = 401;
    assert.match((await actualiser(db, g)).erreurs[0], /refusée ou expirée/);
    assert.equal((await lu()).depots[0].etat.issues, 3); // l'état précédent reste
    const { data: q } = await call("claude", "PUT", "/api/projets", { nom: "Autre code" });
    assert.equal((await choisir(["Ben/Site"], "claude", q.id)).status, 409);
    const copie = JSON.stringify(await exporter(db));
    assert.match(copie, /ben\/site/);
    assert.doesNotMatch(copie, /cle-test/);
    assert.equal((await choisir([])).data.depots.length, 0);
  } finally {
    faux.close();
  }
  for (const n of ["ben/..", "ben/a/b", "a b/c", "../x"]) assert.throws(() => nomDepot(n), /pas un dépôt/);
  assert.throws(() => verifierCle("ghp_" + "a".repeat(36)), /github_pat_/);
});

test("iPhone : échanges chiffrés, actions appliquées une fois, refus rendus, accès révocable", async () => {
  assert.equal(await iphoneLie(db), false);
  const lien = new URL(await lierIphone(db, "iphone", "http://mac.local:8788"));
  assert.equal(await iphoneLie(db), true);
  // Pas encore scanné : la même commande redonne le même code, en image.
  assert.equal(await lierIphone(db, "iphone", "http://mac.local:8788"), lien.href);
  assert.equal((await imageQr(lien.href)).subarray(1, 4).toString(), "PNG");
  const [id, cle] = [lien.searchParams.get("i")!, Buffer.from(lien.searchParams.get("c")!, "base64url")];
  const porte = await buildSynchro(db, brain);
  const poster = (payload: object) => porte.inject({ method: "POST", url: "/synchro", payload });
  const envoyer = async (operations: object[]) => {
    const boite = sceller(JSON.stringify({ operations }), cle, contexteDemande(id));
    const res = await poster({ id, boite });
    assert.equal(res.statusCode, 200, res.body);
    return JSON.parse(ouvrir(res.json().boite, cle, contexteReponse(id, boite)));
  };
  const u = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
  const actions = [
    { id: u(10), action: "projet", projet: "Phare", prochain_pas: "peindre" },
    { id: u(11), action: "retenir", cible: u(21), contenu: "Le phare a cent marches", genre: "fait", projet: "Phare" },
    { id: u(12), action: "corriger", cible: u(21), contenu: "Le phare a cent dix marches" },
    { id: u(13), action: "tache", cible: u(22), titre: "Monter", projet: "Phare", echeance: "2020-01-01" },
    { id: u(14), action: "maj_tache", cible: u(22), echeance: "2030-01-01" },
    { id: u(15), action: "retenir", cible: u(23), contenu: "mot de passe : azerty123" },
    { id: u(16), action: "effacer", cible: u(21) },
  ];
  const un = await envoyer(actions);
  assert.deepEqual(un.refus.map((r: any) => r.id), [u(15), u(16)]);
  const deux = await envoyer(actions); // réponse perdue en route : le téléphone renvoie tout
  assert.deepEqual(deux, un);
  const { taches, souvenirs, projets } = deux.instantane;
  assert.deepEqual(taches.find((t: any) => t.id === u(22)), { id: u(22), titre: "Monter", projet: "Phare", echeance: "2030-01-01", priorite: "moyenne", statut: "à faire", reports: 1 });
  assert.equal(souvenirs.find((m: any) => m.id === u(21)).contenu, "Le phare a cent dix marches");
  assert.equal(projets.find((p: any) => p.nom === "Phare").prochain_pas, "peindre");

  const boite = sceller("{}", cle, contexteDemande(id));
  for (const faux of [{ id, boite: sceller("{}", Buffer.alloc(32), contexteDemande(id)) }, { id: u(99), boite }, { id, boite: "AAAA" }, {}])
    assert.equal((await poster(faux)).statusCode, 403);
  assert.equal((await porte.inject("/")).statusCode, 404);
  assert.equal((await porte.inject("/api/moi")).statusCode, 404);
  assert.doesNotMatch(JSON.stringify(await exporter(db)), new RegExp(cle.toString("base64").slice(0, 20).replace(/[+/]/g, ".")));
  await revokeClient(db, "iphone");
  assert.equal((await poster({ id, boite })).statusCode, 403);
  await porte.close();
});

test("import Claude : fiches de mémoire et résumés de chats (format de fin 2026)", async () => {
  const fiche = (path: string, entete: string, corps: string) => ({ path, content: `---\n${entete}\n---\n\n${corps}\n` });
  const kayak = fiche("/areas/club-kayak.md", 'name: club-kayak\ndescription: Un club\naliases: [club kayak, Club&Kayak, pagaie]', "- [stated] Le hangar est à [[lyon-ville]] [s:9ab4cde5fa3bc584]\n- [inferred] Dix membres [s:9ab4cde5fa3bc584,s:0000cde5fa3bc584]\n## History\n- [stated] Créé en mai [s:9ab4cde5fa3bc584]");
  assert.deepEqual(lireFiche(kayak), { projet: true, nom: "Club&Kayak", alias: ["club-kayak", "club kayak", "Club&Kayak", "pagaie"], but: "Un club", idees: ["Le hangar est à lyon-ville", "(déduit par Claude) Dix membres", "Historique : Créé en mai"] });
  await brain.saveProject({ nom: "Serre", statut: "en cours" });
  const chat = (n: number, name: string, summary: string) => ({ uuid: `k${n}`, name, summary, created_at: "2026-12-01T00:00:00Z", chat_messages: [{ sender: "human", text: `demande ${n}` }] });
  const chats = [chat(1, "Budget pagaie", "**Bilan** ok"), chat(2, "Divers", "Parle du club kayak"), chat(3, "Mélange", "club kayak et serre")];
  const dossierExp = mkdtempSync(join(dossier, "fiches-"));
  const f = join(dossierExp, "m.json");
  writeFileSync(f, JSON.stringify({ account_uuid: "x", memory_files: [kayak, fiche("/areas/ma-serre.md", "name: ma-serre\naliases: [Serre]", "- [stated] Des tomates"), fiche("/people/lea.md", "name: lea", "- [stated] Aime le thé")] }));
  const lu = await lireExport([f]);
  assert.deepEqual([lu.fiches.length, lu.inconnus], [3, []]);
  const importer = () => importClaude(brain, { ...lu, chats });
  assert.deepEqual(await importer(), { projets_crees: 1, projets_deja_la: 1, importes: 8, mis_a_jour: 0, deja_la: 0, refuses: 0, vides: 0 });
  const projets = await brain.projects();
  const k = await brain.project(projets.find((p) => p.nom === "Club&Kayak")!.id);
  assert.deepEqual([k.statut, k.notes.length, k.conversations.map((c: any) => c.source_url.slice(-2)).sort()], ["en pause", 3, ["k1", "k2"]]);
  assert.equal((await brain.project(projets.find((p) => p.nom === "Serre")!.id)).notes[0].contenu, "Des tomates");
  // Le chat 1 a continué ; Ben a corrigé le 2 : l'un est mis à jour, l'autre respecté.
  await brain.correct(k.conversations.find((c: any) => c.source_url.endsWith("k2")).id, "Ma version", "ben");
  chats[0].summary = "Nouveau résumé";
  chats[1].summary = "Autre";
  assert.deepEqual(await importer(), { projets_crees: 0, projets_deja_la: 2, importes: 0, mis_a_jour: 1, deja_la: 7, refuses: 0, vides: 0 });
  const textes = (await brain.project(k.id)).conversations.map((c: any) => c.contenu).join("|");
  assert.match(textes, /Nouveau résumé/);
  // Une note corrigée, une note et un chat oubliés : rien de tout cela ne revient.
  const notes = (await brain.project(k.id)).notes;
  await brain.correct(notes[0].id, "Note revue", "ben");
  await db.query("UPDATE memoires SET statut = 'oubliée' WHERE id = $1 OR source_url LIKE '%/k3'", [notes[1].id]);
  // Effacés : une note déjà corrigée et un chat. Ni le texte d'origine ni le chat ne reviennent, et il n'en reste aucun texte.
  await brain.erase(notes[0].id);
  await brain.erase(k.conversations.find((c: any) => c.source_url.endsWith("k1")).id);
  assert.deepEqual(await importer(), { projets_crees: 0, projets_deja_la: 2, importes: 0, mis_a_jour: 0, deja_la: 8, refuses: 0, vides: 0 });
  assert.match(textes, /Ma version/);
});

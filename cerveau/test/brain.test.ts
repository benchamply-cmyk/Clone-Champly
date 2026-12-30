import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent, ordreDirect, ordreTache } from "../src/agent.js";
import { buildApp } from "../src/app.js";
import { createClient, revokeClient } from "../src/auth.js";
import { Brain } from "../src/brain.js";
import { copieDuJour, exporter, importer } from "../src/copie.js";
import { embarquee, migrate, postgres, type Db } from "../src/db.js";
import { noEmbedder, type Embedder } from "../src/embed.js";
import { importClaude } from "../src/import-claude.js";
import { lireHeures, rappeler, resume } from "../src/rappels.js";
import { findSecret } from "../src/secrets.js";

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

test("import Claude : relançable, vides et secrets écartés", async () => {
  const chat = (uuid: string, text: string) => ({ uuid, name: "Chat", created_at: "2026-01-02T00:00:00Z", chat_messages: [{ sender: "human", text }] });
  const data = [chat("u1", "Aide-moi sur Troctroc"), chat("u2", "mdp: azerty99"), chat("u3", " ")];
  assert.deepEqual(await importClaude(brain, data), { importes: 1, deja_la: 0, refuses: 1, vides: 1 });
  assert.equal((await importClaude(brain, data)).deja_la, 1);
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
  assert.deepEqual(envois, ["BenLeClone : 1 pour aujourd'hui | Trier", "BenLeClone : 1 pour aujourd'hui | Trier", "BenLeClone : 1 en retard | Trier"]);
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

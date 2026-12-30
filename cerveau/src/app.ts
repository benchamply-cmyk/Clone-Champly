import { readFile } from "node:fs/promises";
import rateLimit from "@fastify/rate-limit";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import Fastify, { type FastifyRequest } from "fastify";
import { ZodError, type ZodType } from "zod";
import type { Agent, Moyens } from "./agent.js";
import { avancement } from "./avancement.js";
import { authenticate, type Client, type Droit } from "./auth.js";
import { BrainError, type Brain } from "./brain.js";
import type { Db } from "./db.js";
import { actualiser, GitHub, lireCle, nomDepot } from "./github.js";
import { mcpServer } from "./mcp.js";
import { pageModeEmploi } from "./mode-emploi.js";
import { fiche, traiterBilan } from "./projets.js";
import { garderChat, retirerChat } from "./chats.js";
import { lancer } from "./competences.js";
import { schemas as s } from "./schemas.js";

declare module "fastify" {
  interface FastifyRequest { client: Client }
  interface FastifyContextConfig { droit?: Droit; public?: boolean }
}

export async function buildApp(db: Db, brain: Brain, opts: { logger?: boolean; trustProxy?: boolean; mcp?: boolean; agent?: Agent; github?: () => Promise<GitHub | null> } & Moyens = {}) {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: opts.trustProxy ?? false, bodyLimit: 256 * 1024 });
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });
  app.decorateRequest("client");

  // Tout est fermé par défaut : une route sans droit déclaré exige admin.
  app.addHook("preHandler", async (req, reply) => {
    if (req.routeOptions.config.public) return;
    const client = await authenticate(db, req.headers.authorization);
    if (!client) return reply.code(401).send({ erreur: "Clé absente, inconnue ou révoquée." });
    const droit = req.routeOptions.config.droit ?? "admin";
    if (!client.droits.includes(droit)) return reply.code(403).send({ erreur: `Cette clé n'a pas le droit « ${droit} ».` });
    req.client = client;
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof BrainError) return reply.code(err.status).send({ erreur: err.message });
    if (err instanceof ZodError) return reply.code(400).send({ erreur: err.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ") });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ erreur: err.message });
    req.log.error(err);
    return reply.code(500).send({ erreur: "Erreur interne." });
  });

  // Tout ce qu'une demande modifie est noté ensemble, pour pouvoir l'annuler d'un coup.
  app.addHook("onRoute", (route) => {
    if (route.method === "GET" || route.method === "HEAD") return;
    const traiter = route.handler;
    route.handler = function (req, reply) {
      return req.client ? brain.journal.pour(req.client.nom, () => traiter.call(this, req, reply)) : traiter.call(this, req, reply);
    };
  });

  const lecture = { config: { droit: "lecture" as const } };
  const ecriture = { config: { droit: "ecriture" as const } };
  const body = <T>(schema: ZodType<T>, req: FastifyRequest) => schema.parse(req.body ?? {});
  const query = <T>(schema: ZodType<T>, req: FastifyRequest) => schema.parse(req.query);
  const id = (req: FastifyRequest) => s.id.parse(req.params).id;

  app.get("/sante", { config: { public: true } }, async () => {
    await db.query("SELECT 1");
    return { ok: true };
  });

  // L'interface : fichiers du serveur, aucune ressource extérieure (imposé au navigateur par la CSP).
  for (const [url, fichier, type] of [
    ["/", "index.html", "text/html"],
    ["/app.js", "app.js", "text/javascript"],
    ["/texte.js", "texte.js", "text/javascript"],
    ["/manifest.webmanifest", "manifest.webmanifest", "application/manifest+json"],
    ["/icone.svg", "icone.svg", "image/svg+xml"],
    ["/icone-192.png", "icone-192.png", "image/png"],
    ["/icone-512.png", "icone-512.png", "image/png"],
    ["/icone-masquable.png", "icone-masquable.png", "image/png"],
    ["/icone-apple.png", "icone-apple.png", "image/png"],
    ["/avatar-ben.svg", "avatar-ben.svg", "image/svg+xml"],
    ["/avatar-clone.svg", "avatar-clone.svg", "image/svg+xml"],
    ["/avatar-duo.svg", "avatar-duo.svg", "image/svg+xml"],
    ["/identite.css", "identite.css", "text/css"],
    ["/vt323.woff2", "vt323.woff2", "font/woff2"],
    ["/jetbrains-400.woff2", "jetbrains-400.woff2", "font/woff2"],
    ["/jetbrains-700.woff2", "jetbrains-700.woff2", "font/woff2"],
    ["/mode-emploi", null, "text/html"],
  ] as const) {
    const contenu = fichier ? await readFile(new URL(`../web/${fichier}`, import.meta.url)) : await pageModeEmploi();
    app.get(url, { config: { public: true } }, async (_req, reply) =>
      reply
        .type(/png|woff2/.test(type) ? type : `${type}; charset=utf-8`)
        .header("content-security-policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        .header("x-content-type-options", "nosniff")
        .header("referrer-policy", "no-referrer")
        .header("cache-control", "no-cache")
        .send(contenu),
    );
  }

  // Une ligne JSON par événement : la réponse s'affiche au fil de l'eau, même avec un modèle lent.
  app.post("/api/discuter", lecture, async (req, reply) => {
    const { messages } = body(s.discussion, req);
    if (!opts.agent) throw new BrainError("Aucun modèle local configuré.", 503);
    const stop = new AbortController();
    reply.hijack();
    reply.raw.on("close", () => stop.abort());
    reply.raw.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" });
    const envoyer = (e: unknown) => reply.raw.write(JSON.stringify(e) + "\n");
    try {
      for await (const e of opts.agent.discuter(messages, req.client, stop.signal)) envoyer(e);
    } catch (err) {
      if (!stop.signal.aborted) {
        req.log.error(err);
        envoyer({ type: "erreur", texte: err instanceof BrainError ? err.message : "Erreur interne." });
      }
    }
    reply.raw.end();
  });

  app.get("/api/moi", lecture, async (req) => ({ ...req.client, ...(await brain.stats()) }));
  app.get("/api/contexte", lecture, async (req) => brain.context(query(s.filtre, req).projet));
  app.get("/api/memoires", lecture, async (req) => brain.search(query(s.recherche, req)));
  app.get("/api/memoires/:id", lecture, async (req) => brain.read(id(req)));
  app.post("/api/memoires", ecriture, async (req, reply) => {
    const saved = await brain.remember(body(s.memoire, req), req.client.nom);
    return reply.code(saved.nouveau ? 201 : 200).send(saved);
  });
  app.patch("/api/memoires/:id", ecriture, async (req) => brain.correct(id(req), body(s.correction, req).contenu, req.client.nom));
  app.put("/api/memoires/:id/projet", ecriture, async (req) => brain.file(id(req), body(s.classement, req).projet, req.client.nom));
  app.post("/api/memoires/:id/avis", ecriture, async (req) => brain.feedback(id(req), body(s.avis, req).utile));
  app.post("/api/memoires/:id/oubli", ecriture, async (req) => brain.proposeForget(id(req), body(s.oubli, req).raison, req.client.nom));
  app.delete("/api/memoires/:id", async (req) => {
    const { chat, ...fait } = await brain.erase(id(req));
    if (chat && opts.ref?.dossier) {
      await retirerChat(opts.ref.dossier, chat);
      await opts.ref.actualiser();
    }
    return fait;
  });

  app.get("/api/propositions", async () => brain.proposals());
  app.post("/api/propositions/:id", async (req) => brain.decide(id(req), body(s.decision, req).approuver, req.client.nom));

  app.get("/api/projets", lecture, async () => brain.projects());
  app.get("/api/avancement", lecture, async () => avancement(brain));
  app.put("/api/projets", ecriture, async (req) => brain.saveProject(body(s.projet, req)));
  app.get("/api/projets/:id", lecture, async (req) => brain.project(id(req)));
  app.get("/api/projets/:id/fiche", lecture, async (req, reply) => reply.type("text/plain; charset=utf-8").send(fiche(await brain.project(id(req)), brain.today())));
  const github = opts.github ?? (async () => ((cle) => cle && new GitHub(cle))(await lireCle()) || null);
  app.put("/api/projets/:id/depots", ecriture, async (req) => {
    await brain.setRepos(id(req), body(s.depots, req).depots.map(nomDepot));
    return brain.project(id(req));
  });
  app.post("/api/projets/:id/actualiser", ecriture, async (req) => {
    const g = await github();
    if (!g) throw new BrainError("GitHub n'est pas connecté : voir « Suivre ton code » dans l'aide.", 409);
    return actualiser(db, g, id(req));
  });
  app.post("/api/bilan", ecriture, async (req) => {
    const { texte, ...opts } = body(s.bilan, req);
    return traiterBilan(brain, texte, req.client, { ...opts, aujourdhui: brain.today() });
  });
  const moyen = <K extends keyof Moyens>(nom: K): NonNullable<Moyens[K]> => {
    if (!opts[nom]) throw new BrainError("Fonction indisponible sur cette installation.", 503);
    return opts[nom] as NonNullable<Moyens[K]>;
  };
  const ref = () => moyen("ref");
  app.get("/api/verification", lecture, async () => ({ ecarts: await moyen("verif").ecarts(), a_ranger: await moyen("verif").aRanger() }));
  app.post("/api/verification/ignorer", ecriture, async (req) => moyen("verif").ignorer(body(s.ecart, req).cle));
  app.get("/api/routines", lecture, async () => moyen("auto").liste());
  app.delete("/api/routines/:id", ecriture, async (req) => moyen("auto").arreter(id(req)));
  app.get("/api/documents", lecture, async () => ref().liste());
  app.get("/api/documents/lire", lecture, async (req) => ref().lire(query(s.document, req).chemin));
  app.post("/api/documents/relire", ecriture, async () => {
    const r = await ref().actualiser();
    void ref().completer().catch((err) => app.log.error(err));
    return r;
  });
  // Un chat gardé depuis le navigateur : texte complet dans le dossier, et une ligne dans la mémoire pour le retrouver.
  app.post("/api/chats", { ...ecriture, bodyLimit: 3 * 1024 * 1024 }, async (req) => {
    const c = body(s.chat, req);
    if (await brain.chatEcarte(c.url)) throw new BrainError("Tu as effacé ou fait oublier ce chat : je ne le reprends pas.", 409);
    const etat = await garderChat(ref().dossier, { ...c, date: brain.today() });
    if (!(await brain.importedChat(c.url)))
      await brain.remember({ type: "conversation", titre: c.titre.slice(0, 200) || "Sans titre", contenu: `Chat du ${brain.today()} : ${c.titre || "sans titre"} (${c.url}).`, source_url: c.url }, req.client.nom);
    await ref().actualiser();
    return { etat, messages: c.messages.length };
  });
  app.post("/api/documents/lancer", ecriture, async (req) => {
    const { chemin, projet } = body(s.lancement, req);
    return lancer(brain, await ref().lire(chemin), projet, req.client.nom);
  });
  app.get("/api/taches", lecture, async (req) => brain.tasks(query(s.filtre, req).projet));
  app.post("/api/taches", ecriture, async (req, reply) => reply.code(201).send(await brain.addTask(body(s.tache, req), req.client.nom)));
  app.patch("/api/taches/:id", ecriture, async (req) => brain.updateTask(id(req), body(s.majTache, req)));

  app.get("/api/annuler", ecriture, async (req) => ({ derniere: await brain.journal.derniere(req.client.nom) }));
  app.post("/api/annuler", ecriture, async (req) => {
    const r = await brain.journal.annuler(req.client.nom, body(s.annulation, req).groupe);
    void brain.backfill().catch((err) => app.log.error(err));
    return r;
  });

  if (opts.mcp) {
    app.post("/mcp", lecture, async (req, reply) => {
      const server = mcpServer(brain, req.client);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      reply.hijack();
      reply.raw.on("close", () => void server.close());
      try {
        await server.connect(transport as any);
        await transport.handleRequest(req.raw, reply.raw, req.body);
      } catch (err) {
        req.log.error(err);
        if (!reply.raw.headersSent) reply.raw.writeHead(500);
        reply.raw.end();
      }
    });
    // Sans session, il n'y a ni flux à ouvrir ni session à fermer.
    app.route({ method: ["GET", "DELETE"], url: "/mcp", ...lecture, handler: async (_req, reply) => reply.code(405).header("allow", "POST").send() });
  }
  return app;
}

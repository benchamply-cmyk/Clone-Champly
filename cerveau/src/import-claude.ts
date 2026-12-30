import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { promisify } from "node:util";
import { BrainError, type Brain, type NewMemory } from "./brain.js";
import { garderChat } from "./chats.js";
import { norm, projetCite } from "./projets.js";

interface ExportedChat {
  uuid: string;
  name?: string;
  summary?: string;
  created_at?: string;
  project_uuid?: string;
  project?: { uuid?: string };
  chat_messages?: { sender?: string; text?: string; content?: { type?: string; text?: string }[] }[];
}
interface ExportedProject {
  uuid: string;
  name: string;
  description?: string;
  prompt_template?: string;
  is_starter_project?: boolean;
  docs?: { filename?: string }[];
}
interface ExportedMemory {
  conversations_memory?: string;
  project_memories?: Record<string, unknown>;
}
/** Depuis fin 2026, Claude range sa mémoire en fiches : /areas/ (sujets suivis), /people/, /topics/. */
interface Fiche {
  path: string;
  content: string;
}
export interface ExportClaude {
  fiches: Fiche[];
  projets: ExportedProject[];
  chats: ExportedChat[];
  memoires: ExportedMemory[];
  /** Fichiers dont le format n'est pas reconnu : signalés, jamais importés au hasard. */
  inconnus: string[];
}

const objet = (x: unknown): x is Record<string, any> => Boolean(x) && typeof x === "object" && !Array.isArray(x);

/** Reconnaît le contenu à sa forme, pas au nom du fichier. */
export function trier(nom: string, contenu: unknown, dans: ExportClaude, niveau = 0): void {
  let inconnu = false;
  for (const x of Array.isArray(contenu) ? contenu : [contenu]) {
    if (!objet(x)) inconnu = true;
    else if (Array.isArray(x.chat_messages)) dans.chats.push(x as ExportedChat);
    else if (Array.isArray(x.memory_files)) dans.fiches.push(...x.memory_files.filter((f: any) => typeof f?.path === "string" && typeof f.content === "string"));
    else if ("conversations_memory" in x || "project_memories" in x) dans.memoires.push(x);
    else if (typeof x.uuid === "string" && typeof x.name === "string" && ("docs" in x || "prompt_template" in x)) dans.projets.push(x as ExportedProject);
    else {
      const listes = Object.values(x).filter((v) => Array.isArray(v) && v.some(objet));
      if (niveau === 0 && listes.length) for (const l of listes) trier(nom, l, dans, 1);
      else inconnu = true;
    }
  }
  if (inconnu && !dans.inconnus.includes(nom)) dans.inconnus.push(nom);
}

/** Lit des archives .zip (sans les décompresser sur le disque) ou des fichiers .json. */
export async function lireExport(fichiers: string[]): Promise<ExportClaude> {
  const tout: ExportClaude = { fiches: [], projets: [], chats: [], memoires: [], inconnus: [] };
  const unzip = async (...args: string[]) => (await promisify(execFile)("unzip", args, { maxBuffer: 2 ** 29 })).stdout;
  const lire = async (nom: string, texte: () => Promise<string>) => {
    let contenu: unknown;
    try {
      contenu = JSON.parse(await texte());
    } catch {
      tout.inconnus.push(nom);
      return;
    }
    trier(nom, contenu, tout);
  };
  for (const f of fichiers) {
    if (!f.toLowerCase().endsWith(".zip")) {
      await lire(basename(f), () => readFile(f, "utf8"));
      continue;
    }
    for (const nom of (await unzip("-Z1", f)).split("\n").filter((n) => n && !n.endsWith("/"))) {
      const affiche = `${basename(f)} > ${nom}`;
      if (nom.endsWith(".json")) await lire(affiche, () => unzip("-p", f, nom.replace(/[[\]*?\\]/g, "\\$&")));
      else tout.inconnus.push(affiche);
    }
  }
  return tout;
}

/** Coupe un long texte en morceaux d'environ `max` caractères, entre deux paragraphes si possible. */
export function morceaux(texte: string, max = 1500): string[] {
  const sorties: string[] = [];
  let titre = "";
  let courant = "";
  const vider = () => {
    if (courant.trim()) sorties.push(courant.trim());
    courant = "";
  };
  for (const p of texte.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    if (/^(#+\s.*|\*\*[^*\n]+\*\*)$/.test(p)) {
      vider();
      titre = p.replace(/^#+\s*|\*\*/g, "");
      continue;
    }
    for (let i = 0; i < p.length; i += max) {
      const bout = p.slice(i, i + max);
      if (courant && courant.length + bout.length > max) vider();
      courant += `${courant ? "\n\n" : titre ? `${titre} : ` : ""}${bout}`;
    }
  }
  vider();
  return sorties;
}

/** Une fiche de la mémoire de Claude : son nom lisible, ses autres noms, et une idée par ligne. */
export function lireFiche({ path, content }: Fiche) {
  const [, entete = "", corps = content] = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  const champ = (c: string) => entete.match(new RegExp(`^${c}: *(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
  const code = champ("name") || path.split("/").at(-1)!.replace(/\.md$/, "");
  const alias = champ("aliases").replace(/^\[|\]$/g, "").split(",").map((a) => a.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
  // « choque-borde » → « Choque&Borde » : l'écriture de Ben, si elle figure dans les autres noms. La plus travaillée d'abord.
  const relief = (s: string) => (s.match(/[^a-z0-9-]/g) ?? []).length;
  const brut = [...alias.filter((a) => norm(a) === norm(code))].sort((a, b) => relief(b) - relief(a))[0] ?? code.replaceAll("-", " ");
  const idees: string[] = [];
  let section = "";
  for (const ligne of corps.split("\n")) {
    const titre = ligne.match(/^#+\s+(.*)$/);
    if (titre) section = /^history$/i.test(titre[1]) ? "Historique" : /^later notes$/i.test(titre[1]) ? "" : titre[1].trim();
    else {
      const texte = ligne
        .replace(/^\s*[-*]\s+/, "")
        .replace(/^\[stated\]\s*/, "")
        .replace(/^\[(\w+)\]\s*/, (_m, x) => (x === "inferred" ? "(déduit par Claude) " : `(${x}) `))
        .replace(/\s*\[\w:[0-9a-f]{8,}(?:,\s*\w:[0-9a-f]{8,})*\]\s*$/, "")
        .replace(/\[\[([^\]]+)\]\]/g, "$1")
        .trim();
      if (texte) idees.push(section ? `${section} : ${texte}` : texte);
    }
  }
  return { projet: path.startsWith("/areas/"), nom: (brut[0].toUpperCase() + brut.slice(1)).slice(0, 200), alias: [code, ...alias], but: champ("description").slice(0, 1000), idees };
}

const texteDe = (m: NonNullable<ExportedChat["chat_messages"]>[number]) => {
  const blocs = (m.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n\n").trim();
  return blocs || (m.text ?? "").trim();
};
const lienDe = (chat: ExportedChat) => `https://claude.ai/chat/${chat.uuid}`;

/** Copie chaque chat en entier dans documents/chats, pour que Ben Le Clone puisse le lire. Ceux que Ben a effacés ne reviennent pas. */
export async function garderChats(brain: Brain, chats: ExportedChat[], dossier: string) {
  const bilan = { ajoutes: 0, mis_a_jour: 0, deja_la: 0, ecartes: 0, refuses: 0 };
  for (const chat of chats) {
    const messages = (chat.chat_messages ?? []).map((m) => ({ qui: m.sender === "human" ? "Ben" : "Claude", texte: texteDe(m) })).filter((m) => m.texte);
    if (!chat.uuid || !messages.some((m) => m.qui === "Ben")) continue;
    if (await brain.chatEcarte(lienDe(chat))) {
      bilan.ecartes++;
      continue;
    }
    try {
      const r = await garderChat(dossier, { titre: chat.name ?? "", date: chat.created_at, url: lienDe(chat), resume: chat.summary?.trim(), messages });
      bilan[r === "ajouté" ? "ajoutes" : r === "mis à jour" ? "mis_a_jour" : "deja_la"]++;
    } catch (err) {
      if (!(err instanceof BrainError)) throw err;
      bilan.refuses++;
    }
  }
  return bilan;
}

/**
 * Range un export Claude dans la mémoire : projets, ce que Claude a retenu, et inventaire des chats
 * (titre, date, lien, première demande, résumé ; le texte complet est rangé à part, voir garderChats). Relançable sans doublon.
 */
export async function importClaude(brain: Brain, exp: Omit<ExportClaude, "inconnus">) {
  const bilan = { projets_crees: 0, projets_deja_la: 0, importes: 0, mis_a_jour: 0, deja_la: 0, refuses: 0, vides: 0 };
  const noms = new Map<string, string>();
  const tenter = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (err) {
      if (!(err instanceof BrainError)) throw err;
      bilan.refuses++;
    }
  };
  const retenir = (m: NewMemory) =>
    tenter(async () => {
      if (await brain.importedBefore(m.contenu, m.source_url)) bilan.deja_la++;
      else (await brain.remember({ ...m, tags: ["claude"] }, "import-claude")).nouveau ? bilan.importes++ : bilan.deja_la++;
    });

  const connus = new Map((await brain.projects()).map((p) => [p.nom.toLowerCase(), p]));
  for (const p of exp.projets) {
    const nom = p.name.trim().slice(0, 200);
    if (!nom || p.is_starter_project) continue;
    const deja = connus.get(nom.toLowerCase());
    await tenter(async () => {
      // Un projet déjà suivi n'est pas modifié ; un nouveau arrive « en pause », à activer par Ben.
      if (deja) bilan.projets_deja_la++;
      else {
        connus.set(nom.toLowerCase(), await brain.saveProject({ nom, statut: "en pause", but: p.description?.trim().slice(0, 1000) }));
        bilan.projets_crees++;
      }
      noms.set(p.uuid, deja?.nom ?? nom);
    });
    const projet = noms.get(p.uuid);
    if (!projet) continue;
    for (const [i, contenu] of morceaux(p.prompt_template ?? "").entries())
      await retenir({ type: "procédure", titre: `Instructions du projet Claude ${projet}`.slice(0, 200), contenu: `Instructions Claude de ${projet} (${i + 1}) : ${contenu}`, projet });
    const docs = (p.docs ?? []).map((d) => d.filename).filter(Boolean);
    if (docs.length) await retenir({ type: "source", titre: `Documents du projet Claude ${projet}`.slice(0, 200), contenu: `Documents dans le projet Claude ${projet} : ${docs.join(", ")}`, projet });
  }

  for (const m of exp.memoires) {
    for (const contenu of morceaux(m.conversations_memory ?? "")) await retenir({ type: "note", titre: "Retenu par Claude", contenu });
    for (const [uuid, texte] of Object.entries(m.project_memories ?? {}))
      if (typeof texte === "string") for (const contenu of morceaux(texte)) await retenir({ type: "note", titre: "Retenu par Claude", contenu, projet: noms.get(uuid) });
  }

  // Tous les noms sous lesquels un projet peut être cité dans un chat.
  const suivis = [...connus.values()].map((p) => ({ nom: p.nom as string, projet: p.nom as string }));
  for (const f of exp.fiches.map(lireFiche)) {
    let projet: string | undefined;
    if (f.projet)
      await tenter(async () => {
        // « flemme-org » rejoint un projet « Flemme » déjà suivi, grâce aux autres noms de la fiche.
        const deja = [f.nom, ...f.alias].map((a) => [...connus.values()].find((p) => norm(p.nom) === norm(a))).find(Boolean);
        if (deja) bilan.projets_deja_la++;
        else {
          connus.set(f.nom.toLowerCase(), await brain.saveProject({ nom: f.nom, statut: "en pause", but: f.but }));
          bilan.projets_crees++;
        }
        projet = deja?.nom ?? f.nom;
        for (const nom of [f.nom, ...f.alias]) suivis.push({ nom, projet: projet! });
      });
    for (const idee of f.idees) for (const contenu of morceaux(idee)) await retenir({ type: "note", titre: `Retenu par Claude : ${f.nom}`.slice(0, 200), contenu, projet });
  }
  /** Le projet nommé dans le titre, sinon le seul nommé dans le résumé. Plusieurs : on ne choisit pas à la place de Ben. */
  const deviner = (titre: string, resume: string) => {
    const cites = new Set(suivis.filter((s) => projetCite(resume, [s])).map((s) => s.projet));
    return projetCite(titre, suivis)?.projet ?? (cites.size === 1 ? [...cites][0] : undefined);
  };
  for (const chat of exp.chats) {
    const first = chat.chat_messages?.filter((m) => m.sender === "human").map(texteDe).find(Boolean);
    if (!chat.uuid || !first) {
      bilan.vides++;
      continue;
    }
    const resume = chat.summary?.replaceAll("**", "").trim() ?? "";
    const source_url = lienDe(chat);
    const contenu = `Chat Claude du ${chat.created_at?.slice(0, 10) ?? "date inconnue"} (${chat.uuid}). Première demande : ${first.slice(0, 1500)}${resume ? `\n\nRésumé : ${resume.slice(0, 5000)}` : ""}`;
    // Un chat continué depuis l'export précédent : on remplace son résumé, sauf si Ben l'a corrigé lui-même.
    const ancien = await brain.importedChat(source_url);
    if (ancien) {
      if (ancien.contenu === contenu || ancien.corrige) bilan.deja_la++;
      else await tenter(async () => void (await brain.correct(ancien.id, contenu, "import-claude"), bilan.mis_a_jour++));
      continue;
    }
    await retenir({
      type: "conversation",
      titre: (chat.name || "Sans titre").slice(0, 200),
      contenu,
      source_url,
      // Le projet indiqué par Claude, sinon celui dont parle le chat.
      projet: noms.get(chat.project_uuid ?? chat.project?.uuid ?? "") ?? deviner(chat.name ?? "", resume),
    });
  }
  return bilan;
}

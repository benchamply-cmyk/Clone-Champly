import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { promisify } from "node:util";
import { BrainError, type Brain, type NewMemory } from "./brain.js";
import { projetCite } from "./projets.js";

interface ExportedChat {
  uuid: string;
  name?: string;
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
export interface ExportClaude {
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
  const tout: ExportClaude = { projets: [], chats: [], memoires: [], inconnus: [] };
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

/**
 * Range un export Claude dans la mémoire : projets, ce que Claude a retenu, et inventaire des chats
 * (titre, date, lien, première demande ; pas la transcription, qui noierait le reste). Relançable sans doublon.
 */
export async function importClaude(brain: Brain, exp: Omit<ExportClaude, "inconnus">) {
  const bilan = { projets_crees: 0, projets_deja_la: 0, importes: 0, deja_la: 0, refuses: 0, vides: 0 };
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
      (await brain.remember({ ...m, tags: ["claude"] }, "import-claude")).nouveau ? bilan.importes++ : bilan.deja_la++;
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

  const suivis = [...connus.values()].map((p) => ({ nom: p.nom as string }));
  for (const chat of exp.chats) {
    const texte = (m: NonNullable<ExportedChat["chat_messages"]>[number]) =>
      (m.text || (m.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n")).trim();
    const first = chat.chat_messages?.filter((m) => m.sender === "human").map(texte).find(Boolean);
    if (!chat.uuid || !first) {
      bilan.vides++;
      continue;
    }
    await retenir({
      type: "conversation",
      titre: (chat.name || "Sans titre").slice(0, 200),
      contenu: `Chat Claude du ${chat.created_at?.slice(0, 10) ?? "date inconnue"} (${chat.uuid}). Première demande : ${first.slice(0, 1500)}`,
      source_url: `https://claude.ai/chat/${chat.uuid}`,
      // Le projet indiqué par Claude, sinon celui dont le nom figure dans le titre.
      projet: noms.get(chat.project_uuid ?? chat.project?.uuid ?? "") ?? projetCite(chat.name ?? "", suivis)?.nom,
    });
  }
  return bilan;
}

import type { Brain } from "./brain.js";
import { BrainError } from "./brain.js";

interface ExportedChat {
  uuid: string;
  name?: string;
  created_at?: string;
  chat_messages?: { sender?: string; text?: string }[];
}

/**
 * Importe l'inventaire des chats d'un export Claude (conversations.json) : titre, date, lien et première demande.
 * Volontairement pas la transcription entière, qui noierait la mémoire. Relançable sans créer de doublon.
 */
export async function importClaude(brain: Brain, chats: ExportedChat[]) {
  if (!Array.isArray(chats)) throw new BrainError("Format inattendu : conversations.json doit contenir une liste.");
  const bilan = { importes: 0, deja_la: 0, refuses: 0, vides: 0 };
  for (const chat of chats) {
    const first = chat.chat_messages?.find((m) => m.sender === "human" && m.text?.trim())?.text?.trim();
    if (!chat.uuid || !first) {
      bilan.vides++;
      continue;
    }
    const url = `https://claude.ai/chat/${chat.uuid}`;
    try {
      const { nouveau } = await brain.remember(
        {
          type: "conversation",
          titre: (chat.name || "Sans titre").slice(0, 200),
          contenu: `Chat Claude du ${chat.created_at?.slice(0, 10) ?? "date inconnue"} (${chat.uuid}). Première demande : ${first.slice(0, 1500)}`,
          source_url: url,
          tags: ["claude"],
        },
        "import-claude",
      );
      nouveau ? bilan.importes++ : bilan.deja_la++;
    } catch (err) {
      if (!(err instanceof BrainError)) throw err;
      bilan.refuses++;
    }
  }
  return bilan;
}

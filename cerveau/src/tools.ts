import type { ZodObject, z } from "zod";
import type { Droit } from "./auth.js";
import type { Brain } from "./brain.js";
import { schemas as s } from "./schemas.js";

export interface Tool {
  droit: Droit;
  nom: string;
  description: string;
  schema: ZodObject;
  run(input: unknown): Promise<unknown>;
}

/** Les outils de la mémoire, communs à l'agent local et au connecteur MCP, limités aux droits du client. */
export function brainTools(brain: Brain, client: string, droits: Droit[]): Tool[] {
  const list: Tool[] = [];
  // Les entrées sont toujours revérifiées ici : un modèle peut inventer des arguments.
  function tool<S extends ZodObject>(droit: Droit, nom: string, description: string, schema: S, run: (input: z.infer<S>) => Promise<unknown>) {
    if (droits.includes(droit)) list.push({ droit, nom, description, schema, run: async (input) => run(schema.parse(input)) });
  }

  tool("lecture", "contexte", "Reprendre le fil : projets actifs, tâches ouvertes, décisions et préférences de Ben.", s.filtre, (i) => brain.context(i.projet));
  tool("lecture", "chercher", "Chercher dans toute la mémoire de Ben, par mots et par sens.", s.recherche, (i) => brain.search(i));
  tool("lecture", "lire", "Lire un souvenir et son historique.", s.id, (i) => brain.read(i.id));
  tool("lecture", "lister_projets", "Lister tous les projets, avec leur état et leur prochain pas.", s.id.pick({}), () => brain.projects());
  tool("lecture", "lister_taches", "Lister les tâches ouvertes, les plus urgentes d'abord.", s.filtre, (i) => brain.tasks(i.projet));

  tool("ecriture", "retenir", "Enregistrer un souvenir durable.", s.memoire, (i) => brain.remember(i, client));
  tool("ecriture", "corriger", "Remplacer le contenu d'un souvenir ; l'ancienne version reste dans l'historique.", s.id.extend(s.correction.shape), (i) => brain.correct(i.id, i.contenu, client));
  tool("ecriture", "donner_avis", "Noter qu'un souvenir a été utile ou non, d'après la réaction de Ben. Influence le classement.", s.id.extend(s.avis.shape), (i) => brain.feedback(i.id, i.utile));
  tool("ecriture", "proposer_oubli", "Proposer d'oublier un souvenir périmé ou en double. Ben valide ensuite.", s.id.extend(s.oubli.shape), (i) => brain.proposeForget(i.id, i.raison, client));
  tool("ecriture", "maj_projet", "Créer un projet ou mettre à jour son but, son statut, son prochain pas.", s.projet, (i) => brain.saveProject(i));
  tool("ecriture", "ajouter_tache", "Ajouter une tâche.", s.tache, (i) => brain.addTask(i, client));
  tool("ecriture", "maj_tache", "Terminer, abandonner, reporter ou reprioriser une tâche.", s.id.extend(s.majTache.shape), ({ id, ...patch }) => brain.updateTask(id, patch));
  return list;
}

/** Transforme un texte en vecteur de sens, sur le serveur de Ben : rien ne part à l'extérieur. */
export interface Embedder {
  embed(text: string, role: "query" | "passage"): Promise<number[] | null>;
  ready(): boolean;
}

export const noEmbedder: Embedder = { embed: async () => null, ready: () => false };

/**
 * Modèle multilingue local (384 dimensions). Il est téléchargé une seule fois, à l'installation (telecharger = true) ;
 * ensuite, tout accès au réseau est interdit.
 */
export async function localEmbedder(dossier: string, telecharger = false): Promise<Embedder> {
  const { env, pipeline } = await import("@huggingface/transformers");
  env.cacheDir = dossier;
  env.allowRemoteModels = telecharger;
  const extract = await pipeline("feature-extraction", "Xenova/multilingual-e5-small", { dtype: "q8" });
  return {
    ready: () => true,
    async embed(text, role) {
      const out = await extract(`${role}: ${text}`, { pooling: "mean", normalize: true });
      return Array.from(out.data as Float32Array);
    },
  };
}

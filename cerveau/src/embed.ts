/** Transforme un texte en vecteur de sens, sur le serveur de Ben : rien ne part à l'extérieur. */
export interface Embedder {
  embed(text: string, role: "query" | "passage"): Promise<number[] | null>;
  ready(): boolean;
}

export const noEmbedder: Embedder = { embed: async () => null, ready: () => false };

/** Modèle multilingue local (384 dimensions), téléchargé au premier démarrage puis gardé en cache. */
export async function localEmbedder(cacheDir: string, model = "Xenova/multilingual-e5-small"): Promise<Embedder> {
  const { env, pipeline } = await import("@huggingface/transformers");
  env.cacheDir = cacheDir;
  const extract = await pipeline("feature-extraction", model, { dtype: "q8" });
  return {
    ready: () => true,
    async embed(text, role) {
      const out = await extract(`${role}: ${text}`, { pooling: "mean", normalize: true });
      return Array.from(out.data as Float32Array);
    },
  };
}

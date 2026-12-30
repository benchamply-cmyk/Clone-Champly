import { localEmbedder } from "./embed.js";

// Lancé une fois à la construction de l'image : le serveur n'aura plus besoin d'Internet.
const modele = await localEmbedder(process.env.MODEL_DIR ?? "./modeles", true);
if ((await modele.embed("essai", "query"))?.length !== 384) throw new Error("Modèle inattendu");
console.log("Modèle de recherche installé.");

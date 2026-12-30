// Vérifie la clé et la fiche de l'app chez Apple avant de compiler : une cause claire plutôt qu'un code 70.
// N'affiche ni clé, ni identifiant.
import { createPrivateKey, sign } from "node:crypto";

const { CLE, CLE_ID, EMETTEUR, EQUIPE, API = "https://api.appstoreconnect.apple.com" } = process.env;
const APP = "fr.champly.benleclone";

function arreter(cause, solution) {
  console.log(`::error title=${cause}::${solution}`);
  process.exit(1);
}
for (const [nom, valeur] of Object.entries({ APPLE_TEAM_ID: EQUIPE, ASC_KEY_ID: CLE_ID, ASC_ISSUER_ID: EMETTEUR, ASC_KEY_P8: CLE }))
  if (!valeur?.trim()) arreter("Secret GitHub manquant", `Ajoute ${nom} dans les secrets du dépôt (voir ios/README.md).`);
  else if (valeur !== valeur.trim() && nom !== "ASC_KEY_P8") arreter("Secret GitHub mal copié", `${nom} contient un espace ou un retour à la ligne en trop.`);
if (!/^[A-Z0-9]{10}$/.test(EQUIPE)) arreter("APPLE_TEAM_ID incorrect", "Il fait 10 lettres majuscules ou chiffres : developer.apple.com > Membership.");
if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(EMETTEUR)) arreter("ASC_ISSUER_ID incorrect", "Il ressemble à 12345678-abcd-… et se trouve au-dessus de la liste des clés d'équipe.");

let cle;
try {
  cle = createPrivateKey(CLE);
} catch {
  arreter("ASC_KEY_P8 illisible", "Colle tout le fichier .p8, lignes BEGIN PRIVATE KEY et END PRIVATE KEY comprises.");
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const s = Math.floor(Date.now() / 1000);
const jeton = `${b64({ alg: "ES256", kid: CLE_ID, typ: "JWT" })}.${b64({ iss: EMETTEUR, iat: s, exp: s + 600, aud: "appstoreconnect-v1" })}`;
const signature = sign("sha256", Buffer.from(jeton), { key: cle, dsaEncoding: "ieee-p1363" }).toString("base64url");

async function lire(chemin) {
  const res = await fetch(API + chemin, { headers: { authorization: `Bearer ${jeton}.${signature}` }, signal: AbortSignal.timeout(30_000) });
  if (res.status === 401) arreter("Clé refusée par Apple", "ASC_KEY_ID, ASC_ISSUER_ID et ASC_KEY_P8 ne vont pas ensemble, ou la clé a été révoquée. Il faut une clé d'équipe, pas une clé individuelle.");
  const corps = await res.json().catch(() => ({}));
  if (res.status === 403) arreter("Droits insuffisants ou accord à signer", `${corps.errors?.[0]?.detail ?? ""} Vérifie que la clé a le rôle Admin, et qu'aucun accord n'attend ta signature sur developer.apple.com ou App Store Connect.`);
  if (!res.ok) arreter(`Apple a répondu ${res.status}`, corps.errors?.[0]?.detail ?? "Réessaie plus tard.");
  return corps.data;
}

const identifiant = (await lire(`/v1/bundleIds?filter[identifier]=${APP}&limit=200`)).find((b) => b.attributes.identifier === APP);
if (!identifiant) arreter("Identifiant d'app introuvable", `Crée ${APP} sur developer.apple.com > Certificates, Identifiers & Profiles > Identifiers, avec la même équipe que la clé.`);
if (identifiant.attributes.seedId && identifiant.attributes.seedId !== EQUIPE) arreter("APPLE_TEAM_ID d'une autre équipe", `L'identifiant ${APP} appartient à une autre équipe que celle du secret APPLE_TEAM_ID.`);
const app = (await lire(`/v1/apps?filter[bundleId]=${APP}&limit=200`)).find((a) => a.attributes.bundleId === APP);
if (!app) arreter("App absente d'App Store Connect", `L'identifiant existe, mais pas l'app : App Store Connect > Apps > + > Nouvelle app > iOS, puis choisis ${APP} dans « Identifiant de lot ».`);
console.log("Clé acceptée, identifiant et app trouvés.");

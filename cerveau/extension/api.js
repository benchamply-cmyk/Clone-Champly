/** Appelle le cerveau avec l'adresse et la clé rangées dans cette extension (jamais synchronisées). */
export async function api(method, path, body) {
  const { url, key } = await chrome.storage.local.get(["url", "key"]);
  if (!url || !key) throw new Error("Renseigne d'abord l'adresse et la clé dans Réglages.");
  const res = await fetch(url + path, {
    method,
    headers: { authorization: `Bearer ${key}`, ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.erreur ?? `Erreur ${res.status}`);
  return data;
}

/** Garde un lien web utile, sans ses paramètres (souvent du pistage ou des jetons). */
export function cleanUrl(value) {
  if (!/^https?:/.test(value ?? "")) return undefined;
  const u = new URL(value);
  return u.origin + u.pathname;
}

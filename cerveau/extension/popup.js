import { api, cleanUrl } from "./api.js";

const $ = (id) => document.getElementById(id);
const etat = (text) => ($("etat").textContent = text);
const onSubmit = (id, run) =>
  $(id).addEventListener("submit", async (e) => {
    e.preventDefault();
    etat("…");
    try {
      etat(await run());
    } catch (err) {
      etat(err.message);
    }
  });

let page = {};
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
try {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => getSelection().toString() });
  if (result) {
    $("contenu").value = result.slice(0, 8000);
    $("type").value = "source";
    page = { titre: (tab.title ?? "").slice(0, 200), source_url: cleanUrl(tab.url) };
  }
} catch {
  // Page protégée du navigateur : pas de sélection à lire.
}

const saved = await chrome.storage.local.get(["url", "key"]);
$("url").value = saved.url ?? "";
$("reglages").open = !saved.key;

onSubmit("retenir", async () => {
  const { nouveau, proches } = await api("POST", "/api/memoires", {
    contenu: $("contenu").value,
    type: $("type").value,
    ...($("projet").value.trim() && { projet: $("projet").value.trim() }),
    ...page,
  });
  $("contenu").value = "";
  page = {};
  if (!nouveau) return "Déjà connu.";
  return proches.length ? `Retenu. ${proches.length} souvenir(s) très proche(s) : doublon possible.` : "Retenu.";
});

onSubmit("chercher", async () => {
  const found = await api("GET", `/api/memoires?requete=${encodeURIComponent($("requete").value)}`);
  $("resultats").replaceChildren(
    ...found.map((m) => {
      const li = document.createElement("li");
      const info = document.createElement("small");
      info.textContent = [m.type, m.projet, m.maj_le.slice(0, 10)].filter(Boolean).join(" · ");
      li.append(m.contenu.slice(0, 400), document.createElement("br"), info);
      if (/^https?:/.test(m.source_url ?? "")) {
        const a = Object.assign(document.createElement("a"), { href: m.source_url, target: "_blank", rel: "noreferrer", textContent: "source" });
        li.append(" ", a);
      }
      return li;
    }),
  );
  return `${found.length} résultat(s)`;
});

onSubmit("config", async () => {
  const url = new URL($("url").value).origin;
  // L'extension n'obtient l'accès qu'à ton serveur, et seulement maintenant.
  if (!(await chrome.permissions.request({ origins: [`${url}/*`] }))) throw new Error("Accès au serveur refusé.");
  await chrome.storage.local.set({ url, key: $("key").value.trim() });
  const me = await api("GET", "/api/moi");
  $("key").value = "";
  $("reglages").open = false;
  return `Connecté (${me.nom}), ${me.souvenirs} souvenir(s).`;
});

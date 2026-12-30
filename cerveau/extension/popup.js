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

$("chat").hidden = !/^https:\/\/claude\.ai\/chat\//.test(tab.url ?? "");

/** S'exécute dans la page du chat : les messages dans l'ordre, ou à défaut tout le texte affiché. */
function lireChat() {
  const moi = '[data-testid="user-message"]';
  const blocs = [...document.querySelectorAll(`${moi}, [data-is-streaming]`)];
  // Le texte affiché perd les puces, qui servent ensuite à repérer ce qui reste à faire.
  const enTexte = (bloc) => {
    const copie = bloc.cloneNode(true);
    for (const e of copie.querySelectorAll("button, svg, style, script")) e.remove();
    for (const e of copie.querySelectorAll("br")) e.replaceWith("\n");
    for (const e of copie.querySelectorAll("li")) e.prepend("- ");
    for (const e of copie.querySelectorAll("li, tr, div")) e.append("\n");
    for (const e of copie.querySelectorAll("p, h1, h2, h3, h4, ul, ol, pre, table")) e.append(e.closest("li") ? "\n" : "\n\n");
    return copie.textContent.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const messages = blocs.map((b) => ({ qui: b.matches(moi) ? "Ben" : "Claude", texte: enTexte(b) })).filter((m) => m.texte);
  if (messages.some((m) => m.qui === "Ben") && messages.some((m) => m.qui === "Claude")) return messages;
  const texte = (document.querySelector("main") ?? document.body).innerText.trim();
  return texte ? [{ qui: "Page", texte: texte.slice(0, 400000) }] : [];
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

onSubmit("chat", async () => {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: lireChat });
  if (!result?.length) throw new Error("Je ne vois aucun texte dans ce chat.");
  const r = await api("POST", "/api/chats", { titre: (tab.title ?? "").replace(/ [-–|\\] Claude$/, "").slice(0, 300), url: cleanUrl(tab.url), messages: result });
  return `Chat ${r.etat} : ${r.messages} message(s) lus dans la page.`;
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

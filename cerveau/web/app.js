const $ = (sel) => document.querySelector(sel);
const etat = (texte = "") => ($("#etat").textContent = texte);

async function requete(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { authorization: `Bearer ${localStorage.getItem("cle")}`, ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  if (res.ok) return res;
  const { erreur } = await res.json().catch(() => ({}));
  if (res.status === 401) sortir();
  throw new Error(erreur ?? `Erreur ${res.status}`);
}
const json = async (...args) => (await requete(...args)).json();
const essayer = (run) => async (...args) => {
  etat();
  try {
    await run(...args);
  } catch (err) {
    etat(err.message);
  }
};

// Tout passe par textContent : un souvenir ne peut pas injecter de code dans la page.
function ligne(texte, info, ...boutons) {
  const li = document.createElement("li");
  li.append(texte);
  if (info) li.append(Object.assign(document.createElement("small"), { textContent: info }));
  for (const [nom, action] of boutons) {
    const b = Object.assign(document.createElement("button"), { textContent: nom });
    b.addEventListener("click", essayer(action));
    li.append(b);
  }
  return li;
}
const remplir = (vue, lignes, vide) => $(`#${vue} .liste`).replaceChildren(...(lignes.length ? lignes : [ligne(vide)]));

const vues = {
  discuter() {},
  memoire() {},
  async taches() {
    const maj = (id, statut) => async () => {
      await requete("PATCH", `/api/taches/${id}`, { statut });
      await vues.taches();
    };
    const taches = await json("GET", "/api/taches");
    remplir(
      "taches",
      taches.map((t) =>
        ligne(
          t.titre,
          [t.projet, t.echeance?.slice(0, 10), t.en_retard && "en retard", t.reports > 0 && `reportée ${t.reports} fois`, `priorité ${t.priorite}`].filter(Boolean).join(" · "),
          ["Terminée", maj(t.id, "terminée")],
          ["Abandonner", maj(t.id, "abandonnée")],
        ),
      ),
      "Aucune tâche ouverte.",
    );
  },
  async valider() {
    const decider = (id, approuver) => async () => {
      await requete("POST", `/api/propositions/${id}`, { approuver });
      await vues.valider();
    };
    const props = await json("GET", "/api/propositions");
    remplir(
      "valider",
      props.map((p) => ligne(p.contenu, `Oubli proposé par ${p.client} : ${p.raison}`, ["Oublier", decider(p.id, true)], ["Garder", decider(p.id, false)])),
      "Rien à valider.",
    );
  },
};

function montrer(vue) {
  for (const s of document.querySelectorAll("section")) s.hidden = s.id !== vue;
  for (const b of document.querySelectorAll("nav [data-vue]")) b.dataset.vue === vue ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $("nav").hidden = vue === "connexion";
  return vues[vue]?.();
}
function sortir() {
  localStorage.removeItem("cle");
  messages.length = 0;
  for (const l of document.querySelectorAll(".liste")) l.replaceChildren();
  montrer("connexion");
}

const envoi = (vue, run) =>
  $(`#${vue} form`).addEventListener("submit", (e) => {
    e.preventDefault();
    void essayer(run)(e.target);
  });

envoi("connexion", async (form) => {
  localStorage.setItem("cle", form.cle.value.trim());
  const moi = await json("GET", "/api/moi");
  form.reset();
  entrer(moi);
});

envoi("memoire", async (form) => {
  const trouves = await json("GET", `/api/memoires?requete=${encodeURIComponent(form.requete.value)}&limite=30`);
  remplir("memoire", trouves.map((m) => ligne(m.contenu, [m.type, m.projet, m.origine, m.maj_le.slice(0, 10)].filter(Boolean).join(" · "))), "Rien trouvé.");
});

envoi("taches", async (form) => {
  await requete("POST", "/api/taches", { titre: form.titre.value, ...(form.echeance.value && { echeance: form.echeance.value }) });
  form.reset();
  await vues.taches();
});

const messages = [];
let occupe = false;
envoi("discuter", async (form) => {
  const texte = form.texte.value.trim();
  if (!texte || occupe) return;
  occupe = true;
  const liste = $("#discuter .liste");
  const question = ligne(texte);
  question.className = "user";
  const reponse = ligne("");
  const corps = document.createElement("span");
  const bilan = document.createElement("small");
  reponse.append(corps, bilan);
  liste.append(question, reponse);
  form.reset();
  etat("Réflexion…");
  try {
    const res = await requete("POST", "/api/discuter", { messages: [...messages.slice(-20), { role: "user", content: texte }] });
    let reste = "";
    let fini = false;
    for await (const bloc of lire(res.body)) {
      const lignes = (reste + bloc).split("\n");
      reste = lignes.pop();
      for (const l of lignes) {
        const e = JSON.parse(l);
        if (e.type === "texte") corps.textContent += e.texte;
        else if (e.type === "ecrit") bilan.textContent += `✓ ${e.texte}\n`;
        else if (e.type === "proposer") {
          const b = Object.assign(document.createElement("button"), { textContent: `Confirmer : ${e.texte}` });
          b.addEventListener(
            "click",
            essayer(async () => {
              b.disabled = true;
              try {
                await requete("PATCH", `/api/taches/${e.tache}`, e.maj);
                b.textContent = `✓ ${e.texte}`;
              } catch (err) {
                b.disabled = false;
                throw err;
              }
            }),
          );
          reponse.append(b);
        } else if (e.type === "erreur") throw new Error(e.texte);
        else fini = true;
      }
      liste.scrollTop = liste.scrollHeight;
    }
    if (!fini) throw new Error("Réponse interrompue.");
    // Affiché par la page d'après le serveur : le modèle ne peut pas prétendre avoir enregistré.
    const ecrit = bilan.textContent;
    if (!ecrit) bilan.textContent = "Rien d'enregistré";
    const trace = corps.textContent.trim() || (ecrit && "C'est noté.");
    if (trace) messages.push({ role: "user", content: texte }, { role: "assistant", content: trace });
    else corps.textContent = "(pas de réponse)";
    etat();
  } finally {
    occupe = false;
  }
});

// Safari ne sait pas parcourir directement un flux.
async function* lire(flux) {
  const lecteur = flux.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) return;
    yield value;
  }
}

$("#discuter textarea").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});
for (const b of document.querySelectorAll("nav [data-vue]")) b.addEventListener("click", essayer(() => montrer(b.dataset.vue)));
$("#sortir").addEventListener("click", sortir);

function entrer(moi) {
  $('[data-vue="valider"]').hidden = !moi.droits.includes("admin");
  montrer("discuter");
}
if (localStorage.getItem("cle")) await essayer(async () => entrer(await json("GET", "/api/moi")))();
if ($("nav").hidden) montrer("connexion");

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

let droits = [];
const peut = (droit) => droits.includes(droit);
const aujourdhui = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-JJ, heure locale

/** Remplace une ligne par un petit formulaire ; « Annuler » ou Échap la remet telle quelle. */
function saisir(li, champ, valider, action) {
  const form = document.createElement("form");
  const annuler = Object.assign(document.createElement("button"), { type: "button", textContent: "Annuler" });
  const ok = Object.assign(document.createElement("button"), { textContent: valider });
  const editeur = document.createElement("li");
  form.append(champ, ok, annuler);
  editeur.append(form);
  const fermer = () => {
    etat();
    editeur.replaceWith(li);
    li.querySelector("button")?.focus();
  };
  annuler.addEventListener("click", fermer);
  editeur.addEventListener("keydown", (e) => e.key === "Escape" && !e.isComposing && fermer());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (ok.disabled) return;
    ok.disabled = true;
    // En cas de refus, la saisie reste ouverte : rien n'est perdu.
    void essayer(action)(editeur).finally(() => (ok.disabled = false));
  });
  li.replaceWith(editeur);
  return { annuler, ok };
}

function souvenir(m) {
  const li = ligne(
    m.contenu,
    [m.type, m.projet, m.origine, m.maj_le.slice(0, 10)].filter(Boolean).join(" · "),
    ...(peut("ecriture") ? [["Corriger", corriger]] : []),
    ...(peut("admin") ? [["Effacer", effacer]] : []),
  );
  function corriger() {
    const champ = Object.assign(document.createElement("textarea"), { value: m.contenu, maxLength: 8000, required: true, rows: Math.min(12, 2 + Math.ceil(m.contenu.length / 60)) });
    champ.setAttribute("aria-label", "Texte du souvenir");
    saisir(li, champ, "Enregistrer", async (editeur) => {
      const nouveau = souvenir(await json("PATCH", `/api/memoires/${m.id}`, { contenu: champ.value }));
      editeur.replaceWith(nouveau);
      nouveau.querySelector("button")?.focus();
      etat("✓ Souvenir corrigé");
    });
    champ.focus();
  }
  function effacer() {
    const question = Object.assign(document.createElement("p"), { textContent: `Effacer définitivement « ${m.contenu.length > 150 ? m.contenu.slice(0, 150) + "…" : m.contenu} » ?` });
    const { annuler } = saisir(li, question, "Oui, effacer", async (editeur) => {
      await requete("DELETE", `/api/memoires/${m.id}`);
      editeur.remove();
      if (!$("#memoire .liste").children.length) remplir("memoire", [], "Plus rien dans ces résultats.");
      etat("✓ Souvenir effacé");
    });
    annuler.focus();
  }
  return li;
}

function tache(t) {
  const maj = (statut) => async () => {
    await requete("PATCH", `/api/taches/${t.id}`, { statut });
    await vues.taches();
  };
  const echeance = t.echeance?.slice(0, 10);
  const li = ligne(
    t.titre,
    [t.projet, echeance, t.en_retard && "en retard", t.reports > 0 && `reportée ${t.reports} fois`, `priorité ${t.priorite}`].filter(Boolean).join(" · "),
    ...(peut("ecriture") ? [["Terminée", maj("terminée")], [echeance ? "Reporter" : "Dater", reporter], ["Abandonner", maj("abandonnée")]] : []),
  );
  function reporter() {
    const demain = new Date();
    demain.setDate(demain.getDate() + 1);
    const champ = Object.assign(document.createElement("input"), { type: "date", min: aujourdhui(), value: demain.toLocaleDateString("sv-SE"), required: true });
    champ.setAttribute("aria-label", `Nouvelle date pour ${t.titre}`);
    const { ok } = saisir(li, champ, "Changer la date", async () => {
      await requete("PATCH", `/api/taches/${t.id}`, { echeance: champ.value });
      const [a, m, j] = champ.value.split("-");
      await vues.taches();
      etat(`✓ « ${t.titre} » : ${j}/${m}/${a}`);
    });
    champ.before(Object.assign(document.createElement("span"), { textContent: t.titre }));
    ok.focus();
  }
  return li;
}

const vues = {
  discuter() {},
  memoire() {},
  async taches() {
    remplir("taches", (await json("GET", "/api/taches")).map(tache), "Aucune tâche ouverte.");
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
  droits = [];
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
  remplir("memoire", trouves.map(souvenir), "Rien trouvé.");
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
  droits = moi.droits;
  $('[data-vue="valider"]').hidden = !moi.droits.includes("admin");
  montrer("discuter");
}
if (localStorage.getItem("cle")) await essayer(async () => entrer(await json("GET", "/api/moi")))();
if ($("nav").hidden) montrer("connexion");

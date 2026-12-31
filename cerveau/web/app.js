import { mettreEnPage } from "./texte.js";

const $ = (sel) => document.querySelector(sel);
const etat = (texte = "", genre = texte.startsWith("✓") ? "succes" : "") => {
  $("#etat").textContent = texte;
  $("#etat").className = genre;
};

async function requete(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { authorization: `Bearer ${localStorage.getItem("cle")}`, ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  if (res.ok) {
    if (method !== "GET" && path !== "/api/discuter") void proposerAnnulation();
    return res;
  }
  const { erreur } = await res.json().catch(() => ({}));
  if (res.status === 401) sortir();
  throw new Error(erreur ?? `Erreur ${res.status}`);
}
const json = async (...args) => (await requete(...args)).json();
/** Le bouton « Annuler » dit toujours ce qu'il va défaire. */
async function proposerAnnulation() {
  const b = $("#annuler");
  const { derniere } = peut("ecriture") ? await json("GET", "/api/annuler").catch(() => ({})) : {};
  b.hidden = !derniere?.possible;
  if (b.hidden) return;
  b.textContent = b.title = `Annuler : ${derniere.libelle}`;
  b.onclick = essayer(async () => {
    const { libelle } = await json("POST", "/api/annuler", { groupe: derniere.groupe });
    const vue = $('nav [aria-current="page"]').dataset.vue;
    await montrer(vue);
    if (vue === "memoire") $("#memoire .liste").replaceChildren(); // résultats d'avant l'annulation
    etat(`✓ Annulé : ${libelle}`);
  });
}
const essayer = (run) => async (...args) => {
  etat();
  try {
    await run(...args);
  } catch (err) {
    etat(err.message, "erreur");
  }
};

// Tout passe par textContent : un souvenir ne peut pas injecter de code dans la page.
const ligne = (texte, info, ...boutons) => ligneLiee(texte, info, null, ...boutons);
function ligneLiee(texte, info, lien, ...boutons) {
  const li = document.createElement("li");
  li.append(texte);
  if (/^https?:\/\//.test(lien ?? "")) li.append(" ", Object.assign(document.createElement("a"), { href: lien, target: "_blank", rel: "noreferrer", textContent: "ouvrir" }));
  if (info) li.append(Object.assign(document.createElement("small"), { textContent: info }));
  for (const [nom, action] of boutons) {
    const b = Object.assign(document.createElement("button"), { textContent: nom });
    b.addEventListener("click", essayer(action));
    li.append(b);
  }
  return li;
}
const remplir = (vue, lignes, vide) => $(`#${vue} .liste`).replaceChildren(...(lignes.length ? lignes : [Object.assign(ligne(vide), { className: "vide" })]));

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

const option = (valeur, texte = valeur) => new Option(texte, valeur);
const listeProjets = async () => [option("", "Aucun projet"), ...(await json("GET", "/api/projets")).map((p) => option(p.nom))];

function souvenir(m) {
  const li = ligneLiee(
    m.titre && !m.contenu.startsWith(m.titre) ? `${m.titre}\n${m.contenu}` : m.contenu,
    [m.type, m.projet, m.origine, m.maj_le.slice(0, 10)].filter(Boolean).join(" · "),
    m.source_url,
    ...(peut("ecriture") ? [["Corriger", corriger], ["Ranger", ranger]] : []),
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
  async function ranger() {
    const choix = document.createElement("select");
    choix.setAttribute("aria-label", "Projet du souvenir");
    choix.append(...(await listeProjets()));
    choix.value = m.projet ?? "";
    saisir(li, choix, "Ranger ici", async (editeur) => {
      const range = souvenir(await json("PUT", `/api/memoires/${m.id}/projet`, { projet: choix.value || null }));
      editeur.replaceWith(range);
      range.querySelector("button")?.focus();
      etat(choix.value ? `✓ Rangé dans ${choix.value}` : "✓ Sorti du projet");
    });
    choix.focus();
  }
  function effacer() {
    const question = Object.assign(document.createElement("p"), { textContent: `Effacer définitivement « ${m.contenu.length > 150 ? m.contenu.slice(0, 150) + "…" : m.contenu} » ?` });
    const { annuler } = saisir(li, question, "Oui, effacer", async (editeur) => {
      await requete("DELETE", `/api/memoires/${m.id}`);
      editeur.remove();
      if (!$("#memoire").hidden && !$("#memoire .liste").children.length) remplir("memoire", [], "Plus rien dans ces résultats.");
      etat("✓ Souvenir effacé");
    });
    annuler.focus();
  }
  return li;
}

function tache(t, rafraichir = vues.taches) {
  const maj = (statut) => async () => {
    await requete("PATCH", `/api/taches/${t.id}`, { statut });
    await rafraichir();
  };
  const echeance = t.echeance?.slice(0, 10);
  const li = ligne(
    t.titre,
    [t.projet, echeance, t.en_retard && "en retard", t.reports > 0 && `reportée ${t.reports} fois`, `priorité ${t.priorite}`].filter(Boolean).join(" · "),
    ...(peut("ecriture") ? [["Terminée", maj("terminée")], [echeance ? "Reporter" : "Dater", reporter], ["Modifier", modifier], ["Abandonner", maj("abandonnée")]] : []),
  );
  async function modifier() {
    const nom = Object.assign(document.createElement("textarea"), { value: t.titre, maxLength: 500, rows: 2, required: true });
    const date = Object.assign(document.createElement("input"), { type: "date", value: echeance ?? "" });
    const projet = document.createElement("select");
    projet.append(...(await listeProjets()));
    projet.value = t.projet ?? "";
    const priorite = document.createElement("select");
    priorite.append(...["haute", "moyenne", "basse"].map((p) => option(p)));
    priorite.value = t.priorite;
    const champs = document.createElement("div");
    champs.append(champ("Tâche", nom), champ("Date (vide = sans date)", date), champ("Projet", projet), champ("Priorité", priorite));
    saisir(li, champs, "Enregistrer", async () => {
      await requete("PATCH", `/api/taches/${t.id}`, { titre: nom.value.trim(), echeance: date.value || null, projet: projet.value || null, priorite: priorite.value });
      await rafraichir();
      etat("✓ Tâche modifiée");
    });
    nom.focus();
  }
  function reporter() {
    const demain = new Date();
    demain.setDate(demain.getDate() + 1);
    const champ = Object.assign(document.createElement("input"), { type: "date", min: aujourdhui(), value: demain.toLocaleDateString("sv-SE"), required: true });
    champ.setAttribute("aria-label", `Nouvelle date pour ${t.titre}`);
    const { ok } = saisir(li, champ, "Changer la date", async () => {
      await requete("PATCH", `/api/taches/${t.id}`, { echeance: champ.value });
      const [a, m, j] = champ.value.split("-");
      await rafraichir();
      etat(`✓ « ${t.titre} » : ${j}/${m}/${a}`);
    });
    champ.before(Object.assign(document.createElement("span"), { textContent: t.titre }));
    ok.focus();
  }
  return li;
}

const titre = (texte) => {
  const li = document.createElement("li");
  li.append(Object.assign(document.createElement("h2"), { textContent: texte }));
  return li;
};
const champ = (nom, element) => {
  const label = document.createElement("label");
  label.append(nom, element);
  return label;
};

function depot(d) {
  const lien = `https://github.com/${d.nom}`;
  const le = (date) => date.slice(0, 10);
  const e = d.etat ?? { pr: [], fusionnees: [], commits: [], issues: 0 };
  return [
    titre(`Code : ${d.nom}`),
    ligneLiee(d.erreur ? `⚠ ${d.erreur}` : d.lu_le ? `${e.pr.length} PR ouverte(s), ${e.issues} ticket(s)` : "Pas encore lu", d.lu_le && `lu le ${new Date(d.lu_le).toLocaleString("fr-FR")}`, lien),
    ...e.pr.slice(0, 10).map((x) => ligneLiee(x.titre, `PR n° ${x.numero} · ouverte le ${le(x.le)}${x.brouillon ? " · brouillon" : ""}`, `${lien}/pull/${x.numero}`)),
    ...e.fusionnees.slice(0, 3).map((x) => ligneLiee(x.titre, `PR n° ${x.numero} · fusionnée le ${le(x.le)}`, `${lien}/pull/${x.numero}`)),
    ...e.commits.slice(0, 3).map((x) => ligne(x.titre, `commit du ${le(x.le)}`)),
  ];
}

async function ouvrirProjet(id) {
  const p = await json("GET", `/api/projets/${id}`);
  const recharger = () => ouvrirProjet(id);
  const tete = ligne(
    p.nom,
    [p.statut, p.but && `But : ${p.but}`, `Prochain pas : ${p.prochain_pas || "à définir"}`, ...p.alertes.map((a) => `⚠ ${a}`)].filter(Boolean).join("\n"),
    ["← Tous les projets", vues.projets],
    ["Copier pour Claude", copier],
    ...(peut("ecriture") ? [["Coller un bilan", coller], ["Modifier", modifier], ["Dépôts GitHub", choisirDepots], ...(p.depots.length ? [["Relire GitHub", relire]] : [])] : []),
  );
  async function copier() {
    // Safari n'autorise la copie que si elle est demandée dès le clic : on lui donne une promesse.
    const texte = requete("GET", `/api/projets/${id}/fiche`).then(async (r) => new Blob([await r.text()], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": texte })]);
    etat("✓ Copié. Colle-le au début d'un chat Claude, puis écris « bilan » à la fin.");
  }
  function modifier() {
    const statut = document.createElement("select");
    statut.append(...["idée", "en cours", "en pause", "terminé"].map((s) => option(s)));
    statut.value = p.statut;
    const but = Object.assign(document.createElement("textarea"), { value: p.but, maxLength: 1000, rows: 2 });
    const pas = Object.assign(document.createElement("input"), { value: p.prochain_pas, maxLength: 500 });
    const champs = document.createElement("div");
    champs.append(champ("Statut", statut), champ("But", but), champ("Prochain pas", pas));
    saisir(tete, champs, "Enregistrer", async () => {
      await requete("PUT", "/api/projets", { nom: p.nom, statut: statut.value, but: but.value.trim(), prochain_pas: pas.value.trim() });
      await recharger();
      etat("✓ Projet mis à jour");
    });
    pas.focus();
  }
  async function relire() {
    etat("Lecture de GitHub…");
    const { lus, erreurs } = await json("POST", `/api/projets/${id}/actualiser`);
    await recharger();
    etat(erreurs.length ? erreurs.join(" ; ") : `✓ ${lus} dépôt(s) relu(s)`);
  }
  function choisirDepots() {
    const noms = Object.assign(document.createElement("textarea"), { value: p.depots.map((d) => d.nom).join("\n"), rows: 3, maxLength: 3000, placeholder: "proprietaire/depot" });
    const champs = document.createElement("div");
    champs.append(champ("Dépôts GitHub à suivre, un par ligne", noms));
    saisir(tete, champs, "Enregistrer", async () => {
      const depots = noms.value.split("\n").map((l) => l.trim()).filter(Boolean);
      await requete("PUT", `/api/projets/${id}/depots`, { depots });
      await recharger();
      if (depots.length) await relire();
      else etat("✓ Plus aucun dépôt suivi");
    });
    noms.focus();
  }
  function coller() {
    const texte = Object.assign(document.createElement("textarea"), { rows: 8, maxLength: 20000, required: true, placeholder: "Colle ici le bilan écrit par Claude" });
    texte.setAttribute("aria-label", "Bilan");
    const apercu = document.createElement("span");
    apercu.setAttribute("role", "status");
    let verifie = null;
    const { ok } = saisir(tete, texte, "Vérifier", async () => {
      const envoye = texte.value;
      const appliquer = verifie === envoye;
      const r = await json("POST", "/api/bilan", { texte: envoye, projet: p.nom, appliquer });
      if (appliquer) {
        await vues.projets();
        etat(`✓ Bilan enregistré dans ${r.projet} : ${r.changements.length} changement(s)`);
        return;
      }
      apercu.textContent = [
        r.projet !== p.nom && `Attention, ce bilan concerne « ${r.projet} », pas « ${p.nom} ».`,
        r.changements.length ? `Sera enregistré dans ${r.projet} :` : "Rien de nouveau dans ce bilan.",
        ...r.changements.map((c) => `• ${c}`),
        r.ignorees.length && "Laissé de côté :",
        ...r.ignorees.map((c) => `• ${c}`),
      ].filter(Boolean).join("\n");
      if (!r.changements.length || texte.value !== envoye) return;
      verifie = envoye;
      ok.textContent = "Tout enregistrer";
    });
    // Un texte modifié après la vérification doit être revérifié.
    texte.addEventListener("input", () => {
      verifie = null;
      ok.textContent = "Vérifier";
      apercu.textContent = "";
    });
    texte.after(apercu);
    texte.focus();
  }
  const bloc = (nom, lignes) => (lignes.length ? [titre(nom), ...lignes] : []);
  remplir("projets", [
    tete,
    ...bloc("Tâches ouvertes", p.taches.map((t) => tache(t, recharger))),
    ...p.depots.flatMap(depot),
    ...bloc("Terminé récemment", p.terminees.map((t) => ligne(t.titre, t.maj_le.slice(0, 10)))),
    ...bloc("Décisions", p.decisions.map(souvenir)),
    ...bloc("À savoir", p.notes.map(souvenir)),
    ...bloc("Chats Claude", p.conversations.map(souvenir)),
  ]);
  $("#projets .liste").scrollTop = 0;
}

const phraseLancement = (r, projet) => `✓ ${r.taches.length} tâche(s) ajoutée(s)${projet ? ` dans ${projet}` : ""}${r.deja ? `, ${r.deja} déjà ouverte(s)` : ""}`;
const element = (nom, texte, className = "") => Object.assign(document.createElement(nom), { textContent: texte, className });

/** Un projet « en cours » : ce qui est fait, la suite, ce qui bloque. */
function carte(p) {
  const li = ligne("", "", ["Ouvrir", () => ouvrirProjet(p.id)]);
  li.className = "carte";
  const tete = document.createElement("header");
  tete.append(element("h2", p.nom), element("span", p.etat === "à débloquer" ? "⚠ à débloquer" : p.etat, { "à débloquer": "alerte", avance: "succes" }[p.etat] ?? ""));
  const details = document.createElement("dl");
  const rang = (nom, ...lignes) => {
    const dd = document.createElement("dd");
    dd.append(...lignes.map((l) => element("div", l)));
    details.append(element("dt", nom), dd);
  };
  rang("Fait (7 j)", ...(p.faits.length ? p.faits.slice(0, 3) : ["Rien d'enregistré"]), ...(p.faits.length > 3 ? [`et ${p.faits.length - 3} de plus`] : []));
  rang("Ensuite", p.suite ?? "À définir");
  if (p.bloque.length) rang("Bloque", ...p.bloque);
  li.prepend(tete, details);
  return li;
}

const MINUTES = 10;
let chrono = null; // { id, fin } : survit à un changement d'onglet, pas à une page fermée

/** Une seule tâche à la fois, et de quoi la démarrer. */
function aFaire({ tache: t, raisons }) {
  const maj = (id, corps) => requete("PATCH", `/api/taches/${id}`, corps);
  const li = ligne("", "", ...(peut("ecriture") ? [["C'est fait", finir], [`Commencer ${MINUTES} min`, commencer], ["Trop gros", decouper]] : []));
  li.className = "maintenant";
  const reste = element("p", "");
  reste.setAttribute("role", "timer");
  li.prepend(element("small", "Maintenant, une seule chose"), element("h2", t.titre), element("small", [t.projet, ...raisons].filter(Boolean).join(" · ")), reste);
  const battre = () => {
    if (chrono?.id !== t.id || !li.isConnected) return;
    const s = Math.ceil((chrono.fin - Date.now()) / 1000);
    reste.textContent = s > 0 ? `Encore ${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}` : `${MINUTES} minutes faites. Le plus dur est passé : tu continues ?`;
    if (s > 0) setTimeout(battre, 1000);
  };
  setTimeout(battre); // une fois la ligne affichée
  async function commencer() {
    await maj(t.id, { statut: "en cours" });
    chrono = { id: t.id, fin: Date.now() + MINUTES * 60_000 };
    await vues.projets();
  }
  async function finir() {
    await maj(t.id, { statut: "terminée" });
    await vues.projets();
    etat(`✓ Terminée : ${t.titre}`);
  }
  function decouper() {
    const geste = Object.assign(document.createElement("input"), { maxLength: 500, required: true });
    const champs = document.createElement("div");
    champs.append(champ(`« ${t.titre} » : quel est le tout premier geste, faisable en ${MINUTES} minutes ?`, geste));
    saisir(li, champs, "Commencer par ça", async () => {
      const { id } = await json("POST", "/api/taches", { titre: geste.value.trim(), echeance: aujourdhui(), priorite: "haute", ...(t.projet && { projet: t.projet }) });
      await maj(id, { statut: "en cours" });
      // La grosse tâche reste ouverte, mais ne passe plus devant son premier geste.
      if (t.statut === "en cours") await maj(t.id, { statut: "à faire" });
      await vues.projets();
      etat("✓ Premier geste ajouté");
    });
    geste.focus();
  }
  return li;
}

async function ouvrirDocument(chemin) {
  const page = (texte) => {
    const li = document.createElement("li");
    li.append(mettreEnPage(texte));
    return li;
  };
  const d = await json("GET", `/api/documents/lire?chemin=${encodeURIComponent(chemin)}`);
  const tete = ligne(d.titre, d.chemin, ["← Tout le référentiel", vues.referentiel], ...(d.etapes.length && peut("ecriture") ? [["Lancer", lancer]] : []));
  async function lancer() {
    const choix = document.createElement("select");
    choix.append(...(await listeProjets()));
    const champs = document.createElement("div");
    champs.append(champ(`Ajouter ${d.etapes.length} tâche(s) dans`, choix));
    saisir(tete, champs, "Ajouter les tâches", async (editeur) => {
      const r = await json("POST", "/api/documents/lancer", { chemin, ...(choix.value && { projet: choix.value }) });
      editeur.replaceWith(tete);
      etat(phraseLancement(r, choix.value));
    });
    choix.focus();
  }
  remplir("referentiel", [tete, d.erreur ? ligne(`⚠ ${d.erreur}`) : page(d.contenu)]);
  $("#referentiel .liste").scrollTop = 0;
}

/** Un écart et ses sources ; un souvenir s'ouvre sur place, pour le corriger ou l'effacer. */
function ecart(e) {
  const li = ligne(e.constat, e.genre, ["C'est normal", ignorer]);
  const sources = document.createElement("ul");
  for (const s of e.sources) {
    const item = ligne(s.texte, [s.nom, s.le].filter(Boolean).join(" · "), ...(s.memoire ? [["Ouvrir", async () => item.replaceWith(souvenir(await json("GET", `/api/memoires/${s.memoire}`)))]] : []));
    sources.append(item);
  }
  li.append(sources);
  async function ignorer() {
    await requete("POST", "/api/verification/ignorer", { cle: e.cle });
    li.remove();
    etat("✓ Ne sera plus signalé, sauf si le texte change");
  }
  return li;
}

const vues = {
  async referentiel() {
    const docs = await json("GET", "/api/documents");
    const dossier = docs.find((d) => d.chemin === "fourni/dossier-projet.md");
    const reperes = ["fourni/commandes.md", "fourni/skills.md"].map((c) => docs.find((d) => d.chemin === c)).filter(Boolean);
    const anciens = docs.filter((d) => d.remplace_par);
    const groupe = (nom, genre) => {
      const siens = docs.filter((d) => d.genre === genre && d !== dossier && !reperes.includes(d) && !d.remplace_par);
      return siens.length ? [titre(nom), ...siens.map((d) => ligne(d.titre, d.erreur ? `⚠ ${d.erreur}` : d.resume, ["Ouvrir", () => ouvrirDocument(d.chemin)]))] : [];
    };
    const relire = async () => {
      const { lus, retires } = await json("POST", "/api/documents/relire");
      await vues.referentiel();
      etat(`✓ ${lus} document(s) lu(s), ${retires} retiré(s)`);
    };
    remplir("referentiel", [
      ligne("Les documents que Ben Le Clone consulte pour te répondre.", "Dépose les tiens (.md, .txt, .pdf) dans le dossier BenLeClone/documents de ton Mac.", ...(peut("ecriture") ? [["Relire le dossier", relire]] : [])),
      ...(dossier ? [titre("Commence ici"), ligne(dossier.titre, "Ce que Ben Le Clone fait, ce qui est prévu, ses skills et le sens des mots.", ["Ouvrir", () => ouvrirDocument(dossier.chemin)]), ...reperes.map((d) => ligne(d.titre, d.resume, ["Ouvrir", () => ouvrirDocument(d.chemin)]))] : []),
      ...groupe("Skills", "compétence"),
      ...groupe("Tes documents", "document"),
      ...groupe("Connaissances", "connaissance"),
      ...groupe("Tes chats", "chat"),
      ...(anciens.length ? [titre("Anciennes versions"), ...anciens.map((d) => ligne(d.titre, d.chemin, ["Ouvrir", () => ouvrirDocument(d.chemin)]))] : []),
    ]);
  },
  discuter() {},
  async projets() {
    const { maintenant, finies, projets, autres } = await json("GET", "/api/avancement");
    const bloques = projets.filter((p) => p.etat === "à débloquer").length;
    remplir(
      "projets",
      projets.length || autres.length || maintenant
        ? [
            ...(maintenant ? [aFaire(maintenant)] : []),
            titre("Où j'en suis"),
            ligne([`${projets.length} projet(s) en cours`, bloques && `${bloques} à débloquer`, `${finies} tâche(s) finie(s) en 7 jours`].filter(Boolean).join(" · ")),
            ...projets.map(carte),
            ...(autres.length ? [titre("Les autres"), ...autres.map((p) => ligne(p.nom, [p.statut, ...p.alertes.map((a) => `⚠ ${a}`)].join(" · "), ["Ouvrir", () => ouvrirProjet(p.id)]))] : []),
          ]
        : [],
      "Aucun projet. Ajoute le premier ci-dessous.",
    );
  },
  memoire() {},
  async taches() {
    const choix = $("#taches [name=projet]");
    const garde = choix.value;
    choix.replaceChildren(...(await listeProjets()));
    choix.value = garde;
    const [taches, routines] = await Promise.all([json("GET", "/api/taches"), json("GET", "/api/routines")]);
    const arreter = (r) => async () => {
      await requete("DELETE", `/api/routines/${r.id}`);
      await vues.taches();
      etat(`✓ Routine arrêtée : ${r.titre}`);
    };
    remplir("taches", [
      ...(taches.length ? taches.map((t) => tache(t)) : [Object.assign(ligne("Aucune tâche ouverte."), { className: "vide" })]),
      ...(routines.length ? [titre("Routines"), ...routines.map((r) => ligne(r.titre, [r.quand, r.projet].filter(Boolean).join(" · "), ...(peut("ecriture") ? [["Arrêter", arreter(r)]] : [])))] : []),
    ]);
  },
  async valider() {
    const decider = (id, approuver) => async () => {
      await requete("POST", `/api/propositions/${id}`, { approuver });
      await vues.valider();
    };
    const rangerDans = (r) => async () => {
      await requete("PUT", `/api/memoires/${r.memoire}/projet`, { projet: r.projet });
      await vues.valider();
      etat(`✓ Rangé dans ${r.projet}`);
    };
    const [props, { ecarts, a_ranger }] = await Promise.all([json("GET", "/api/propositions"), json("GET", "/api/verification")]);
    const groupe = (nom, lignes) => (lignes.length ? [titre(nom), ...lignes] : []);
    remplir(
      "valider",
      [
        ...groupe("Écarts entre tes sources", ecarts.map(ecart)),
        ...groupe("Souvenirs à ranger", a_ranger.map((r) => ligne(r.texte, `Parle de ${r.projet}`, [`Ranger dans ${r.projet}`, rangerDans(r)]))),
        ...groupe("Oublis proposés", props.map((p) => ligne(p.contenu, `Proposé par ${p.client} : ${p.raison}`, ["Oublier", decider(p.id, true)], ["Garder", decider(p.id, false)]))),
      ],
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
  $("#annuler").hidden = true;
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

envoi("projets", async (form) => {
  // Un nom déjà suivi rouvre le projet, sans rien y changer.
  const { id } = await json("PUT", "/api/projets", { nom: form.nom.value });
  form.reset();
  await ouvrirProjet(id);
});

envoi("taches", async (form) => {
  await requete("POST", "/api/taches", { titre: form.titre.value, ...(form.echeance.value && { echeance: form.echeance.value }), ...(form.projet.value && { projet: form.projet.value }) });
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
  reponse.className = "clone";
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
    void proposerAnnulation();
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
  void essayer(montrer)("projets"); // on ouvre sur « où j'en suis »
  void proposerAnnulation();
}
if (localStorage.getItem("cle")) await essayer(async () => entrer(await json("GET", "/api/moi")))();
if ($("nav").hidden) montrer("connexion");

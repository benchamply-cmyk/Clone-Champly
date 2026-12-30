/** Met en page un document (titres, tableaux, listes, code). Tout passe par du texte : rien dans un document ne peut s'exécuter. */
const el = (nom, ...contenu) => {
  const e = document.createElement(nom);
  e.append(...contenu);
  return e;
};

function morceaux(texte) {
  const sortie = [];
  let reste = 0;
  for (const m of texte.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    sortie.push(texte.slice(reste, m.index));
    reste = m.index + m[0].length;
    if (m[1]) sortie.push(el("code", m[1]));
    else if (m[2]) sortie.push(el("strong", ...morceaux(m[2])));
    else if (/^https?:\/\//.test(m[4])) sortie.push(Object.assign(el("a", m[3]), { href: m[4], target: "_blank", rel: "noreferrer" }));
    else sortie.push(m[3]);
  }
  return [...sortie, texte.slice(reste)];
}

const cases = (ligne) => ligne.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function mettreEnPage(texte) {
  const page = el("article");
  const lignes = texte.replace(/\r/g, "").split("\n");
  let liste = null;
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    const puce = l.match(/^\s*(?:([-*])|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/);
    if (puce) {
      const genre = puce[1] ? "ul" : "ol";
      if (liste?.localName !== genre) page.append((liste = el(genre)));
      liste.append(el("li", ...(puce[2] ? [puce[2] === " " ? "☐ " : "☑ "] : []), ...morceaux(puce[3])));
      continue;
    }
    if (liste && /^\s+\S/.test(l)) {
      liste.lastChild.append(" ", ...morceaux(l.trim()));
      continue;
    }
    if (!l.trim()) continue; // une ligne vide ne coupe pas une liste
    liste = null;
    const titre = l.match(/^(#{1,6})\s+(.+)$/);
    if (titre) page.append(el(`h${Math.min(6, titre[1].length + 1)}`, ...morceaux(titre[2])));
    else if (/^\s*```/.test(l)) {
      const code = [];
      while (++i < lignes.length && !/^\s*```/.test(lignes[i])) code.push(lignes[i]);
      page.append(el("pre", el("code", code.join("\n"))));
    } else if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(lignes[i + 1] ?? "")) {
      const table = el("table", el("tr", ...cases(l).map((c) => el("th", ...morceaux(c)))));
      for (i++; /^\s*\|/.test(lignes[i + 1] ?? ""); i++) table.append(el("tr", ...cases(lignes[i + 1]).map((c) => el("td", ...morceaux(c)))));
      const cadre = el("div", table);
      cadre.className = "table";
      page.append(cadre);
    } else {
      // Les retours à la ligne sont gardés : un .txt ou un PDF n'a souvent que ça.
      const p = [l];
      while (lignes[i + 1]?.trim() && !/^\s*(#{1,6}\s|```|\||[-*]\s|\d+[.)]\s)/.test(lignes[i + 1])) p.push(lignes[++i]);
      page.append(el("p", ...morceaux(p.join("\n"))));
    }
  }
  return page;
}

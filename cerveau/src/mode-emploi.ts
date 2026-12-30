import { readFile } from "node:fs/promises";
import { Marked } from "marked";

/** Le mode d'emploi du dépôt, mis en page. Une seule source : MODE-EMPLOI.md. */
export async function pageModeEmploi(): Promise<string> {
  const texte = await readFile(new URL("../MODE-EMPLOI.md", import.meta.url), "utf8");
  const parties: string[] = [];
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const titre = this.parser.parseInline(tokens);
        if (depth !== 2) return `<h${depth}>${titre}</h${depth}>`;
        parties.push(`<li><a href="#p${parties.length + 1}">${titre}</a></li>`);
        return `<h2 id="p${parties.length}">${titre}</h2>`;
      },
      table(token) {
        const ligne = (cases: typeof token.header, balise: string) => `<tr>${cases.map((c) => `<${balise}>${this.parser.parseInline(c.tokens)}</${balise}>`).join("")}</tr>`;
        return `<div class="table"><table>${ligne(token.header, "th")}${token.rows.map((r) => ligne(r, "td")).join("")}</table></div>`;
      },
    },
  });
  const corps = await marked.parse(texte);
  return `<!doctype html>
<html lang="fr">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Mode d'emploi de Ben Le Clone</title>
<link rel="icon" href="/icone.svg" />
<link rel="apple-touch-icon" href="/icone-apple.png" />
<link rel="stylesheet" href="/identite.css" />
<meta name="theme-color" content="#0F1430" />
<style>
  body { margin: 0 auto; max-width: 820px; padding: var(--espace-4); overflow-wrap: anywhere; }
  header { display: flex; align-items: center; gap: var(--espace-3); }
  header img { width: 72px; height: 72px; border-radius: var(--rayon-rond); box-shadow: 0 0 0 2px var(--trait); }
  nav { margin: var(--espace-4) 0 var(--espace-5); padding: var(--espace-4); background: var(--surface); border: 1px solid var(--trait); border-radius: var(--rayon-grand); }
  nav ul { list-style: none; margin: 0; padding: 0; columns: 2 260px; }
  h1 { margin-bottom: var(--espace-4); }
  h2 { margin: var(--espace-6) 0 var(--espace-3); padding-top: var(--espace-4); border-top: 1px solid var(--trait); }
  li { margin-bottom: var(--espace-1); }
</style>
<header><img src="/avatar-clone.svg" alt="" /><a href="/">← Retour à Ben Le Clone</a></header>
<nav aria-label="Sommaire"><ul>${parties.join("")}</ul></nav>
<main>${corps}</main>
</html>`;
}

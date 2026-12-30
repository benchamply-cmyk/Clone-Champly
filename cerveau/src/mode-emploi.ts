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
  body { margin: 0 auto; max-width: 760px; padding: 16px; overflow-wrap: anywhere; }
  h1 { font-size: 2.4rem; }
  h2 { font-size: 2rem; }
  h3 { font-size: 1.5rem; }
  h2 { margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid var(--trait); }
  nav ul { list-style: none; padding: 0; columns: 2 260px; }
  .table { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; overflow-wrap: normal; }
  th, td { text-align: left; vertical-align: top; padding: 8px; border-bottom: 1px solid var(--trait); }
  code { font-size: .9em; background: color-mix(in srgb, currentColor 8%, transparent); padding: 2px 4px; border-radius: 4px; }
  pre { overflow-x: auto; padding: 12px; background: color-mix(in srgb, currentColor 8%, transparent); border-radius: 6px; }
  pre code { background: none; padding: 0; }
</style>
<p><a href="/">← Retour à Ben Le Clone</a></p>
<nav aria-label="Sommaire"><ul>${parties.join("")}</ul></nav>
<main>${corps}</main>
</html>`;
}

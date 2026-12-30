/** Bloque l'enregistrement de secrets évidents. Un filet de sécurité, pas une garantie. */
const PATTERNS: [string, RegExp][] = [
  ["clé privée", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["clé d'API", /\b(?:sk|pk|rk)[-_](?:ant|live|test|proj)[-_][\w-]{12,}/],
  ["jeton GitHub", /\b(?:gh[pousr]_\w{30,}|github_pat_\w{30,})/],
  ["code de secours Ben Le Clone", /\bBLCS(?:-[0-9A-Z]{4}){13}\b/i],
  ["clé AWS", /\bAKIA[0-9A-Z]{16}\b/],
  ["clé Google", /\bAIza[\w-]{35}/],
  ["jeton Slack", /\bxox[abprs]-[\w-]{10,}/],
  ["jeton JWT", /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/],
  ["identifiants dans une URL", /\b[a-z][a-z0-9+]*:\/\/[^\s:/@]+:[^\s@/]+@/i],
  ["mot de passe", /(?:mot de passe|mdp|password|passwd)\s*(?::|=|est)\s*\S{4,}/i],
];

function luhn(digits: string): boolean {
  let sum = 0;
  [...digits].reverse().forEach((c, i) => {
    let n = Number(c);
    if (i % 2 && (n *= 2) > 9) n -= 9;
    sum += n;
  });
  return sum % 10 === 0;
}

function iban(value: string): boolean {
  const moved = value.slice(4) + value.slice(0, 4);
  let rest = 0;
  for (const c of moved) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

/** Renvoie la nature du secret trouvé, ou null. */
export function findSecret(text: string): string | null {
  for (const [name, re] of PATTERNS) if (re.test(text)) return name;
  for (const m of text.matchAll(/\b\d(?:[ -]?\d){12,18}\b/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (/^[3-6]/.test(digits) && luhn(digits)) return "carte bancaire";
  }
  for (const m of text.matchAll(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g)) {
    if (iban(m[0].replace(/ /g, ""))) return "IBAN";
  }
  return null;
}

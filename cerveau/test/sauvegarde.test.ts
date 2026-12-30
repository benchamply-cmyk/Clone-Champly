import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Brain } from "../src/brain.js";
import { exporter } from "../src/copie.js";
import { embarquee, migrate, type Db } from "../src/db.js";
import { noEmbedder } from "../src/embed.js";
import { cheminSur, chiffrer, dossierDrive, ecrireCode, essayer, lireCode, nomDestination, restaurer, Sauvegardes } from "../src/sauvegarde.js";
import { findSecret } from "../src/secrets.js";

const dossier = mkdtempSync(join(tmpdir(), "blc-sauv-"));
const ici = (...p: string[]) => join(dossier, ...p);
let db: Db;
const gros = randomBytes(3_000_000);
before(async () => {
  db = await embarquee(ici("mac", "donnees"));
  await migrate(db);
  const b = new Brain(db, noEmbedder);
  await b.saveProject({ nom: "Phare" });
  await b.remember({ contenu: "La lanterne est rouge vermillon", projet: "Phare" }, "ben");
  await b.addTask({ titre: "Peindre" }, "ben");
  mkdirSync(ici("mac", "documents", "été"), { recursive: true });
  writeFileSync(ici("mac", "documents", "été", "plan.md"), "# Plan secret");
  writeFileSync(ici("mac", "documents", "photo.bin"), gros);
  writeFileSync(ici("mac", "documents", "vide.txt"), "");
  symlinkSync("/etc/hostname", ici("mac", "documents", "lien.txt"));
  mkdirSync(ici("disque"));
});
after(async () => {
  await db.close();
  rmSync(dossier, { recursive: true, force: true });
});

test("code de secours : relisible malgré les fautes de copie, refusé par la mémoire", () => {
  for (let i = 0; i < 200; i++) {
    const cle = randomBytes(32);
    assert.deepEqual(lireCode(ecrireCode(cle)), cle);
  }
  const cle = Buffer.alloc(32);
  assert.deepEqual(lireCode(ecrireCode(cle).toLowerCase().replaceAll("0", "o").replaceAll("-", " ")), cle);
  assert.throws(() => lireCode("BLCS-1234"), /complet/);
  assert.equal(findSecret(`mon code ${ecrireCode(randomBytes(32))}`), "code de secours Ben Le Clone");
});

test("sauvegarde : chiffrée, une par jour, 14 gardées, rechargée à l'identique ailleurs", async () => {
  const s = new Sauvegardes(db, ici("mac", "donnees"), ici("mac", "documents"));
  assert.deepEqual([await s.passer(), await s.alertes(), await s.plusRecente()], [[], [], null]);
  await assert.rejects(s.ajouter(ici("absent")), /non branché/);
  await assert.rejects(s.ajouter(ici("mac", "documents")), /hors de Ben Le Clone/);
  assert.equal((await s.ajouter(ici("disque"))).nouveau, true);
  const code = (await s.code())!;
  assert.equal(statSync(ici("mac", "donnees", "sauvegarde.json")).mode & 0o777, 0o600);
  assert.equal((await s.ajouter(ici("disque"))).nouveau, false);
  assert.equal(await s.code(), code);

  const jour = (n: number) => new Date(Date.UTC(2027, 0, n, 12));
  assert.deepEqual((await s.passer(false, jour(1))).map((r) => r.etat), ["faite"]);
  assert.deepEqual((await s.passer(false, jour(1))).map((r) => r.etat), ["déjà faite"]);
  const copies = ici("disque", "BenLeClone");
  writeFileSync(join(copies, "à moi.txt"), "x");
  for (let n = 2; n <= 16; n++) await s.passer(false, jour(n));
  assert.deepEqual(readdirSync(copies).sort(), [...Array.from({ length: 14 }, (_, i) => `benleclone-2027-01-${String(i + 3).padStart(2, "0")}.blcs`), "à moi.txt"].sort());

  const fichier = (await s.plusRecente())!;
  assert.match(fichier, /2027-01-16/);
  const octets = readFileSync(fichier);
  for (const clair of ["vermillon", "Phare", "plan", "secret", code.slice(5, 14)]) assert.equal(octets.includes(clair), false, clair);

  const cle = lireCode(code);
  assert.deepEqual(await essayer(fichier, cle, ici("mac", "donnees")).then((r) => [r.bilan.memoires, r.bilan.taches, r.documents]), [1, 1, 3]);
  await assert.rejects(essayer(fichier, randomBytes(32), ici("t")), /autre code/);

  // Un autre Mac, avec seulement le fichier et le code.
  const neuf = await embarquee(ici("neuf", "donnees"));
  await migrate(neuf);
  mkdirSync(ici("neuf", "documents"));
  writeFileSync(ici("neuf", "documents", "vide.txt"), "déjà là");
  const r = await restaurer(fichier, cle, neuf, ici("neuf", "donnees"), ici("neuf", "documents"));
  assert.deepEqual([r.documents, r.gardes], [2, ["documents/vide.txt"]]);
  const sansDate = async (d: Db) => JSON.parse(JSON.stringify({ ...(await exporter(d)), le: 0 }));
  assert.deepEqual(await sansDate(neuf), await sansDate(db));
  assert.ok(readFileSync(ici("neuf", "documents", "photo.bin")).equals(gros));
  assert.equal(readFileSync(ici("neuf", "documents", "été", "plan.md"), "utf8"), "# Plan secret");
  assert.equal(readFileSync(ici("neuf", "documents", "vide.txt"), "utf8"), "déjà là");
  assert.equal(existsSync(ici("neuf", "documents", "lien.txt")), false);
  await assert.rejects(restaurer(fichier, cle, neuf, ici("neuf", "donnees"), ici("neuf", "documents")), /déjà des données/);
  const suite = new Sauvegardes(neuf, ici("neuf", "donnees"), ici("neuf", "documents"));
  await suite.adopter(cle);
  assert.equal(await suite.code(), code);
  await neuf.close();
  // Rien en clair ne traîne.
  for (const d of [ici("mac", "donnees"), ici("neuf", "donnees")]) assert.deepEqual(readdirSync(d).filter((f) => f.startsWith(".sauvegarde-")), []);
});

test("sauvegarde : fichier abîmé, coupé ou piégé refusé ; panne et silence signalés", async () => {
  const cle = randomBytes(32);
  const f = ici("a.blcs");
  await chiffrer(db, ici("mac", "documents"), cle, f);
  const bon = readFileSync(f);
  const abimer = async (modif: (b: Buffer) => Buffer, attendu: RegExp) => {
    writeFileSync(f, modif(Buffer.from(bon)));
    await assert.rejects(essayer(f, cle, ici("t")), attendu);
  };
  for (const i of [20, 40, bon.length >> 1, bon.length - 1]) await abimer((b) => ((b[i] ^= 1), b), /abîmée/);
  await abimer((b) => b.subarray(0, b.length - 5000), /abîmée/);
  await abimer((b) => b.subarray(0, 42), /abîmée/);
  await abimer(() => Buffer.from("PK une archive quelconque, assez longue pour l'en-tête"), /pas une sauvegarde/);
  for (const c of ["../x", "/etc/x", "documents/../../x", "a//b", "a/./b", "a\\b"]) assert.throws(() => cheminSur(c), /interdit/, c);

  const s = new Sauvegardes(db, ici("mac", "donnees"), ici("mac", "documents"));
  const jours = (n: number) => new Date(Date.UTC(2027, 0, 16 + n, 12));
  assert.deepEqual(await s.alertes(jours(13)), []);
  assert.match((await s.alertes(jours(14)))[0], /pas de copie depuis 14 jours/);
  // Le disque est débranché : rien n'est créé à sa place.
  rmSync(ici("disque"), { recursive: true });
  assert.equal((await s.passer(true))[0].etat, "absente");
  assert.equal(existsSync(ici("disque")), false);
  // Écriture impossible : dite tout de suite, puis oubliée dès que ça remarche.
  mkdirSync(ici("disque"));
  writeFileSync(ici("disque", "BenLeClone"), "un fichier à la place du dossier");
  assert.equal((await s.passer())[0].etat, "échec");
  assert.equal((await s.alertes()).length, 1);
  rmSync(ici("disque", "BenLeClone"));
  assert.equal((await s.passer())[0].etat, "faite");
  assert.deepEqual(await s.alertes(), []);
  assert.equal(await s.oublier(ici("disque")), ici("disque"));
  assert.deepEqual(await s.passer(), []);
});

test("Google Drive : dossier trouvé, ou choix demandé", async () => {
  await assert.rejects(dossierDrive(ici("rien")), /introuvable/);
  mkdirSync(ici("cs", "GoogleDrive-un", "Mon Drive"), { recursive: true });
  mkdirSync(ici("cs", "Dropbox"));
  assert.equal(await dossierDrive(ici("cs")), ici("cs", "GoogleDrive-un", "Mon Drive"));
  mkdirSync(ici("cs", "GoogleDrive-deux", "My Drive"), { recursive: true });
  await assert.rejects(dossierDrive(ici("cs")), /Plusieurs comptes/);
  assert.deepEqual(["/Users/b/Library/CloudStorage/GoogleDrive-x/Mon Drive", "/Volumes/Mon Disque/copies"].map(nomDestination), ["Google Drive", "disque Mon Disque"]);
});

test("commandes : choisir, essayer avec le code, restaurer", { timeout: 60_000 }, async () => {
  const cli = (racine: string, args: string[], input = "") =>
    spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], { cwd: new URL("..", import.meta.url), input, encoding: "utf8", env: { ...process.env, DATABASE_URL: "", REGLAGES: "", DATA_DIR: ici(racine, "donnees"), DOCUMENTS_DIR: ici(racine, "documents") } });
  mkdirSync(ici("usb"));
  mkdirSync(ici("c1", "documents"), { recursive: true });
  writeFileSync(ici("c1", "documents", "a.md"), "bonjour");
  const un = cli("c1", ["sauvegarde-vers", ici("usb")]);
  assert.equal(un.status, 0, un.stderr);
  const code = JSON.parse(readFileSync(ici("c1", "donnees", "sauvegarde.json"), "utf8")).code;
  const essai = cli("c1", ["sauvegarde-essai"], `${code}\n`);
  assert.match(essai.stdout, /✓ Cette sauvegarde se recharge : 0 souvenir.*1 document/, essai.stderr);
  assert.doesNotMatch(essai.stdout, new RegExp(code));
  const f = join(ici("usb", "BenLeClone"), readdirSync(ici("usb", "BenLeClone"))[0]);
  const deux = cli("c2", ["restaurer", f], `${code}\n`);
  assert.equal(deux.status, 0, deux.stderr);
  assert.equal(readFileSync(ici("c2", "documents", "a.md"), "utf8"), "bonjour");
});

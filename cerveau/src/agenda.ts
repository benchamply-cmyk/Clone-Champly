import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Db } from "./db.js";
import { BrainError } from "./erreurs.js";

/*
 * L'agenda du Mac, en lecture seule. Une petite app à part (macos/agenda.js) a l'autorisation macOS et ne rend que
 * les calendriers choisis. Les rendez-vous restent dans la base du Mac : ni copie, ni sauvegarde, ni iPhone, ni Claude.
 */
export interface Calendrier { id: string; nom: string; compte: string }
export interface RendezVous { titre: string; debut: number; fin: number; journee: boolean; libre: boolean; lieu: string; calendrier: string }
interface Reponse { id: string; acces?: "ok" | "attente" | "refuse"; erreur?: string; calendriers?: Calendrier[]; evenements?: RendezVous[] }
interface Lu { le: number; erreur?: string; evenements: RendezVous[] }

const JOUR = 86_400;
const JOURS_LUS = 15;
const FRAIS = 5 * 60;

/** « open » donne à l'app sa propre autorisation ; lancée autrement, macOS regarderait celle de Node. */
const ouvrir = async (app: string): Promise<void> => {
  await promisify(execFile)("/usr/bin/open", ["-W", "-g", "-j", app], { timeout: 130_000 });
};

export class Agenda {
  private file: Promise<unknown> = Promise.resolve();
  constructor(private readonly db: Db, dataDir: string, private readonly app: string, private readonly timezone = "Europe/Paris", private readonly lancer = ouvrir) {
    this.dossier = join(dataDir, "agenda");
  }
  private readonly dossier: string;

  private async garder(cle: string, valeur: unknown) {
    await this.db.query("INSERT INTO etat (cle, valeur) VALUES ($1, $2) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur", [cle, JSON.stringify(valeur)]);
  }
  private async garde<T>(cle: string): Promise<T | null> {
    const [l] = await this.db.query("SELECT valeur FROM etat WHERE cle = $1", [cle]);
    return l ? (JSON.parse(l.valeur) as T) : null;
  }
  async choisis(): Promise<Calendrier[]> {
    return (await this.garde<Calendrier[]>("agenda-choix")) ?? [];
  }

  /** Une seule lecture à la fois : la demande et la réponse sont des fichiers. */
  private demander(ids: string[]): Promise<Reponse> {
    const suite = this.file.catch(() => {}).then(async () => {
      if (!this.app || !existsSync(this.app)) throw new BrainError("La lecture du Calendrier n'est pas installée. Elle n'existe que sur Mac : relance la mise à jour (mode d'emploi, partie 8).", 503);
      const id = randomUUID();
      const [demande, reponse] = [join(this.dossier, "demande.json"), join(this.dossier, "reponse.json")];
      await mkdir(this.dossier, { recursive: true, mode: 0o700 });
      await rm(reponse, { force: true });
      const debut = Date.parse(`${this.jourDe(Date.now() / 1000)}T00:00:00Z`) / 1000 - JOUR; // un jour de marge, pour les fuseaux
      await writeFile(`${demande}.tmp`, JSON.stringify({ id, calendriers: ids, debut, fin: debut + (JOURS_LUS + 2) * JOUR }), { mode: 0o600 });
      await rename(`${demande}.tmp`, demande);
      try {
        await this.lancer(this.app);
        const r = JSON.parse(await readFile(reponse, "utf8").catch(() => "{}")) as Reponse;
        if (r.id !== id) throw new BrainError("Le Calendrier n'a pas répondu. Réessaie dans une minute.", 503);
        if (r.erreur) throw new BrainError(r.erreur, 503);
        if (r.acces === "attente") throw new BrainError("macOS attend ta réponse : autorise l'accès dans la fenêtre affichée, puis réessaie.", 503);
        if (r.acces !== "ok") throw new BrainError("macOS refuse l'accès au Calendrier. Réglages Système > Confidentialité et sécurité > Calendriers : donne l'accès complet à « Agenda Ben Le Clone ».", 403);
        return r;
      } finally {
        await Promise.all([rm(demande, { force: true }), rm(reponse, { force: true })]);
      }
    });
    this.file = suite;
    return suite;
  }

  /** Tous les calendriers du Mac, sans leurs rendez-vous. La première fois, macOS demande l'autorisation. */
  async calendriers(): Promise<(Calendrier & { suivi: boolean })[]> {
    const suivis = new Set((await this.choisis()).map((c) => c.id));
    const tous = (await this.demander([])).calendriers ?? [];
    return tous.sort((a, b) => a.compte.localeCompare(b.compte, "fr") || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id)).map((c) => ({ ...c, suivi: suivis.has(c.id) }));
  }

  async choisir(numeros: number[]): Promise<Calendrier[]> {
    const tous = await this.calendriers();
    const voulus = [...new Set(numeros)].map((n) => {
      if (!tous[n - 1]) throw new BrainError(`Il n'y a pas de calendrier n° ${n}. Écris « Mes calendriers ? » pour voir la liste.`, 404);
      const { suivi: _, ...c } = tous[n - 1];
      return c;
    });
    await this.garder("agenda-choix", voulus);
    await this.actualiser();
    return voulus;
  }

  /** Oublie les calendriers choisis et tous les rendez-vous lus. */
  async oublier() {
    await this.db.query("DELETE FROM etat WHERE cle IN ('agenda','agenda-choix')");
  }

  async actualiser(): Promise<Lu | null> {
    const choix = await this.choisis();
    if (!choix.length) return null;
    const le = Date.now() / 1000;
    let lu: Lu;
    try {
      const r = await this.demander(choix.map((c) => c.id));
      const disparus = choix.filter((c) => !r.calendriers?.some((x) => x.id === c.id));
      lu = { le, evenements: r.evenements ?? [], ...(disparus.length && { erreur: `Calendrier introuvable : ${disparus.map((c) => c.nom).join(", ")}. Écris « Mes calendriers ? » pour choisir à nouveau.` }) };
    } catch (err) {
      if (!(err instanceof BrainError)) console.error(err);
      // Des rendez-vous périmés seraient pris pour vrais : on préfère dire qu'on ne sait pas.
      lu = { le, evenements: [], erreur: err instanceof BrainError ? err.message : "Le Calendrier n'a pas pu être lu." };
    }
    // Ben a pu arrêter ou changer son choix pendant la lecture.
    if (JSON.stringify(await this.choisis()) !== JSON.stringify(choix)) return null;
    await this.garder("agenda", lu);
    return lu;
  }

  /** Les rendez-vous de chaque jour, ou `null` si Ben ne suit aucun calendrier. */
  async parJour(): Promise<{ jours: Map<string, RendezVous[]>; erreur?: string } | null> {
    if (!(await this.choisis()).length) return null;
    const garde = await this.garde<Lu>("agenda");
    const lu = garde && !garde.erreur && garde.le > Date.now() / 1000 - FRAIS ? garde : await this.actualiser();
    const jours = new Map<string, RendezVous[]>();
    for (const e of [...(lu?.evenements ?? [])].sort((a, b) => Number(b.journee) - Number(a.journee) || a.debut - b.debut)) {
      // Un rendez-vous qui finit à minuit n'occupe pas le lendemain.
      const dernier = this.jourDe(Math.max(e.debut, e.fin - 1));
      for (let j = this.jourDe(e.debut), n = 0; j <= dernier && n < 60; j = suivant(j), n++) jours.set(j, [...(jours.get(j) ?? []), e]);
    }
    return { jours, ...(lu?.erreur && { erreur: lu.erreur }) };
  }

  jourDe = (s: number) => new Date(s * 1000).toLocaleDateString("sv-SE", { timeZone: this.timezone });
  private heure = (s: number) => new Date(s * 1000).toLocaleTimeString("fr-FR", { timeZone: this.timezone, hour: "2-digit", minute: "2-digit" });

  enClair(e: RendezVous, jour: string): string {
    const [commence, finit] = [this.jourDe(e.debut) === jour, this.jourDe(Math.max(e.debut, e.fin - 1)) === jour];
    const quand = e.journee || (!commence && !finit) ? "Toute la journée" : commence && finit ? `${this.heure(e.debut)} – ${this.heure(e.fin)}` : commence ? `Dès ${this.heure(e.debut)}` : `Jusqu'à ${this.heure(e.fin)}`;
    return `${quand} : ${e.titre || "Sans titre"}${e.lieu ? `, ${e.lieu.split("\n")[0].slice(0, 80)}` : ""}`;
  }

  /** Heures prises entre 8 h et 19 h, sans compter deux fois ce qui se chevauche. Une journée entière bloque tout, sauf si elle est marquée « libre ». */
  heuresPrises(evenements: RendezVous[], jour: string): number {
    const ferie = (e: RendezVous) => /f[ée]ri[ée]s?|holidays?/i.test(e.calendrier);
    if (evenements.some((e) => e.journee && (!e.libre || ferie(e)))) return 11;
    const minute = (s: number) => {
      const j = this.jourDe(s);
      const [h, m] = this.heure(s).split(":").map(Number);
      return j < jour ? 0 : j > jour ? 1440 : h * 60 + m;
    };
    let [total, jusqua] = [0, 8 * 60];
    for (const e of evenements.filter((x) => !x.journee && !x.libre).sort((a, b) => a.debut - b.debut)) {
      const [de, a] = [Math.max(minute(e.debut), jusqua), Math.min(minute(e.fin), 19 * 60)];
      if (a > de) [total, jusqua] = [total + a - de, a];
    }
    return total / 60;
  }
}
const suivant = (j: string) => new Date(Date.parse(j) + JOUR * 1000).toISOString().slice(0, 10);

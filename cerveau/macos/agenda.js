// Petite app Mac qui lit le Calendrier pour BenLeClone, et rien d'autre : aucune ligne ici ne crée, ne modifie ni n'efface un événement.
// Elle a sa propre autorisation macOS. Elle lit « demande.json » et écrit « reponse.json » dans donnees/agenda, à côté d'elle.
ObjC.import("Foundation");
ObjC.import("EventKit");

const texte = (x) => ObjC.unwrap(x) ?? "";
function run() {
  const dossier = `${texte($.NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent)}/donnees/agenda`;
  const ecrire = (r) => $(JSON.stringify(r)).writeToFileAtomicallyEncodingError($(`${dossier}/reponse.json`), true, $.NSUTF8StringEncoding, null);
  let demande;
  try {
    demande = JSON.parse(texte($.NSString.stringWithContentsOfFileEncodingError($(`${dossier}/demande.json`), $.NSUTF8StringEncoding, null)));
  } catch (e) {
    return; // ouverte à la main : rien à faire
  }
  try {
    ecrire({ id: demande.id, ...lire(demande) });
  } catch (e) {
    ecrire({ id: demande.id, erreur: `Lecture impossible : ${e.message}` });
  }
}

function lire(demande) {
  const etat = () => Number($.EKEventStore.authorizationStatusForEntityType(0));
  let store = $.EKEventStore.alloc.init;
  if (etat() === 0) {
    const fini = () => {};
    if (store.respondsToSelector("requestFullAccessToEventsWithCompletion:")) store.requestFullAccessToEventsWithCompletion(fini);
    else store.requestAccessToEntityTypeCompletion(0, fini);
    for (let i = 0; i < 200 && etat() === 0; i++) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.5));
    store = $.EKEventStore.alloc.init; // l'ancien ne voit pas l'accès qui vient d'être donné
  }
  if (etat() === 0) return { acces: "attente" };
  if (etat() !== 3) return { acces: "refuse" };

  const tous = store.calendarsForEntityType(0);
  const calendriers = [];
  const suivis = $.NSMutableArray.array;
  for (let i = 0; i < Number(tous.count); i++) {
    const c = tous.objectAtIndex(i);
    const id = texte(c.calendarIdentifier);
    calendriers.push({ id, nom: texte(c.title), compte: texte(c.source.title) });
    if (demande.calendriers.includes(id)) suivis.addObject(c);
  }
  const evenements = [];
  // Sans calendrier choisi, aucun événement n'est lu : une liste vide voudrait dire « tous » pour macOS.
  if (Number(suivis.count)) {
    const date = (s) => $.NSDate.dateWithTimeIntervalSince1970(s);
    const trouves = store.eventsMatchingPredicate(store.predicateForEventsWithStartDateEndDateCalendars(date(demande.debut), date(demande.fin), suivis));
    for (let i = 0; i < Math.min(Number(trouves.count), 500); i++) {
      const e = trouves.objectAtIndex(i);
      if (Number(e.status) === 3) continue; // annulé
      evenements.push({
        titre: texte(e.title),
        debut: Number(e.startDate.timeIntervalSince1970),
        fin: Number(e.endDate.timeIntervalSince1970),
        journee: Boolean(e.isAllDay),
        libre: Number(e.availability) === 1,
        lieu: texte(e.location),
        calendrier: texte(e.calendar.title),
      });
    }
  }
  return { acces: "ok", calendriers, evenements };
}

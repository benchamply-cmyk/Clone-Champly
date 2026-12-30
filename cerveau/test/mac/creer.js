// Crée des rendez-vous d'essai sur le Mac de GitHub. Ne sert qu'aux tests, n'est jamais installé.
ObjC.import("EventKit");
function run() {
  const store = $.EKEventStore.alloc.init;
  let source;
  for (let i = 0; i < Number(store.sources.count); i++) if (Number(store.sources.objectAtIndex(i).sourceType) === 0) source = store.sources.objectAtIndex(i);
  const sortie = [`acces ${$.EKEventStore.authorizationStatusForEntityType(0)}`, `source ${source ? ObjC.unwrap(source.title) : "aucune"}`];
  const calendrier = (nom) => {
    const c = $.EKCalendar.calendarForEntityTypeEventStore(0, store);
    c.title = nom;
    c.source = source;
    sortie.push(`${nom} ${store.saveCalendarCommitError(c, true, null)}`);
    return c;
  };
  const evenement = (cal, titre, heures, duree, regler = () => {}) => {
    const e = $.EKEvent.eventWithEventStore(store);
    e.title = titre;
    e.calendar = cal;
    e.startDate = $.NSDate.dateWithTimeIntervalSinceNow(heures * 3600);
    e.endDate = $.NSDate.dateWithTimeIntervalSinceNow((heures + duree) * 3600);
    regler(e);
    sortie.push(`${titre} ${store.saveEventSpanCommitError(e, 1, true, null)}`);
  };
  const suivi = calendrier("Essai suivi");
  evenement(suivi, "Réunion d'essai", 2, 1, (e) => (e.location = "Lyon"));
  evenement(suivi, "Journée d'essai", 48, 1, (e) => (e.allDay = true));
  evenement(suivi, "Répétée", 3, 1, (e) => e.addRecurrenceRule($.EKRecurrenceRule.alloc.initRecurrenceWithFrequencyIntervalEnd(0, 1, $())));
  evenement(calendrier("Essai ignoré"), "Privé", 2, 1);
  $(sortie.join("\n")).writeToFileAtomicallyEncodingError($("/tmp/creer.txt"), true, 4, null);
}

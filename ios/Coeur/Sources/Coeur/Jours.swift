import Foundation

/// Les dates voyagent en texte « AAAA-MM-JJ » : un jour, sans heure ni fuseau.
public enum Jour {
    public static func texte(_ date: Date, _ calendrier: Calendar = .current) -> String {
        let c = calendrier.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    public static func date(_ texte: String, heure: Int = 12, minute: Int = 0, _ calendrier: Calendar = .current) -> Date? {
        let p = texte.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendrier.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: heure, minute: minute))
    }
}

public struct Rappel: Equatable, Sendable {
    public var date: Date
    public var titre: String
    public var texte: String
}

/// iOS n'exécute rien en arrière-plan de façon fiable : on programme d'avance les 14 prochains matins,
/// et on recommence à chaque changement.
public func rappels(_ taches: [Tache], maintenant: Date, heure: Int = 8, minute: Int = 30, jours: Int = 14, calendrier: Calendar = .current) -> [Rappel] {
    (0..<jours).compactMap { n in
        guard let j = calendrier.date(byAdding: .day, value: n, to: maintenant) else { return nil }
        let jour = Jour.texte(j, calendrier)
        guard let date = Jour.date(jour, heure: heure, minute: minute, calendrier), date > maintenant else { return nil }
        let duJour = taches.filter { $0.echeance == jour }
        let retard = taches.filter { ($0.echeance ?? "9999") < jour }
        guard !duJour.isEmpty || !retard.isEmpty else { return nil }
        let titre = [duJour.isEmpty ? nil : "\(duJour.count) pour aujourd'hui", retard.isEmpty ? nil : "\(retard.count) en retard"].compactMap { $0 }.joined(separator: ", ")
        let toutes = duJour + retard
        let suite = toutes.count > 3 ? " · et \(toutes.count - 3) autre(s)" : ""
        return Rappel(date: date, titre: titre, texte: toutes.prefix(3).map { String($0.titre.prefix(60)) }.joined(separator: " · ") + suite)
    }
}

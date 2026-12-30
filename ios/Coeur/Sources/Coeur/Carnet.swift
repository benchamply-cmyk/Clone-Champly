import Foundation

public struct Refus: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var texte: String
    public var erreur: String
}

public struct Reponse: Codable, Sendable {
    public struct Rejet: Codable, Sendable {
        public var id: String
        public var erreur: String
    }
    public var refus: [Rejet]
    public var instantane: Instantane
}

/// Toute la mémoire du téléphone : la dernière copie reçue du Mac, plus ce qui a été fait depuis.
/// Marche seul, sans Mac ni réseau.
public struct Carnet: Codable, Sendable {
    public private(set) var recu = Instantane()
    public private(set) var attente: [Operation] = []
    public private(set) var refus: [Refus] = []
    public private(set) var synchroLe: Date?
    /// Ce que Ben voit : la copie du Mac avec ses propres actions par-dessus.
    public private(set) var vue = Instantane()

    public init() {}

    public mutating func ajouter(_ o: Operation, aujourdhui: String) {
        attente.append(o)
        vue.appliquer(o, aujourdhui: aujourdhui)
    }

    /// Le Mac a répondu à `envoyees`. Ce qui a été ajouté pendant l'échange reste en attente.
    public mutating func absorber(_ reponse: Reponse, envoyees: [Operation], aujourdhui: String, maintenant: Date = Date()) {
        let faites = Set(envoyees.map(\.id))
        for r in reponse.refus {
            if let o = envoyees.first(where: { $0.id == r.id }) { refus.append(Refus(id: o.id, texte: o.resume, erreur: r.erreur)) }
        }
        attente.removeAll { faites.contains($0.id) }
        recu = reponse.instantane
        vue = recu
        for o in attente { vue.appliquer(o, aujourdhui: aujourdhui) }
        synchroLe = maintenant
    }

    public mutating func oublierRefus(_ id: String) { refus.removeAll { $0.id == id } }
}

extension Instantane {
    mutating func appliquer(_ o: Operation, aujourdhui: String) {
        switch o.action {
        case .retenir:
            guard let id = o.cible, let contenu = o.contenu else { return }
            souvenirs.insert(Souvenir(id: id, type: o.genre ?? "note", titre: "", contenu: contenu, projet: o.projet, source_url: nil, le: aujourdhui), at: 0)
        case .corriger:
            guard let i = souvenirs.firstIndex(where: { $0.id == o.cible }), let contenu = o.contenu else { return }
            souvenirs[i].contenu = contenu
            souvenirs[i].le = aujourdhui
        case .tache:
            guard let id = o.cible, let titre = o.titre else { return }
            taches.append(Tache(id: id, titre: titre, projet: o.projet, echeance: o.echeance, priorite: "moyenne", statut: "à faire", reports: 0))
        case .maj_tache:
            guard let i = taches.firstIndex(where: { $0.id == o.cible }) else { return }
            if let e = o.echeance {
                if let avant = taches[i].echeance, e > avant { taches[i].reports += 1 }
                taches[i].echeance = e
            }
            if let s = o.statut {
                taches[i].statut = s
                if s == "terminée" || s == "abandonnée" { taches.remove(at: i) }
            }
        case .projet:
            guard let nom = o.projet else { return }
            let i = projets.firstIndex { $0.nom.lowercased() == nom.lowercased() } ?? {
                projets.append(Projet(id: o.id, nom: nom, but: "", statut: "en cours", prochain_pas: "", alertes: []))
                return projets.count - 1
            }()
            if let s = o.statut { projets[i].statut = s }
            if let p = o.prochain_pas { projets[i].prochain_pas = p }
            // Les alertes sont calculées par le Mac : on retire seulement celle qui vient d'être réglée.
            if !projets[i].prochain_pas.isEmpty { projets[i].alertes.removeAll { $0 == "pas de prochain pas" } }
        }
    }

    /// Les plus urgentes d'abord, comme sur le Mac.
    public var tachesTriees: [Tache] {
        let rang = ["haute": 0, "moyenne": 1, "basse": 2]
        return taches.enumerated().sorted { a, b in
            let (x, y) = (a.element, b.element)
            let (ex, ey) = (x.echeance ?? "9999", y.echeance ?? "9999")
            if ex != ey { return ex < ey }
            let (rx, ry) = (rang[x.priorite] ?? 1, rang[y.priorite] ?? 1)
            return rx != ry ? rx < ry : a.offset < b.offset
        }.map(\.element)
    }

    /// Recherche par mots, sans accents ni majuscules ; les souvenirs qui contiennent le plus de mots d'abord.
    public func chercher(_ requete: String) -> [Souvenir] {
        let mots = requete.simplifie.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).map(String.init).filter { $0.count > 1 }
        guard !mots.isEmpty else { return souvenirs }
        return souvenirs.enumerated().compactMap { i, m -> (Int, Int, Souvenir)? in
            let titre = [m.titre, m.projet ?? ""].joined(separator: " ").simplifie
            let texte = m.contenu.simplifie
            let score = mots.reduce(0) { $0 + (titre.contains($1) ? 2 : 0) + (texte.contains($1) ? 1 : 0) }
            let trouves = mots.filter { titre.contains($0) || texte.contains($0) }.count
            return trouves == 0 ? nil : (trouves * 100 + score, i, m)
        }.sorted { $0.0 != $1.0 ? $0.0 > $1.0 : $0.1 < $1.1 }.map(\.2)
    }
}

extension String {
    var simplifie: String { folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR")) }
}

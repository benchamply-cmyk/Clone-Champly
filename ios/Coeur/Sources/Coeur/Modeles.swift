import Foundation

public struct Souvenir: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var type: String
    public var titre: String
    public var contenu: String
    public var projet: String?
    public var source_url: String?
    public var le: String
}

public struct Tache: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var titre: String
    public var projet: String?
    public var echeance: String?
    public var priorite: String
    public var statut: String
    public var reports: Int
}

public struct Projet: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var nom: String
    public var but: String
    public var statut: String
    public var prochain_pas: String
    public var alertes: [String]
}

public struct Instantane: Codable, Sendable {
    public var projets: [Projet] = []
    public var taches: [Tache] = []
    public var souvenirs: [Souvenir] = []
    public init() {}
}

/// Ce que Ben a fait sur le téléphone et que le Mac ne sait pas encore. Les champs vides ne sont pas envoyés.
public struct Operation: Codable, Identifiable, Hashable, Sendable {
    public enum Action: String, Codable, Sendable { case retenir, corriger, tache, maj_tache, projet }
    public var id: String
    public var action: Action
    public var cible: String?
    public var contenu: String?
    public var genre: String?
    public var titre: String?
    public var projet: String?
    public var echeance: String?
    public var statut: String?
    public var prochain_pas: String?

    init(_ action: Action, cible: String? = nil) {
        id = nouvelId()
        self.action = action
        self.cible = cible
    }

    public static func retenir(_ contenu: String, genre: String, projet: String?) -> Operation {
        var o = Operation(.retenir, cible: nouvelId())
        (o.contenu, o.genre, o.projet) = (contenu, genre, projet)
        return o
    }
    public static func corriger(_ souvenir: String, contenu: String) -> Operation {
        var o = Operation(.corriger, cible: souvenir)
        o.contenu = contenu
        return o
    }
    public static func ajouterTache(_ titre: String, projet: String?, echeance: String?) -> Operation {
        var o = Operation(.tache, cible: nouvelId())
        (o.titre, o.projet, o.echeance) = (titre, projet, echeance)
        return o
    }
    public static func majTache(_ tache: String, statut: String? = nil, echeance: String? = nil) -> Operation {
        var o = Operation(.maj_tache, cible: tache)
        (o.statut, o.echeance) = (statut, echeance)
        return o
    }
    public static func majProjet(_ nom: String, statut: String? = nil, prochainPas: String? = nil) -> Operation {
        var o = Operation(.projet)
        (o.projet, o.statut, o.prochain_pas) = (nom, statut, prochainPas)
        return o
    }

    /// Pour montrer à Ben ce qui a été refusé, sans rien perdre de ce qu'il avait écrit.
    public var resume: String {
        switch action {
        case .retenir, .corriger: return contenu ?? ""
        case .tache: return "Tâche : \(titre ?? "")"
        case .maj_tache: return "Tâche modifiée : \([statut, echeance].compactMap { $0 }.joined(separator: ", "))"
        case .projet: return "Projet \(projet ?? "") : \([statut, prochain_pas].compactMap { $0 }.joined(separator: ", "))"
        }
    }
}

func nouvelId() -> String { UUID().uuidString.lowercased() }

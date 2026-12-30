import XCTest
@testable import Coeur

final class CoeurTests: XCTestCase {
    let jour = "2026-12-30"
    let calendrier: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Europe/Paris")!
        return c
    }()

    func testHorsLignePuisSynchro() throws {
        var c = Carnet()
        let note = Operation.retenir("Léa préfère le matin", genre: "préférence", projet: nil)
        let tache = Operation.ajouterTache("Appeler Léa", projet: "Flemme", echeance: "2026-12-31")
        c.ajouter(note, aujourdhui: jour)
        c.ajouter(tache, aujourdhui: jour)
        c.ajouter(.majTache(tache.cible!, echeance: "2027-01-05"), aujourdhui: jour)
        c.ajouter(.majProjet("Flemme", prochainPas: "Devis"), aujourdhui: jour)
        XCTAssertEqual(c.vue.taches.first?.reports, 1)
        XCTAssertEqual(c.vue.projets.first?.prochain_pas, "Devis")

        // Rien ne se perd en fermant l'app.
        c = try JSONDecoder().decode(Carnet.self, from: JSONEncoder().encode(c))
        let envoyees = c.attente
        XCTAssertEqual(envoyees.count, 4)
        c.ajouter(.retenir("Ajouté pendant l'échange", genre: "note", projet: nil), aujourdhui: jour)

        var mac = Instantane()
        mac.taches = [Tache(id: tache.cible!, titre: "Appeler Léa", projet: "Flemme", echeance: "2027-01-05", priorite: "moyenne", statut: "à faire", reports: 1)]
        c.absorber(Reponse(refus: [.init(id: note.id, erreur: "Refusé")], instantane: mac), envoyees: envoyees, aujourdhui: jour)
        XCTAssertEqual(c.attente.count, 1)
        XCTAssertEqual(c.vue.souvenirs.map(\.contenu), ["Ajouté pendant l'échange"])
        XCTAssertEqual(c.refus.first?.texte, "Léa préfère le matin")
        c.ajouter(.majTache(tache.cible!, statut: "terminée"), aujourdhui: jour)
        XCTAssertTrue(c.vue.taches.isEmpty)
    }

    func testRechercheEtTri() {
        var c = Carnet()
        for t in ["Le vélo de Zoé est réparé", "Zoé arrive mardi", "Rien à voir"] { c.ajouter(.retenir(t, genre: "note", projet: nil), aujourdhui: jour) }
        XCTAssertEqual(c.vue.chercher("VELO zoe").map(\.contenu), ["Le vélo de Zoé est réparé", "Zoé arrive mardi"])
        XCTAssertEqual(c.vue.chercher("").count, 3)
        for (t, e) in [("sans date", nil), ("tard", "2027-02-01"), ("tôt", "2027-01-01")] as [(String, String?)] { c.ajouter(.ajouterTache(t, projet: nil, echeance: e), aujourdhui: jour) }
        XCTAssertEqual(c.vue.tachesTriees.map(\.titre), ["tôt", "tard", "sans date"])
    }

    func testRappels() {
        let t = [Tache(id: "1", titre: "Payer", projet: nil, echeance: "2027-01-01", priorite: "moyenne", statut: "à faire", reports: 0)]
        let r = rappels(t, maintenant: Jour.date(jour, heure: 9, calendrier)!, jours: 4, calendrier: calendrier)
        XCTAssertEqual(r.map(\.titre), ["1 pour aujourd'hui", "1 en retard"])
        XCTAssertEqual(r.first?.date, Jour.date("2027-01-01", heure: 8, minute: 30, calendrier))
        XCTAssertTrue(rappels([], maintenant: Date()).isEmpty)
    }

    func testLien() throws {
        let cle = String(repeating: "A", count: 43)
        let id = "6f1c2f0e-1111-4222-8333-444455556666"
        func lien(_ a: String, _ c: String = cle) throws -> Lien { try Lien(URL(string: "benleclone://lier?a=\(a)&i=\(id)&c=\(c)")!) }
        XCTAssertEqual(try lien("http%3A%2F%2Fmac.local%3A8788").nomDuMac, "mac.local")
        XCTAssertThrowsError(try lien("https%3A%2F%2Fexemple.com"))
        XCTAssertThrowsError(try lien("http%3A%2F%2Fexemple.com"))
        XCTAssertThrowsError(try lien("http%3A%2F%2Fmac.local%3A8788", "court"))
        XCTAssertThrowsError(try Lien(URL(string: "https://exemple.com")!))
    }

    func testChiffrement() throws {
        let cle = Data(repeating: 7, count: 32)
        let boite = try sceller(Data("é".utf8), cle: cle, contexte: "a")
        XCTAssertEqual(try ouvrir(boite, cle: cle, contexte: "a"), Data("é".utf8))
        XCTAssertThrowsError(try ouvrir(boite, cle: cle, contexte: "b"))
        XCTAssertThrowsError(try ouvrir(boite, cle: Data(repeating: 8, count: 32), contexte: "a"))
    }

    /// Avec le vrai programme du Mac : `LIEN=benleclone://… swift test --filter testAvecLeMac`.
    func testAvecLeMac() async throws {
        guard let texte = ProcessInfo.processInfo.environment["LIEN"], let url = URL(string: texte) else { throw XCTSkip("LIEN absent") }
        let lien = try Lien(url)
        var c = Carnet()
        let t = Operation.ajouterTache("Essai depuis l'iPhone", projet: "Été", echeance: "2030-01-01")
        for o in [t, .retenir("Écrit hors ligne", genre: "décision", projet: "Été"), .retenir("mdp: azerty123", genre: "note", projet: nil), .majProjet("Été", statut: "en pause", prochainPas: "Nager")] { c.ajouter(o, aujourdhui: jour) }
        let envoyees = c.attente
        for _ in 0..<2 { c.absorber(try await synchroniser(lien, envoyees), envoyees: envoyees, aujourdhui: jour) }
        XCTAssertEqual(c.vue.taches.map(\.titre), ["Essai depuis l'iPhone"])
        XCTAssertEqual(c.vue.souvenirs.map(\.contenu), ["Écrit hors ligne"])
        XCTAssertEqual(c.vue.projets.map(\.prochain_pas), ["Nager"])
        XCTAssertTrue(c.attente.isEmpty)
        XCTAssertEqual(c.refus.first?.texte, "mdp: azerty123")
    }
}

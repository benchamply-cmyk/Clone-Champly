import Coeur
import Foundation
import Observation

/// L'état de l'app : le carnet, rangé sur l'iPhone, et le lien facultatif vers le Mac.
@MainActor @Observable
final class Magasin {
    private(set) var carnet = Carnet()
    private(set) var lien: Lien?
    private(set) var synchroEnCours = false
    private(set) var erreurSynchro: String?
    var alerte: String?
    private var charge = false

    private let fichier: URL = {
        if modeEssai { return FileManager.default.temporaryDirectory.appendingPathComponent("essai-\(UUID().uuidString).json") }
        return URL.applicationSupportDirectory.appendingPathComponent("carnet.json")
    }()

    var vue: Instantane { carnet.vue }
    var nomsProjets: [String] { vue.projets.filter { $0.statut != "terminé" }.map(\.nom) }

    func charger() {
        guard !charge else { return }
        charge = true
        lien = Trousseau.lire()
        guard FileManager.default.fileExists(atPath: fichier.path) else { return }
        do {
            carnet = try JSONDecoder().decode(Carnet.self, from: Data(contentsOf: fichier))
        } catch {
            // Jamais d'écrasement : le fichier illisible est mis de côté.
            try? FileManager.default.moveItem(at: fichier, to: fichier.appendingPathExtension("illisible-\(Int(Date().timeIntervalSince1970))"))
            alerte = "La copie de cet iPhone est illisible. Elle a été mise de côté ; synchronise avec ton Mac pour repartir."
        }
    }

    /// Enregistré sur l'iPhone d'abord, envoyé au Mac ensuite, quand il est joignable.
    func faire(_ operation: Operation) {
        carnet.ajouter(operation, aujourdhui: Jour.texte(Date()))
        enregistrer()
        Task { await synchroniserMaintenant() }
    }

    func oublierRefus(_ id: String) {
        carnet.oublierRefus(id)
        enregistrer()
    }

    private func enregistrer() {
        do {
            try FileManager.default.createDirectory(at: fichier.deletingLastPathComponent(), withIntermediateDirectories: true)
            // Chiffré par iOS tant que l'iPhone est verrouillé, et jamais envoyé dans iCloud.
            try JSONEncoder().encode(carnet).write(to: fichier, options: [.atomic, .completeFileProtection])
            var url = fichier
            var valeurs = URLResourceValues()
            valeurs.isExcludedFromBackup = true
            try url.setResourceValues(valeurs)
        } catch {
            alerte = "Impossible d'enregistrer sur l'iPhone : \(error.localizedDescription)"
        }
        let taches = vue.tachesTriees
        Task { await Notifications.programmer(taches) }
    }

    func synchroniserMaintenant() async {
        guard let lien, !synchroEnCours else { return }
        synchroEnCours = true
        defer { synchroEnCours = false }
        do {
            repeat {
                let envoyees = carnet.attente
                let reponse = try await synchroniser(lien, envoyees)
                guard self.lien == lien else { return }
                carnet.absorber(reponse, envoyees: envoyees, aujourdhui: Jour.texte(Date()))
                enregistrer()
            } while !carnet.attente.isEmpty
            erreurSynchro = nil
        } catch {
            erreurSynchro = error.localizedDescription
        }
    }

    func lier(_ nouveau: Lien) async {
        guard Trousseau.garder(nouveau) else {
            alerte = "Impossible de ranger la clé dans le trousseau de l'iPhone."
            return
        }
        lien = nouveau
        await synchroniserMaintenant()
    }

    func delier() {
        Trousseau.effacer()
        lien = nil
        erreurSynchro = nil
    }

    func toutEffacer() {
        delier()
        carnet = Carnet()
        enregistrer()
    }
}

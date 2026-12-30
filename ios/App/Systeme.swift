import Coeur
import Foundation
import LocalAuthentication
import Observation
import Security
import UserNotifications

let modeEssai: Bool = {
    #if DEBUG
    return ProcessInfo.processInfo.arguments.contains("-essai")
    #else
    return false
    #endif
}()

/// Face ID, Touch ID ou le code de l'iPhone.
@MainActor @Observable
final class Verrou {
    private(set) var ouvert = modeEssai
    private var enCours = false

    func fermer() { ouvert = modeEssai }

    func demander() async {
        guard !ouvert, !enCours else { return }
        enCours = true
        defer { enCours = false }
        let contexte = LAContext()
        // Sans code sur l'iPhone, il n'y a rien à demander.
        guard contexte.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            ouvert = true
            return
        }
        ouvert = (try? await contexte.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Ouvrir ta mémoire")) ?? false
    }
}

/// Le lien vers le Mac contient la clé de chiffrement : il reste dans le trousseau de cet iPhone.
enum Trousseau {
    private static let requete: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "fr.champly.benleclone",
        kSecAttrAccount as String: "lien",
    ]

    static func lire() -> Lien? {
        var q = requete
        q[kSecReturnData as String] = true
        var resultat: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &resultat) == errSecSuccess, let d = resultat as? Data else { return nil }
        return try? JSONDecoder().decode(Lien.self, from: d)
    }

    static func garder(_ lien: Lien) -> Bool {
        effacer()
        guard let d = try? JSONEncoder().encode(lien) else { return false }
        var q = requete
        q[kSecValueData as String] = d
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    static func effacer() { SecItemDelete(requete as CFDictionary) }
}

enum Notifications {
    static func programmer(_ taches: [Tache]) async {
        let centre = UNUserNotificationCenter.current()
        centre.removeAllPendingNotificationRequests()
        let liste = rappels(taches, maintenant: Date())
        guard !modeEssai, !liste.isEmpty, (try? await centre.requestAuthorization(options: [.alert, .sound])) == true else { return }
        for r in liste {
            let contenu = UNMutableNotificationContent()
            contenu.title = r.titre
            contenu.body = r.texte
            contenu.sound = .default
            let quand = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: r.date)
            let demande = UNNotificationRequest(identifier: Jour.texte(r.date), content: contenu, trigger: UNCalendarNotificationTrigger(dateMatching: quand, repeats: false))
            try? await centre.add(demande)
        }
    }
}

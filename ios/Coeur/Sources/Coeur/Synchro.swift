import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(CryptoKit)
import CryptoKit
#else
import Crypto
#endif

public struct ErreurSynchro: LocalizedError, Equatable {
    public let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

/// Le lien du QR code affiché par le Mac : son adresse sur le réseau local et la clé partagée.
public struct Lien: Codable, Equatable, Sendable {
    public let adresse: URL
    public let id: String
    let cle: Data

    public init(_ url: URL) throws {
        let c = URLComponents(url: url, resolvingAgainstBaseURL: false)
        func champ(_ nom: String) -> String? { c?.queryItems?.first { $0.name == nom }?.value }
        guard c?.scheme == "benleclone", c?.host == "lier",
              let id = champ("i"), UUID(uuidString: id) != nil,
              let cle = champ("c").flatMap(Data.init(base64url:)), cle.count == 32,
              let adresse = champ("a").flatMap(URL.init(string:)), adresse.scheme == "http",
              // Jamais une adresse sur Internet : la mémoire ne va que vers une machine du réseau local.
              let hote = adresse.host?.lowercased(), hote.hasSuffix(".local") || hote == "localhost"
        else { throw ErreurSynchro("Ce code ne vient pas de BenLeClone.") }
        (self.adresse, self.id, self.cle) = (adresse, id.lowercased(), cle)
    }

    public var nomDuMac: String { adresse.host ?? "Mac" }
}

extension Data {
    init?(base64url s: String) {
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while t.count % 4 != 0 { t += "=" }
        self.init(base64Encoded: t)
    }
}

func sceller(_ clair: Data, cle: Data, contexte: String) throws -> String {
    let boite = try AES.GCM.seal(clair, using: SymmetricKey(data: cle), authenticating: Data(contexte.utf8))
    return boite.combined!.base64EncodedString()
}
func ouvrir(_ boite: String, cle: Data, contexte: String) throws -> Data {
    guard let brut = Data(base64Encoded: boite) else { throw ErreurSynchro("Réponse illisible.") }
    return try AES.GCM.open(AES.GCM.SealedBox(combined: brut), using: SymmetricKey(data: cle), authenticating: Data(contexte.utf8))
}
func empreinte(_ texte: String) -> String {
    SHA256.hash(data: Data(texte.utf8)).map { String(format: "%02x", $0) }.joined()
}

/// Envoie les actions en attente au Mac et reçoit la mémoire à jour, le tout chiffré.
public func synchroniser(_ lien: Lien, _ operations: [Operation], session: URLSession = .shared) async throws -> Reponse {
    struct Demande: Encodable { let operations: [Operation] }
    struct Enveloppe: Encodable { let id: String; let boite: String }
    struct Retour: Decodable { let boite: String }

    let boite = try sceller(JSONEncoder().encode(Demande(operations: operations)), cle: lien.cle, contexte: "benleclone-1:demande:\(lien.id)")
    var requete = URLRequest(url: lien.adresse.appendingPathComponent("synchro"), timeoutInterval: 15)
    requete.httpMethod = "POST"
    requete.setValue("application/json", forHTTPHeaderField: "content-type")
    requete.httpBody = try JSONEncoder().encode(Enveloppe(id: lien.id, boite: boite))

    let (donnees, http): (Data, URLResponse)
    do {
        (donnees, http) = try await session.data(for: requete)
    } catch {
        throw ErreurSynchro("Mac injoignable. Il doit être allumé et sur le même Wi-Fi.")
    }
    switch (http as? HTTPURLResponse)?.statusCode {
    case 200: break
    case 403: throw ErreurSynchro("Le Mac refuse cet iPhone. Son accès a peut-être été coupé.")
    default: throw ErreurSynchro("Le Mac a répondu par une erreur. Réessaie plus tard.")
    }
    do {
        let clair = try ouvrir(JSONDecoder().decode(Retour.self, from: donnees).boite, cle: lien.cle, contexte: "benleclone-1:reponse:\(lien.id):\(empreinte(boite))")
        return try JSONDecoder().decode(Reponse.self, from: clair)
    } catch {
        throw ErreurSynchro("Réponse du Mac illisible. BenLeClone est-il à jour des deux côtés ?")
    }
}

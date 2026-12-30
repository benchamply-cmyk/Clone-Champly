import SwiftUI

@main
struct BenLeCloneApp: App {
    @State private var magasin = Magasin()
    @State private var verrou = Verrou()
    @State private var lienRecu: URL?
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Group {
                if verrou.ouvert {
                    Accueil(lienRecu: $lienRecu).environment(magasin)
                } else {
                    EcranVerrouille(verrou: verrou)
                }
            }
            // Cache le contenu dans le sélecteur d'apps.
            .overlay { if phase != .active { Rectangle().fill(.background).ignoresSafeArea() } }
            .onOpenURL { lienRecu = $0 }
            .onChange(of: phase, initial: true) { _, nouvelle in
                switch nouvelle {
                case .background: verrou.fermer()
                case .active: Task { await reprendre() }
                default: break
                }
            }
        }
    }

    private func reprendre() async {
        await verrou.demander()
        guard verrou.ouvert else { return }
        magasin.charger()
        await magasin.synchroniserMaintenant()
    }
}

struct EcranVerrouille: View {
    let verrou: Verrou
    var body: some View {
        VStack(spacing: 16) {
            Image("AvatarDuo").accessibilityHidden(true)
            Image("Symbole").accessibilityHidden(true)
            Text("Ben Le Clone est verrouillé")
            Button("Déverrouiller") { Task { await verrou.demander() } }.buttonStyle(.borderedProminent)
                .tint(Color(red: 39 / 255, green: 71 / 255, blue: 199 / 255)) // Bleu profond : texte blanc lisible, même en mode sombre.
        }
    }
}

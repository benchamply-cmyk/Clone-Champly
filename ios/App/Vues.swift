import Coeur
import SwiftUI

struct Accueil: View {
    @Environment(Magasin.self) private var magasin
    @Binding var lienRecu: URL?
    @State private var aLier: Lien?

    var body: some View {
        @Bindable var magasin = magasin
        TabView {
            VueTaches().tabItem { Label("Tâches", systemImage: "checklist") }
            VueMemoire().tabItem { Label("Mémoire", systemImage: "brain") }
            VueProjets().tabItem { Label("Projets", systemImage: "folder") }
            VueReglages().tabItem { Label("Réglages", systemImage: "gearshape") }
        }
        .alert("Ben Le Clone", isPresented: Binding(get: { magasin.alerte != nil }, set: { if !$0 { magasin.alerte = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(magasin.alerte ?? "") }
        .onChange(of: lienRecu, initial: true) { _, url in
            guard let url else { return }
            lienRecu = nil
            examiner(url)
        }
        // N'importe quelle page peut ouvrir un lien : Ben confirme toujours.
        .confirmationDialog("Lier cet iPhone à \(aLier?.nomDuMac ?? "ce Mac") ?", isPresented: Binding(get: { aLier != nil }, set: { if !$0 { aLier = nil } }), titleVisibility: .visible, presenting: aLier) { lien in
            Button("Lier") { Task { await magasin.lier(lien) } }
            Button("Annuler", role: .cancel) {}
        } message: { _ in Text("Ta mémoire sera synchronisée avec ce Mac. N'accepte que si tu viens de scanner le code affiché par ton Mac.") }
    }

    private func examiner(_ url: URL) {
        do {
            let lien = try Lien(url)
            if magasin.lien != nil { magasin.alerte = "Cet iPhone est déjà lié. Délie-le d'abord dans Réglages." } else { aLier = lien }
        } catch {
            magasin.alerte = error.localizedDescription
        }
    }
}

/// Écran sans contenu : le clone fait patienter.
struct VueVide: View {
    let titre: String
    let detail: String
    init(_ titre: String, detail: String = "") {
        self.titre = titre
        self.detail = detail
    }
    var body: some View {
        ContentUnavailableView {
            VStack(spacing: 12) {
                Image("AvatarClone").clipShape(Circle()).accessibilityHidden(true)
                Text(titre)
            }
        } description: {
            if !detail.isEmpty { Text(detail) }
        }
    }
}

// MARK: - Tâches

struct VueTaches: View {
    @Environment(Magasin.self) private var magasin
    @State private var ajout = false
    @State private var aDater: Tache?

    var body: some View {
        NavigationStack {
            List(magasin.vue.tachesTriees) { LigneTache(tache: $0) { aDater = $0 } }
                .overlay { if magasin.vue.taches.isEmpty { VueVide("Aucune tâche ouverte") } }
                .refreshable { await magasin.synchroniserMaintenant() }
                .navigationTitle("Tâches")
                .toolbar { Button("Ajouter une tâche", systemImage: "plus") { ajout = true } }
                .sheet(isPresented: $ajout) { NouvelleTache(projet: nil) }
                .sheet(item: $aDater) { ChoixDate(tache: $0) }
        }
    }
}

struct LigneTache: View {
    @Environment(Magasin.self) private var magasin
    let tache: Tache
    let dater: (Tache) -> Void

    private var enRetard: Bool { (tache.echeance ?? "9999") < Jour.texte(Date()) }
    private var details: String {
        [
            tache.projet,
            tache.echeance.flatMap { Jour.date($0) }?.formatted(date: .abbreviated, time: .omitted),
            enRetard ? "en retard" : nil,
            tache.reports > 0 ? "reportée \(tache.reports) fois" : nil,
        ].compactMap { $0 }.joined(separator: " · ")
    }

    var body: some View {
        HStack {
            Button("Terminer « \(tache.titre) »", systemImage: "circle") { magasin.faire(.majTache(tache.id, statut: "terminée")) }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .font(.title3)
            VStack(alignment: .leading) {
                Text(tache.titre)
                if !details.isEmpty { Text(details).font(.footnote).foregroundStyle(enRetard ? .red : .secondary) }
            }
        }
        .swipeActions {
            Button("Abandonner") { magasin.faire(.majTache(tache.id, statut: "abandonnée")) }
            Button(tache.echeance == nil ? "Dater" : "Reporter") { dater(tache) }.tint(.blue)
        }
    }
}

struct ChoixDate: View {
    @Environment(Magasin.self) private var magasin
    @Environment(\.dismiss) private var fermer
    let tache: Tache
    @State private var date = Calendar.current.date(byAdding: .day, value: 1, to: Date()) ?? Date()

    var body: some View {
        NavigationStack {
            Form { DatePicker(tache.titre, selection: $date, in: Date()..., displayedComponents: .date).datePickerStyle(.graphical) }
                .navigationTitle("Nouvelle date")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Annuler") { fermer() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Enregistrer") {
                            magasin.faire(.majTache(tache.id, echeance: Jour.texte(date)))
                            fermer()
                        }
                    }
                }
        }
    }
}

struct ChoixProjet: View {
    @Environment(Magasin.self) private var magasin
    @Binding var projet: String?
    var body: some View {
        Picker("Projet", selection: $projet) {
            Text("Aucun").tag(String?.none)
            ForEach(magasin.nomsProjets, id: \.self) { Text($0).tag(String?.some($0)) }
        }
    }
}

struct NouvelleTache: View {
    @Environment(Magasin.self) private var magasin
    @Environment(\.dismiss) private var fermer
    @State var projet: String?
    @State private var titre = ""
    @State private var avecDate = false
    @State private var date = Date()

    var body: some View {
        NavigationStack {
            Form {
                TextField("Que faut-il faire ?", text: $titre, axis: .vertical)
                Toggle("Pour une date", isOn: $avecDate)
                if avecDate { DatePicker("Date", selection: $date, in: Date()..., displayedComponents: .date) }
                ChoixProjet(projet: $projet)
            }
            .navigationTitle("Nouvelle tâche")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annuler") { fermer() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Ajouter") {
                        magasin.faire(.ajouterTache(String(titre.net.prefix(500)), projet: projet, echeance: avecDate ? Jour.texte(date) : nil))
                        fermer()
                    }.disabled(titre.net.isEmpty)
                }
            }
        }
    }
}

// MARK: - Mémoire

struct VueMemoire: View {
    @Environment(Magasin.self) private var magasin
    @State private var requete = ""
    @State private var ajout = false

    var body: some View {
        let trouves = magasin.vue.chercher(requete)
        NavigationStack {
            List(trouves) { m in
                NavigationLink(value: m.id) { LigneSouvenir(souvenir: m) }
            }
            .overlay {
                if trouves.isEmpty {
                    if requete.isEmpty { VueVide("Rien en mémoire") } else { ContentUnavailableView.search(text: requete) }
                }
            }
            .navigationDestination(for: String.self) { DetailSouvenir(id: $0) }
            .searchable(text: $requete, prompt: "Chercher dans ma mémoire")
            .refreshable { await magasin.synchroniserMaintenant() }
            .navigationTitle("Mémoire")
            .toolbar { Button("Retenir", systemImage: "plus") { ajout = true } }
            .sheet(isPresented: $ajout) { EditeurSouvenir(projet: nil) }
        }
    }
}

struct LigneSouvenir: View {
    let souvenir: Souvenir
    var body: some View {
        VStack(alignment: .leading) {
            if !souvenir.titre.isEmpty { Text(souvenir.titre).font(.headline).lineLimit(1) }
            Text(souvenir.contenu).lineLimit(3)
            Text([souvenir.type, souvenir.projet, souvenir.le].compactMap { $0 }.joined(separator: " · ")).font(.footnote).foregroundStyle(.secondary)
        }
    }
}

struct DetailSouvenir: View {
    @Environment(Magasin.self) private var magasin
    let id: String
    @State private var correction = false

    var body: some View {
        if let m = magasin.vue.souvenirs.first(where: { $0.id == id }) {
            List {
                Section(m.titre) { Text(m.contenu).textSelection(.enabled) }
                Section {
                    LabeledContent("Type", value: m.type)
                    if let p = m.projet { LabeledContent("Projet", value: p) }
                    LabeledContent("Date", value: m.le)
                    if let s = m.source_url, let url = URL(string: s), url.scheme == "https" || url.scheme == "http" { Link("Ouvrir la source", destination: url) }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Corriger") { correction = true } }
            .sheet(isPresented: $correction) { EditeurSouvenir(existant: m, projet: m.projet) }
        } else {
            ContentUnavailableView("Ce souvenir n'existe plus", systemImage: "brain")
        }
    }
}

struct EditeurSouvenir: View {
    @Environment(Magasin.self) private var magasin
    @Environment(\.dismiss) private var fermer
    let existant: Souvenir?
    @State private var projet: String?
    @State private var texte: String
    @State private var genre = "note"

    init(existant: Souvenir? = nil, projet: String?) {
        self.existant = existant
        _projet = State(initialValue: projet)
        _texte = State(initialValue: existant?.contenu ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                TextField("À retenir…", text: $texte, axis: .vertical).lineLimit(4...)
                if existant == nil {
                    Picker("Type", selection: $genre) { ForEach(["note", "décision", "préférence", "fait", "procédure"], id: \.self) { Text($0) } }
                    ChoixProjet(projet: $projet)
                }
            }
            .navigationTitle(existant == nil ? "Retenir" : "Corriger")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annuler") { fermer() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Enregistrer") {
                        magasin.faire(existant.map { .corriger($0.id, contenu: texte.net) } ?? .retenir(texte.net, genre: genre, projet: projet))
                        fermer()
                    }.disabled(texte.net.isEmpty || texte.net.utf16.count > 8000)
                }
            }
        }
    }
}

// MARK: - Projets

struct VueProjets: View {
    @Environment(Magasin.self) private var magasin

    var body: some View {
        NavigationStack {
            List(magasin.vue.projets) { p in
                NavigationLink(value: p.nom) {
                    VStack(alignment: .leading) {
                        Text(p.nom)
                        Text(p.prochain_pas.isEmpty ? p.statut : "\(p.statut) · \(p.prochain_pas)").font(.footnote).foregroundStyle(.secondary)
                        ForEach(p.alertes, id: \.self) { Label($0, systemImage: "exclamationmark.triangle").font(.footnote).foregroundStyle(.orange) }
                    }
                }
            }
            .overlay { if magasin.vue.projets.isEmpty { VueVide("Aucun projet", detail: "Tes projets arrivent du Mac à la première synchronisation.") } }
            .navigationDestination(for: String.self) { DetailProjet(nom: $0) }
            .refreshable { await magasin.synchroniserMaintenant() }
            .navigationTitle("Projets")
        }
    }
}

struct DetailProjet: View {
    @Environment(Magasin.self) private var magasin
    let nom: String
    @State private var pas = ""
    @State private var aDater: Tache?
    @State private var nouvelleTache = false
    @State private var retenir = false

    var body: some View {
        if let p = magasin.vue.projets.first(where: { $0.nom == nom }) {
            List {
                Section {
                    Picker("Statut", selection: Binding(get: { p.statut }, set: { magasin.faire(.majProjet(nom, statut: $0)) })) {
                        ForEach(["idée", "en cours", "en pause", "terminé"], id: \.self) { Text($0) }
                    }
                    if !p.but.isEmpty { LabeledContent("But", value: p.but) }
                    ForEach(p.alertes, id: \.self) { Label($0, systemImage: "exclamationmark.triangle").foregroundStyle(.orange) }
                }
                Section("Prochain pas") {
                    TextField("À définir", text: $pas, axis: .vertical)
                    if pas.net != p.prochain_pas { Button("Enregistrer") { magasin.faire(.majProjet(nom, prochainPas: String(pas.net.prefix(500)))) } }
                }
                Section("Tâches") {
                    ForEach(magasin.vue.tachesTriees.filter { $0.projet == nom }) { LigneTache(tache: $0) { aDater = $0 } }
                    Button("Ajouter une tâche") { nouvelleTache = true }
                }
                Section("Mémoire") {
                    ForEach(magasin.vue.souvenirs.filter { $0.projet == nom }.prefix(30)) { m in
                        NavigationLink { DetailSouvenir(id: m.id) } label: { LigneSouvenir(souvenir: m) }
                    }
                    Button("Retenir") { retenir = true }
                }
            }
            .navigationTitle(nom)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { pas = p.prochain_pas }
            .sheet(item: $aDater) { ChoixDate(tache: $0) }
            .sheet(isPresented: $nouvelleTache) { NouvelleTache(projet: nom) }
            .sheet(isPresented: $retenir) { EditeurSouvenir(projet: nom) }
        }
    }
}

// MARK: - Réglages

struct VueReglages: View {
    @Environment(Magasin.self) private var magasin
    @State private var confirmerEffacement = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Synchronisation") {
                    if let lien = magasin.lien {
                        LabeledContent("Mac", value: lien.nomDuMac)
                        if let le = magasin.carnet.synchroLe { LabeledContent("Dernière fois", value: le.formatted(date: .abbreviated, time: .shortened)) }
                        if let e = magasin.erreurSynchro { Text(e).foregroundStyle(.secondary) }
                        Button(magasin.synchroEnCours ? "Synchronisation…" : "Synchroniser maintenant") { Task { await magasin.synchroniserMaintenant() } }.disabled(magasin.synchroEnCours)
                        Button("Délier ce Mac", role: .destructive) { magasin.delier() }
                    } else {
                        Text("L'app marche déjà seule. Pour la relier à ton Mac, lance sur le Mac « ~/BenLeClone/benleclone iphone iphone », puis scanne le code avec l'appareil photo.")
                    }
                    LabeledContent("En attente d'envoi", value: "\(magasin.carnet.attente.count)")
                }
                if !magasin.carnet.refus.isEmpty {
                    Section("Refusé par le Mac") {
                        ForEach(magasin.carnet.refus) { r in
                            VStack(alignment: .leading) {
                                Text(r.texte).textSelection(.enabled)
                                Text(r.erreur).font(.footnote).foregroundStyle(.secondary)
                            }
                            .swipeActions { Button("Retirer", role: .destructive) { magasin.oublierRefus(r.id) } }
                        }
                    }
                }
                Section {
                    Button("Effacer les données de cet iPhone", role: .destructive) { confirmerEffacement = true }
                } footer: { Text("Ta mémoire est rangée sur cet iPhone et sur ton Mac, nulle part ailleurs.") }
            }
            .navigationTitle("Réglages")
            .confirmationDialog("Effacer les données de cet iPhone ?", isPresented: $confirmerEffacement, titleVisibility: .visible) {
                Button("Tout effacer ici", role: .destructive) { magasin.toutEffacer() }
            } message: { Text("Ton Mac garde sa copie. Les \(magasin.carnet.attente.count) action(s) pas encore envoyées seront perdues.") }
        }
    }
}

extension String {
    var net: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

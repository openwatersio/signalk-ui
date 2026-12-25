import SignalKCore
import SignalKServer
import SwiftUI

/// The boat's apps, with its name as the title.
struct HomeView: View {
    @Environment(Session.self) private var session
    @ScaledMetric(relativeTo: .caption) private var width = 84
    @State private var path: [WebApp] = []
    @State private var search = ""
    @State private var isSearching = false

    var body: some View {
        NavigationStack(path: $path) {
            BoatContent(hasContent: !isWaiting) {
                switch session.apps {
                case .loaded where isSearching: found
                case .waiting: ProgressView()
                case .failed(let why):
                    ContentUnavailableView {
                        Label("Couldn’t load the apps", systemImage: "exclamationmark.triangle")
                    } description: { Text(why) } actions: {
                        Button("Try again") { Task { await session.loadApps() } }
                    }
                case .loaded(let apps) where apps.isEmpty:
                    ContentUnavailableView(
                        "Nothing on Home", systemImage: "square.grid.2x2",
                        description: Text("Every app is still a search away."))
                case .loaded(let apps): grid(apps)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .modifier(BoatTitle())
            // Home can leave apps out, and this is how to reach those.
            .searchable(text: $search, isPresented: $isSearching, prompt: "Find an app")
            .navigationDestination(for: WebApp.self) { WebAppView(app: $0) }
        }
        // An open app would go on talking to whoever is at the address now.
        .onChange(of: session.state) {
            switch session.state {
            case .needsSignIn, .otherBoat, .certificate: path = []
            default: break
            }
        }
    }

    private var isWaiting: Bool { if case .waiting = session.apps { true } else { false } }

    @ViewBuilder private var found: some View {
        let words = search.trimmingCharacters(in: .whitespaces)
        let matches = session.installed.filter { words.isEmpty || $0.name.localizedStandardContains(words) }
        if matches.isEmpty {
            ContentUnavailableView.search(text: words)
        } else {
            List(matches) { app in
                NavigationLink(value: app) {
                    HStack(spacing: 12) {
                        AppIcon(app: app, size: 36)
                        Text(app.name)
                    }
                }
            }
        }
    }

    private func grid(_ apps: [WebApp]) -> some View {
        ScrollView {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: width, maximum: width * 1.5), alignment: .top)], spacing: 24) {
                ForEach(apps) { app in
                    NavigationLink(value: app) {
                        VStack(spacing: 8) {
                            AppIcon(app: app)
                            Text(app.name).font(.caption).multilineTextAlignment(.center).lineLimit(2)
                        }
                        .frame(maxWidth: .infinity)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .refreshable { await session.loadApps() }
    }
}

/// The boat's name as the title. With several boats, a button beside it switches: a large title can't be a menu, and one
/// drawn by hand is missing from VoiceOver.
private struct BoatTitle: ViewModifier {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @State private var isEditing = false

    func body(content: Content) -> some View {
        content
            .navigationTitle(session.server.name)
            .toolbar {
                if servers.sessions.count > 1 {
                    ToolbarItem(placement: .primaryAction) {
                        // A menu is drawn outside the Night colors, in white, so at night a sheet of ours does its job.
                        if isNight {
                            Button("Switch boats", systemImage: icon) { isEditing = true }
                        } else {
                            Menu("Switch boats", systemImage: icon) { ServerChoices { isEditing = true } }
                        }
                    }
                }
            }
            .sheet(isPresented: $isEditing) { NavigationStack { ServersView(isSheet: true) }.themed() }
            .onChange(of: servers.timesTouched) { isEditing = false }
    }

    private let icon = "arrow.left.arrow.right"
}

struct ServerChoices: View {
    @Environment(Servers.self) private var servers
    let edit: () -> Void

    var body: some View {
        Picker("Boat", selection: Binding { servers.openID } set: { id in
            if let chosen = servers.sessions.first(where: { $0.id == id }) { servers.open(chosen) }
        }) {
            ForEach(servers.sessions) { session in
                Text([session.server.name, servers.tellingAddress(of: session)].compactMap(\.self).joined(separator: ", ")).tag(Optional(session.id))
            }
        }
        .pickerStyle(.inline)
        .labelsHidden()
        Button("Edit servers", systemImage: "pencil", action: edit)
    }
}

import SignalKCore
import SignalKServer
import SwiftUI

/// Finds a boat and gets into it, one question to a page. A new install starts with it, and starts by saying what it is about to
/// look for, since the system asks about that as soon as it looks.
struct AddServerView: View {
    var isFirst = false
    @Environment(Servers.self) private var servers
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @AppStorage("hasLookedForBoats") private var hasLooked = false
    @State private var path: [Step] = []
    @State private var nearby = Nearby()
    @State private var searches = 0
    @State private var hasSearchedForLong = false
    @State private var text = ""
    @State private var isTrying = false
    @State private var attempts: Task<Void, Never>?
    @State private var trying: Nearby.Boat.ID?
    @State private var problem: String?
    @State private var question: Question?
    /// The boat that was open before this one was added.
    @State private var last: Session?
    @State private var isDone = false
    @FocusState private var isTyping: Bool
    private static var notAllowed: String { "Signal K isn’t allowed to use your network." }

    private enum Step: Hashable {
        case choose, address
        case join(Session)
    }

    /// A certificate to decide about before going on.
    private struct Question: Identifiable {
        let id = UUID()
        let certificate: Certificate
        let address: String
        let addresses: [String]
        let name: String?
        let vessel: String?
    }

    var body: some View {
        NavigationStack(path: $path) {
            Group { if isFirst { welcome } else { choose } }
                .navigationDestination(for: Step.self) { step in
                    switch step {
                    case .choose: choose
                    case .address: address
                    case .join(let session): JoinView(session: session, isNew: true, canClose: !isFirst) { finish(session) }
                    }
                }
        }
        .sheet(item: $question) { question in
            NavigationStack {
                CertificateView(certificate: question.certificate, isChanged: false) {
                    self.question = nil
                    attempt(
                        question.addresses, name: question.name, vessel: question.vessel,
                        certificates: [question.address: question.certificate.fingerprint])
                }
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { self.question = nil } } }
            }
            .themed()
        }
        .onAppear { if isFirst, hasLooked, path.isEmpty { path = [.choose] } }
        .onDisappear {
            nearby.stop()
            attempts?.cancel()
            // Closing the sheet keeps the boat. An alert that opened another one closes it too, and goes first.
            if !isFirst, !isDone, case .join(let session) = path.last, servers.open === last { servers.open(session, at: .home) }
        }
        .onChange(of: path) { before, now in
            problem = nil
            // Whoever left the page has given up on the boat they chose there.
            attempts?.cancel()
            // Going back from a boat is choosing another, so it isn't kept.
            guard !isDone, case .join(let session) = before.last, !now.contains(.join(session)) else { return }
            servers.remove(session)
        }
    }

    private func finish(_ session: Session) {
        isDone = true
        servers.open(session, at: .home)
        if !isFirst { dismiss() }
    }

    // MARK: - Pages

    private var welcome: some View {
        CenteredPage {
            Image("Mark").resizable().scaledToFit().frame(width: 180).accessibilityHidden(true)
            VStack(spacing: 8) {
                PageTitle("Find your boat")
                Text("Join the boat’s Wi-Fi first.").foregroundStyle(.secondary)
            }
            Button { path.append(.choose) } label: { WideLabel("Find my boat") }.mainButton()
            demo
        }
    }

    private var choose: some View {
        Group {
            if !nearby.boats.isEmpty {
                List {
                    Section {
                        ForEach(nearby.boats) { boat in
                            Button { connect(to: boat) } label: { row(boat) }.disabled(isTrying)
                        }
                    } footer: { trouble }
                }
            } else if nearby.isNotAllowed {
                CenteredPage {
                    VStack(spacing: 8) {
                        PageTitle("Can’t look for boats")
                        Text("Turn on Local Network for Signal K in Settings.").foregroundStyle(.secondary)
                    }
                    Button(action: openSettings) { WideLabel("Open Settings") }
                        .mainButton()
                }
            } else if hasSearchedForLong {
                CenteredPage {
                    VStack(spacing: 8) {
                        PageTitle("No boats found")
                        Text("Join the boat’s Wi-Fi, then try again.").foregroundStyle(.secondary)
                    }
                    Button {
                        nearby.stop()
                        searches += 1
                    } label: { WideLabel("Try again") }.mainButton()
                }
            } else {
                ProgressView("Looking for boats…").frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .navigationTitle(nearby.boats.isEmpty && (nearby.isNotAllowed || hasSearchedForLong) ? "" : isFirst ? "Choose your boat" : "Add a boat")
        .navigationBarTitleDisplayMode(.large)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 20) {
                Button("Enter an address") { path.append(.address) }
                demo
            }
            .controlSize(.large)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity)
        }
        .toolbar {
            if !isFirst { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .task(id: searches) {
            hasLooked = true
            hasSearchedForLong = false
            nearby.start()
            do { try await Task.sleep(for: .seconds(6)) } catch { return }
            hasSearchedForLong = true
        }
    }

    /// Boats go by their names. Where two share one, the address tells them apart.
    private func row(_ boat: Nearby.Boat) -> some View {
        let isShared = nearby.boats.contains { $0.id != boat.id && $0.name.localizedCaseInsensitiveCompare(boat.name) == .orderedSame }
        return HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(boat.name).font(.title3.weight(.semibold)).foregroundStyle(Color.primary)
                if isShared, let address = boat.address { Text(address.withoutScheme).font(.subheadline).foregroundStyle(.secondary) }
            }
            Spacer()
            if trying == boat.id {
                ProgressView()
            } else {
                Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
            }
        }
        .padding(.vertical, 8)
    }

    private var address: some View {
        Form {
            Section {
                TextField("signalk.local", text: $text)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .focused($isTyping)
                    .onSubmit(connect)
                    .accessibilityLabel("Address")
            } footer: { trouble }
            Section {
                Button(action: connect) { WideLabel("Connect", isBusy: isTrying) }
                    .mainButton()
                    .controlSize(.large)
                    .disabled(text.isEmpty || isTrying)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
        }
        .navigationTitle("Enter an address")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            if !isFirst { ToolbarItem(placement: .topBarTrailing) { Button("Cancel") { dismiss() } } }
        }
        .onAppear { isTyping = true }
    }

    @ViewBuilder private var trouble: some View {
        if let problem {
            VStack(alignment: .leading, spacing: 8) {
                Text(problem).foregroundStyle(.wrong)
                if problem == Self.notAllowed { Button("Open Settings", action: openSettings).font(.body) }
            }
        }
    }

    private func openSettings() {
        URL(string: UIApplication.openSettingsURLString).map { openURL($0) }
    }

    private var demo: some View {
        Button("Try the demo") {
            servers.openDemo()
            if !isFirst { dismiss() }
        }
        .disabled(isTrying)
    }

    // MARK: - Connecting

    private func connect(to boat: Nearby.Boat) {
        guard !isTrying else { return }
        problem = nil
        isTrying = true
        trying = boat.id
        attempts = Task {
            let address = await Nearby.address(of: boat)
            guard let address, !Task.isCancelled else {
                isTrying = false
                trying = nil
                if !Task.isCancelled { problem = "Can’t reach \(boat.name). Check that you’re on the boat’s Wi-Fi." }
                return
            }
            // Another boat can have the same address on another network, so only the one that was announced will do.
            attempt([address], name: boat.name, vessel: boat.vessel)
        }
    }

    private func connect() {
        guard !isTrying else { return }
        switch Address(text) {
        case .invalid: problem = "That doesn’t look like an address."
        case .insecure:
            problem = "Use https for an address on the internet, so nobody on the way can read your sign-in."
        case .tries(let addresses): attempt(addresses, name: nil)
        }
    }

    /// - Parameter vessel: The boat that has to answer, where one was announced.
    private func attempt(_ addresses: [String], name: String?, vessel: String? = nil, certificates: [String: String] = [:]) {
        problem = nil
        isTrying = true
        attempts = Task {
            await look(addresses, name: name, vessel: vessel, certificates: certificates)
            isTrying = false
            trying = nil
        }
    }

    private func look(_ addresses: [String], name: String?, vessel: String?, certificates: [String: String]) async {
        do throws(ReachError) {
            let arrival = try await reach(addresses, vessel: vessel, certificates: certificates)
            if Task.isCancelled { return }
            let host = URL(string: arrival.address)?.host() ?? arrival.address
            do throws(UsesHTTPS) {
                let isKnown = servers.sessions.contains { $0.server.matches(arrival) }
                last = servers.open
                let session = try servers.add(arrival, name: name ?? host, certificate: certificates[arrival.address])
                // One that was here already has been asked about.
                if isKnown { finish(session) } else { path.append(.join(session)) }
            } catch {
                problem = "\(error.name) uses https at this address. To use plain http instead, remove the boat and add it again."
            }
        } catch _ where Task.isCancelled {
            return
        } catch .unknownCertificate(let certificate, let address), .changedCertificate(let certificate, let address) {
            if servers.knows(certificate, at: address), certificates[address] == nil {
                return await look(addresses, name: name, vessel: vessel, certificates: [address: certificate.fingerprint])
            }
            question = Question(certificate: certificate, address: address, addresses: addresses, name: name, vessel: vessel)
        } catch .notAllowed {
            problem = Self.notAllowed
        } catch .otherBoat where vessel != nil && name != nil {
            problem = name.map { "This isn’t \($0). Another boat answered at this address." }
        } catch {
            let tried = name ?? text.trimmingCharacters(in: .whitespaces)
            problem = "Can’t reach \(tried). Check that you’re on the boat’s Wi-Fi."
        }
    }
}

/// A page with one thing to decide, in the middle of the screen.
struct CenteredPage<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        let page = VStack(spacing: 24) { content }
            .multilineTextAlignment(.center)
            .controlSize(.large)
            .frame(maxWidth: 400)
            .padding(24)
            .frame(maxWidth: .infinity)
        ViewThatFits(in: .vertical) {
            page
            ScrollView { page }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct PageTitle: View {
    let words: String
    init(_ words: String) { self.words = words }
    var body: some View { BalancedText(words).font(.largeTitle.bold()).accessibilityAddTraits(.isHeader) }
}

/// Words whose lines are about the same length, as a heading's are. SwiftUI has no setting for it.
struct BalancedText: View {
    let words: String
    init(_ words: String) { self.words = words }

    var body: some View {
        Balanced {
            Text(words)
            // As wide as the longest word, which no line may be narrower than, or it would be split.
            VStack { ForEach(Array(words.split(separator: " ").enumerated()), id: \.offset) { Text($1).fixedSize() } }
                .hidden()
                .accessibilityHidden(true)
        }
    }

    private struct Balanced: Layout {
        func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
            let size = subviews[0].sizeThatFits(proposal)
            guard size.height > subviews[0].sizeThatFits(.unspecified).height else { return size }
            var (narrow, wide) = (min(subviews[1].sizeThatFits(.unspecified).width, size.width), size.width)
            while wide - narrow > 1 {
                let middle = (narrow + wide) / 2
                let isAsHigh = subviews[0].sizeThatFits(ProposedViewSize(width: middle, height: nil)).height <= size.height
                if isAsHigh { wide = middle } else { narrow = middle }
            }
            return CGSize(width: wide.rounded(.up), height: size.height)
        }

        func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
            subviews[0].place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
            subviews[1].place(at: bounds.origin, proposal: .unspecified)
        }
    }
}

/// What a page says when it has nothing else to show, with its symbol.
struct MessageLabel: View {
    let words: String
    let systemImage: String

    init(_ words: String, systemImage: String) {
        self.words = words
        self.systemImage = systemImage
    }

    var body: some View { Label { BalancedText(words) } icon: { Image(systemName: systemImage) } }
}

/// A label that makes its button as wide as the page.
struct WideLabel: View {
    let words: String
    let isBusy: Bool

    init(_ words: String, isBusy: Bool = false) {
        self.words = words
        self.isBusy = isBusy
    }

    var body: some View {
        HStack {
            Text(words)
            if isBusy { ProgressView() }
        }
        .frame(maxWidth: .infinity)
    }
}

extension Session: @retroactive Hashable {
    public nonisolated static func == (a: Session, b: Session) -> Bool { a === b }
    public nonisolated func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

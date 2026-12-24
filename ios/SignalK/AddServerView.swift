import SignalKCore
import SignalKServer
import SwiftUI

/// Finds a boat: those nearby first, then any address. Also what a new install opens with.
struct AddServerView: View {
    var isFirst = false
    @Environment(Servers.self) private var servers
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var nearby = Nearby()
    @State private var text = ""
    @State private var isTrying = false
    @State private var problem: String?
    @State private var question: Question?
    @State private var added: Session?

    /// The Signal K project's own.
    private static let demo = "https://demo.signalk.org"

    /// A certificate to decide about before going on.
    private struct Question: Identifiable {
        let id = UUID()
        let certificate: Certificate
        let address: String
        let addresses: [String]
        let name: String?
    }

    var body: some View {
        Form {
            Section("Nearby") {
                ForEach(nearby.boats) { boat in
                    Button { connect(to: boat) } label: { PlaceLabel(name: boat.name, address: boat.address?.withoutScheme) }
                }
                if nearby.isNotAllowed {
                    Text("Signal K isn’t allowed to look for boats on your network.")
                    Button("Open Settings") { URL(string: UIApplication.openSettingsURLString).map { openURL($0) } }
                } else if nearby.boats.isEmpty {
                    HStack {
                        Text("Looking for boats…").foregroundStyle(.secondary)
                        Spacer()
                        ProgressView()
                    }
                }
            }
            if !servers.sessions.contains(where: { $0.server.addresses.contains(Self.demo) }) {
                Section {
                    Button { attempt([Self.demo], name: "Demo boat", isDemo: true) } label: {
                        PlaceLabel(name: "Demo boat", address: Self.demo.withoutScheme)
                    }
                } header: { Text("No boat at hand?") } footer: { Text("A boat on the internet that anyone can look at.") }
            }
            Section {
                TextField("signalk.local", text: $text)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .onSubmit(connect)
                    .accessibilityLabel("Address")
                Button(action: connect) {
                    HStack {
                        Text("Connect")
                        Spacer()
                        if isTrying { ProgressView() }
                    }
                }
                .disabled(text.isEmpty || isTrying)
            } header: { Text("Address") } footer: {
                if let problem {
                    Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.wrong)
                } else {
                    Text("The address you use in a browser works here.")
                }
            }
        }
        .navigationTitle("Add a server")
        .navigationBarTitleDisplayMode(isFirst ? .large : .inline)
        .toolbar {
            if !isFirst { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .navigationDestination(item: $added) { JoinView(session: $0, isNew: true) { dismiss() } }
        .sheet(item: $question) { question in
            NavigationStack {
                CertificateView(certificate: question.certificate, isChanged: false) {
                    self.question = nil
                    attempt(question.addresses, name: question.name, certificates: [question.address: question.certificate.fingerprint])
                }
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { self.question = nil } } }
            }
            .themed()
        }
        .onAppear { nearby.start() }
        .onDisappear { nearby.stop() }
    }

    private func connect(to boat: Nearby.Boat) {
        guard !isTrying else { return }
        problem = nil
        isTrying = true
        Task {
            guard let address = await Nearby.address(of: boat) else {
                isTrying = false
                problem = "Can’t reach Signal K at \(boat.name). Check that this device is on the boat’s network."
                return
            }
            attempt([address], name: boat.name)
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

    private func attempt(_ addresses: [String], name: String?, certificates: [String: String] = [:], isDemo: Bool = false) {
        problem = nil
        isTrying = true
        Task {
            await look(addresses, name: name, certificates: certificates, isDemo: isDemo)
            isTrying = false
        }
    }

    private func look(_ addresses: [String], name: String?, certificates: [String: String], isDemo: Bool = false) async {
        do throws(ReachError) {
            let arrival = try await reach(addresses, certificates: certificates)
            let host = URL(string: arrival.address)?.host() ?? arrival.address
            do throws(UsesHTTPS) {
                let isKnown = servers.sessions.contains { $0.server.vessel == arrival.vessel }
                // Nobody signs in to the demo, so there is nothing to ask.
                let session = try servers.add(arrival, name: name ?? host, certificate: certificates[arrival.address], joins: !isDemo)
                if isFirst { return }
                if isDemo { dismiss() } else { await arrived(at: session, isKnown: isKnown) }
            } catch {
                problem = "\(error.name) uses https at this address. To use plain http instead, remove the boat and add it again."
            }
        } catch .unknownCertificate(let certificate, let address), .changedCertificate(let certificate, let address) {
            if servers.knows(certificate, at: address), certificates[address] == nil {
                return await look(addresses, name: name, certificates: [address: certificate.fingerprint])
            }
            question = Question(certificate: certificate, address: address, addresses: addresses, name: name)
        } catch .notAllowed {
            problem = "Signal K isn’t allowed to use your network. You can change that in Settings."
        } catch {
            let tried = name ?? text.trimmingCharacters(in: .whitespaces)
            problem = "Can’t reach Signal K at \(tried). Check that this device is on the boat’s network."
        }
    }

    /// Goes on to asking how to continue. One that was here already has been asked about, unless it shows nothing.
    private func arrived(at session: Session, isKnown: Bool) async {
        for _ in 0..<50 {
            switch session.state {
            case .needsSignIn: added = session
            case .open where !isKnown && session.access?.isOpen == false && session.access?.isSignedIn == false: added = session
            case .connecting:
                try? await Task.sleep(for: .milliseconds(100))
                continue
            default: dismiss()
            }
            return
        }
        dismiss()
    }
}

/// A boat to add, by its name and where it is.
private struct PlaceLabel: View {
    let name: String
    let address: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name)
            if let address { Text(address).font(.subheadline).foregroundStyle(.secondary) }
        }
    }
}

extension Session: @retroactive Hashable {
    public nonisolated static func == (a: Session, b: Session) -> Bool { a === b }
    public nonisolated func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

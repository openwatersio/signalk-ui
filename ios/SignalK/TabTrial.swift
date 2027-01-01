import SwiftUI

/// A trial of putting the tabs of an iPhone's own bar in order. Not for main.
@Observable final class TrialLog {
    var order: [String]
    var bar = ""
    var log: [String] = []
    init(_ order: [String]) { self.order = order }
    func move(_ name: String, to target: String) {
        guard name != target, let from = order.firstIndex(of: name), let to = order.firstIndex(of: target) else { return }
        order.remove(at: from)
        order.insert(name, at: to)
        log.append("moved \(name) to \(to)")
    }
}

/// - Parameter way: `swiftui` drags with SwiftUI's own modifiers, `ours` with a gesture on the bar, and `system` has more tabs
///   than fit, for Edit in the system's More page.
struct TabTrial: View {
    let way: String
    @State private var trial: TrialLog
    @State private var selected = "Home"
    @State private var redraws = 0
    static let icons = ["Home": "house", "Sailing": "sailboat", "Electrical": "battery.50percent", "Tanks": "drop", "Engines": "engine.combustion",
                        "Anchor": "star", "Notifications": "bell", "Settings": "gearshape"]

    init(way: String) {
        self.way = way
        _trial = State(initialValue: TrialLog(way == "system"
            ? ["Home", "Sailing", "Electrical", "Notifications", "Tanks", "Engines", "Anchor", "Settings"]
            : ["Home", "Sailing", "Electrical", "Notifications", "Settings"]))
    }

    var body: some View {
        TabView(selection: $selected) {
            if way == "swiftui" {
                ForEach(trial.order, id: \.self) { name in
                    Tab(name, systemImage: Self.icons[name]!, value: name) { page(name) }
                        .draggable(name)
                        .dropDestination(for: String.self) { dropped in
                            trial.log.append("dropped \(dropped) on \(name)")
                            if let first = dropped.first { trial.move(first, to: name) }
                        }
                }
            } else {
                ForEach(trial.order, id: \.self) { name in
                    Tab(name, systemImage: Self.icons[name]!, value: name) { page(name) }
                }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        .background(BarReader(trial: trial, drags: way == "ours"))
    }

    private func page(_ name: String) -> some View {
        NavigationStack {
            List {
                Text("Order: " + trial.order.joined(separator: " ")).accessibilityIdentifier("order")
                Text("Bar: " + trial.bar).accessibilityIdentifier("bar")
                Text("Showing: \(selected), redrawn \(redraws)").accessibilityIdentifier("showing")
                Button("Redraw") { redraws += 1; trial.log.append("redrawn") }
                Text("Log: " + trial.log.suffix(14).joined(separator: "\n")).font(.caption).accessibilityIdentifier("log")
            }
            .navigationTitle(name)
        }
    }
}

private struct BarReader: UIViewControllerRepresentable {
    let trial: TrialLog
    let drags: Bool
    func makeUIViewController(context: Context) -> Finder { Finder(trial, drags) }
    func updateUIViewController(_ finder: Finder, context: Context) {}

    final class Finder: UIViewController, UIGestureRecognizerDelegate {
        let trial: TrialLog
        let drags: Bool
        weak var tabs: UITabBarController?
        var timer: Timer?
        var lifted: UIView?
        var name: String?
        var grip = CGFloat.zero

        init(_ trial: TrialLog, _ drags: Bool) {
            self.trial = trial
            self.drags = drags
            super.init(nibName: nil, bundle: nil)
        }
        required init?(coder: NSCoder) { fatalError() }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            guard tabs == nil else { return }
            tabs = sequence(first: parent, next: { $0?.parent }).compactMap { $0 }.flatMap(\.children).compactMap { $0 as? UITabBarController }.first
            guard let tabs else { return trial.log.append("no tab bar controller") }
            trial.log.append("customizable: \(tabs.customizableViewControllers?.count ?? -1)")
            timer = .scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated {
                    guard let self, let items = self.tabs?.tabBar.items else { return }
                    let bar = items.map { $0.title ?? "?" }.joined(separator: " ")
                    if bar != self.trial.bar { self.trial.bar = bar }
                }
            }
            guard drags else { return }
            let press = UILongPressGestureRecognizer(target: self, action: #selector(pressed))
            press.minimumPressDuration = 0.3
            press.delegate = self
            tabs.tabBar.addGestureRecognizer(press)
        }

        func gestureRecognizer(_ one: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

        /// The dashboards in the bar. What comes after them stays.
        private func places(in view: UIView) -> [(name: String, frame: CGRect)] {
            (tabs?.tabBar.items ?? []).compactMap { item -> (name: String, frame: CGRect)? in
                guard let name = item.title, name != "Notifications", name != "Settings", name != "More", let frame = item.frame(in: view) else { return nil }
                return (name, frame)
            }
        }

        @objc private func pressed(_ press: UILongPressGestureRecognizer) {
            guard let bar = tabs?.tabBar, let window = bar.window else { return }
            let x = press.location(in: window).x
            let places = places(in: window)
            switch press.state {
            case .began:
                trial.log.append("frames " + places.map { "\(Int($0.frame.minX))+\(Int($0.frame.width))x\(Int($0.frame.height))" }.joined(separator: " "))
                guard let place = places.first(where: { $0.frame.minX...$0.frame.maxX ~= x }) else { return trial.log.append("nothing at \(Int(x))") }
                name = place.name
                grip = x - place.frame.midX
                let copy = window.resizableSnapshotView(from: place.frame, afterScreenUpdates: false, withCapInsets: .zero)
                trial.log.append("lifted \(place.name), picture \(copy != nil)")
                if let copy {
                    copy.frame = place.frame
                    copy.layer.shadowOpacity = 0.3
                    window.addSubview(copy)
                    UIView.animate(withDuration: 0.15) { copy.transform = .init(translationX: 0, y: -14).scaledBy(x: 1.2, y: 1.2) }
                }
                lifted = copy
            case .changed:
                guard let name else { return }
                lifted?.center.x = x - grip
                if let over = places.first(where: { $0.frame.minX...$0.frame.maxX ~= x }), over.name != name {
                    withAnimation { trial.move(name, to: over.name) }
                }
            default:
                trial.log.append("ended \(press.state.rawValue)")
                lifted?.removeFromSuperview()
                lifted = nil
                name = nil
            }
        }
    }
}

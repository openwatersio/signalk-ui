import SignalKCore
import SignalKServer
import SwiftUI

nonisolated extension EnvironmentValues {
    /// Whether a photo is behind this, which makes everything on it white on dark glass in the light colors as well.
    @Entry var hasPhoto = false
    /// The photo to credit, once there is one to see.
    @Entry var credited: Credited?
}

/// The photo on the screen, which is the one before while the next is on its way.
nonisolated struct Credited: Equatable {
    let photo: Photo
    /// Someone picked the one to show, so there is no next.
    let isChosen: Bool
}

/// What is behind a dashboard: a photo, or the plain page.
struct PhotoBehind: ViewModifier {
    /// Not behind what someone searches for, which is a list to read.
    let isOn: Bool
    @Environment(Session.self) private var session
    @Environment(\.look) private var look
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isOnPhoto) @Binding private var isOnPhoto
    @State private var isShown = false
    @State private var drawn: Drawing?
    /// How many photos someone moved on past on this device.
    @AppStorage("photosSkipped") private var skipped = 0

    func body(content: Content) -> some View {
        let photo = isOn && session.home.value != nil && !isClosed ? session.photo(look, skipped: skipped) : nil
        content
            .environment(\.hasPhoto, photo != nil)
            .environment(\.credited, photo.flatMap { photo in drawn.map { Credited(photo: $0.photo, isChosen: photo.shown.isChosen) } })
            .environment(\.colorScheme, photo == nil ? scheme : .dark)
            .background { Presence { isShown = $0 } }
            .onChange(of: photo != nil && isShown, initial: true) { isOnPhoto = $1 }
            .background {
                ZStack {
                    Color(.systemGroupedBackground)
                    if let photo { Backdrop(photo: photo.shown.photo, look: look, drawn: $drawn).transition(.opacity) }
                }
                .ignoresSafeArea()
            }
            .task(id: "\(session.link?.address ?? "") \(look == .night)") { if session.link != nil, look != .night { await session.followScene() } }
    }

    /// A message takes the place of the boat's own content then.
    private var isClosed: Bool {
        switch session.state {
        case .needsSignIn, .otherBoat, .certificate: true
        case .connecting, .open, .lost: false
        }
    }
}

/// Says whether a page is the one on the screen, from when it has come until the next one starts to. SwiftUI says so too early
/// on the way back, when the page that leaves still shows.
private struct Presence: UIViewControllerRepresentable {
    let onChange: (Bool) -> Void

    func makeUIViewController(context: Context) -> Page { Page() }
    func updateUIViewController(_ page: Page, context: Context) { page.onChange = onChange }

    final class Page: UIViewController {
        var onChange: (Bool) -> Void = { _ in }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            onChange(true)
        }

        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            onChange(false)
        }
    }
}

private struct Drawing {
    let photo: Photo
    let image: UIImage
}

/// The photo, as large as the screen. The last one stays until the next has come, and that one fades in over it.
private struct Backdrop: View {
    let photo: Photo
    let look: Look
    @Binding var drawn: Drawing?
    @Environment(Session.self) private var session
    @Environment(\.accessibilityReduceMotion) private var isStill

    var body: some View {
        Color(rgb: UInt32(photo.color.dropFirst(), radix: 16) ?? 0)
            .overlay {
                if let drawn {
                    Image(uiImage: drawn.image).resizable().scaledToFill().id(drawn.photo.id).transition(.opacity)
                }
            }
            .overlay { LinearGradient(colors: [.black.opacity(0.45), .black.opacity(0.05), .black.opacity(0.4)], startPoint: .top, endPoint: .bottom) }
            .overlay { Color.black.opacity(session.dim(drawn?.photo ?? photo, look)) }
            .clipped()
            .accessibilityHidden(true)
            .task(id: "\(photo.id) \(session.link?.address ?? "")") { await load() }
    }

    private func load() async {
        guard drawn?.photo.id != photo.id else { return }
        if let image = Drawn.photo(photo.id) { return drawn = Drawing(photo: photo, image: image) }
        guard session.link != nil else { return }
        do {
            let data = try await session.data(of: photo)
            guard let image = await UIImage(data: data)?.byPreparingForDisplay() else { return await session.failed(photo, status: 200) }
            Drawn.keep(image, photo.id)
            if !Task.isCancelled { withAnimation(isStill ? nil : .easeInOut(duration: 1)) { drawn = Drawing(photo: photo, image: image) } }
        } catch {
            // Without the boat nothing is known of the photo, and it is asked for again once the boat is back.
            if !Task.isCancelled, session.link != nil { await session.failed(photo, status: (error as? ServerError)?.status) }
        }
    }

    /// The last photos drawn, so going from one dashboard to another doesn't fetch them again.
    private enum Drawn {
        private static let images = {
            let images = NSCache<NSNumber, UIImage>()
            images.countLimit = 2
            return images
        }()
        static func photo(_ id: Int) -> UIImage? { images.object(forKey: id as NSNumber) }
        static func keep(_ image: UIImage, _ id: Int) { images.setObject(image, forKey: id as NSNumber) }
    }
}

/// Who took the photo, which Pexels asks to be shown with it, and a way to the next one.
struct PhotoCredit: View {
    static let height: CGFloat = 44
    @Environment(\.hasPhoto) private var hasPhoto
    @Environment(\.credited) private var credited
    @AppStorage("photosSkipped") private var skipped = 0

    var body: some View {
        if hasPhoto {
            HStack(spacing: 0) {
                if let credited {
                    let words = Text("Photo by \(credited.photo.by)").accessibilityIdentifier("Photo \(credited.photo.id)")
                    if let page = credited.photo.page { Link(destination: page) { words.frame(minHeight: 44).contentShape(.rect) } } else { words }
                    // One someone picked stays until they pick another.
                    if !credited.isChosen {
                        Button("Next photo", systemImage: "forward.end.fill") { skipped += 1 }.labelStyle(.iconOnly).frame(minWidth: 44, minHeight: 44).contentShape(.rect)
                    }
                }
            }
            // As tall before there is one, so nothing moves when it comes.
            .frame(minHeight: Self.height)
            .font(.caption)
            .foregroundStyle(.quiet)
            .onPhoto()
            .buttonStyle(.plain)
            .padding(.horizontal, credited?.isChosen == true ? 16 : 4)
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
}

/// What a widget is on: a part of the page, or dark glass over a photo.
struct Surface<S: InsettableShape>: ViewModifier {
    let shape: S
    var isOn = true
    @Environment(\.hasPhoto) private var hasPhoto

    func body(content: Content) -> some View {
        // One view either way. With two, a switch that waits for the boat would be lost when a photo comes.
        content.background(hasPhoto || !isOn ? .clear : Color(.secondarySystemGroupedBackground), in: shape)
            .glassEffect(hasPhoto && isOn ? .regular.tint(Color(rgb: 0x101822).opacity(0.4)) : .identity, in: shape)
    }
}

/// What a thing on a dashboard is on. Things that touch share one behind all of them.
struct Tile: ViewModifier {
    @Environment(\.isTouching) private var isTouching

    func body(content: Content) -> some View {
        // One view either way, as above.
        content.modifier(Surface(shape: .rect(cornerRadius: 20, style: .continuous), isOn: !isTouching))
    }
}

extension View {
    /// Words that sit straight on a photo need an edge.
    func onPhoto() -> some View { modifier(Edged()) }
}

private struct Edged: ViewModifier {
    @Environment(\.hasPhoto) private var hasPhoto
    func body(content: Content) -> some View { content.shadow(color: .black.opacity(hasPhoto ? 0.7 : 0), radius: 1.5, y: 1) }
}

/// The color of words that matter less. Over a photo they are lighter than the system's.
nonisolated struct QuietColor: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color { environment.hasPhoto ? .white.opacity(0.8) : Color(.secondaryLabel) }
}

/// The color of a line between things that touch. It is fainter over a photo and on a dark page, where the system's stands out.
nonisolated struct LineColor: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        environment.hasPhoto ? .white.opacity(0.14) : Color(.separator).opacity(environment.colorScheme == .dark && !environment.isNight ? 0.5 : 1)
    }
}

nonisolated extension ShapeStyle where Self == LineColor {
    static var line: LineColor { LineColor() }
}

nonisolated extension ShapeStyle where Self == QuietColor {
    static var quiet: QuietColor { QuietColor() }
}

/// What the boat is doing, under the boat's name as a page's title.
struct Doing: ViewModifier {
    let isOn: Bool
    @Environment(Session.self) private var session
    func body(content: Content) -> some View { content.navigationSubtitle(isOn ? session.doing ?? "" : "") }
}
